import crypto from "node:crypto";
import type { Document, ObjectId, WithId } from "mongodb";
import { getDb } from "../../config/db.js";
import { getStripe, currency, toMinorUnits, MAX_ONLINE_PRICE } from "../../config/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import { asUpdate } from "../../utils/mongoUpdate.js";
import type { AuthUser } from "../../types/express.js";
import { notify } from "../notifications/notification.service.js";

const payments = () => getDb().collection("payments");
const orders = () => getDb().collection("orders");
const listings = () => getDb().collection("listings");

type Outcome = "paid" | "already_paid" | "pending" | "refunded";

const newTransactionId = () =>
  `BCH-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

// ---------------------------------------------------------------
// 1. Start a payment: returns the Stripe page address
// ---------------------------------------------------------------
export async function createCheckout(user: AuthUser, orderIdText: string) {
  const orderId = toObjectId(orderIdText, "order id");
  const serverUrl = process.env.SERVER_URL;
  if (!serverUrl) throw new ApiError(500, "SERVER_URL is not configured");

  const first = await orders().findOne({ _id: orderId, buyerId: user._id });
  if (!first) throw new ApiError(404, "Order not found");
  if (first.status !== "pending" || first.paymentStatus !== "unpaid") {
    throw new ApiError(409, "This order cannot be paid");
  }

  // Close any older unfinished checkout (and finish it if it was actually paid)
  await expireOpenSessions(orderId);

  const order = await orders().findOne({
    _id: orderId,
    buyerId: user._id,
    status: "pending",
    paymentStatus: "unpaid",
  });
  if (!order) throw new ApiError(409, "This order was already paid or cancelled");

  const listing = await listings().findOne({
    _id: order.listingId,
    status: "approved",
    isDeleted: { $ne: true },
  });
  if (!listing) throw new ApiError(409, "This listing is no longer available");
  if (listing.price > MAX_ONLINE_PRICE) throw new ApiError(400, "This price is too high for online payment");

  // The price ALWAYS comes from the database
  const amount: number = listing.price;
  if (amount !== order.amount) {
    await orders().updateOne({ _id: orderId }, { $set: { amount, updatedAt: new Date() } });
  }

  const cur = currency();
  const amountMinor = toMinorUnits(amount);
  if (amountMinor <= 0) throw new ApiError(400, "Invalid payment amount");

  const transactionId = newTransactionId();
  const inserted = await payments().insertOne({
    orderId,
    buyerId: user._id,
    transactionId,
    amount,
    amountMinor,
    currency: cur,
    method: "card",
    status: "pending",
    createdAt: new Date(),
  });

  try {
    const image = order.listing?.image;
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      client_reference_id: orderId.toString(),
      customer_email: user.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: cur,
            unit_amount: amountMinor,
            product_data: {
              name: String(listing.title).slice(0, 120),
              ...(typeof image === "string" && image.startsWith("https://") ? { images: [image] } : {}),
            },
          },
        },
      ],
      metadata: {
        orderId: orderId.toString(),
        paymentId: inserted.insertedId.toString(),
        transactionId,
      },
      adaptive_pricing: { enabled: false },
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      success_url: `${serverUrl}/api/payments/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${serverUrl}/api/payments/cancel?order=${orderId}`,
    });

    await payments().updateOne({ _id: inserted.insertedId }, { $set: { stripeSessionId: session.id } });
    return { url: session.url, transactionId };
  } catch (error) {
    await payments().updateOne({ _id: inserted.insertedId }, { $set: { status: "failed" } });
    console.error("Stripe could not create the checkout:", (error as Error).message);
    throw new ApiError(502, "Could not start the payment. Please try again.");
  }
}

// ---------------------------------------------------------------
// 2. Confirm a payment: asks STRIPE, never trusts the browser.
//    Safe to call many times (idempotent).
// ---------------------------------------------------------------
export async function confirmSession(sessionId: string): Promise<{ orderId: string; outcome: Outcome }> {
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) throw new ApiError(400, "Invalid payment session");

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  const payment = await payments().findOne({ stripeSessionId: session.id });
  if (!payment) throw new ApiError(404, "Payment not found");

  const orderId = payment.orderId as ObjectId;
  const result = (outcome: Outcome) => ({ orderId: orderId.toString(), outcome });

  if (session.metadata?.paymentId !== payment._id.toString()) throw new ApiError(409, "Payment mismatch");
  if (payment.status === "paid") return result("already_paid");
  if (payment.status === "refunded") return result("refunded");

  if (session.payment_status !== "paid") {
    if (session.status === "expired") {
      await payments().updateOne(
        { _id: payment._id, status: "pending" },
        { $set: { status: "failed", updatedAt: new Date() } }
      );
    }
    return result("pending");
  }

  // Compare what Stripe charged with what OUR database expected
  if (session.amount_total !== payment.amountMinor || session.currency !== payment.currency) {
    console.error("Payment amount mismatch. Review manually:", session.id);
    await payments().updateOne(
      { _id: payment._id },
      { $set: { status: "failed", note: "amount mismatch, needs review", updatedAt: new Date() } }
    );
    throw new ApiError(409, "Payment verification failed");
  }

  const intentId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const paidAt = new Date();

  // Only ONE request can win this update
  let claimed: WithId<Document> | null;
  try {
    claimed = await payments().findOneAndUpdate(
      { _id: payment._id, status: { $in: ["pending", "failed"] } },
      {
        $set: {
          status: "paid",
          paidAt,
          paymentIntentId: intentId,
          gatewayResponse: {
            sessionId: session.id,
            paymentStatus: session.payment_status,
            amountTotal: session.amount_total,
            currency: session.currency,
          },
          updatedAt: paidAt,
        },
        $unset: { needsManualRefund: "", refundReason: "" },
      }
    );
  } catch (error) {
    // the unique index blocked a second paid payment for the same order
    if ((error as { code?: number }).code === 11000) {
      await refundAndClose(payment, intentId, "Duplicate payment for this order");
      return result("refunded");
    }
    throw error;
  }
  if (!claimed) return result("already_paid");

  // The order must still be payable, and the item must still be for sale
  const order = await orders().findOne({ _id: orderId });
  const payable = !!order && order.status === "pending" && order.paymentStatus === "unpaid";

  const sold = payable
    ? await listings().updateOne(
        { _id: order.listingId, status: "approved", isDeleted: { $ne: true } },
        { $set: { status: "sold", isFeatured: false, soldAt: paidAt, updatedAt: paidAt } }
      )
    : null;

  if (!order || !payable || !sold || sold.matchedCount === 0) {
    await refundAndClose(payment, intentId, "The item was no longer available, so your payment was refunded");
    return result("refunded");
  }

  await orders().updateOne(
    { _id: orderId },
    asUpdate({
      $set: { paymentStatus: "paid", status: "confirmed", paidAt, updatedAt: paidAt },
      $push: { timeline: { status: "confirmed", at: paidAt, note: "Payment received" } },
    })
  );

  // Other buyers who had not paid yet can no longer buy this item
  await orders().updateMany(
    { listingId: order.listingId, _id: { $ne: orderId }, status: "pending", paymentStatus: "unpaid" },
    asUpdate({
      $set: { status: "cancelled", updatedAt: paidAt },
      $push: { timeline: { status: "cancelled", at: paidAt, note: "The item was sold to another buyer" } },
    })
  );

  const title = order.listing?.title ?? "your item";
  await notify(
    order.buyerId,
    "payment_success",
    `Payment received for "${title}". The seller will ship it soon.`,
    `/orders/${orderId}`
  );
  await notify(
    order.sellerId,
    "order_placed",
    `New paid order for "${title}". Please ship it to the buyer.`,
    "/dashboard/seller/sales"
  );

  return result("paid");
}

// Refund through Stripe and close the order. Failures are logged, never hidden.
async function refundAndClose(payment: WithId<Document>, intentId: string | undefined, reason: string) {
  const now = new Date();
  let refunded = false;

  try {
    if (intentId) {
      await getStripe().refunds.create({ payment_intent: intentId });
      refunded = true;
    }
  } catch (error) {
    console.error("REFUND FAILED. Refund this payment by hand in the Stripe dashboard:", intentId, error);
  }

  await payments().updateOne(
    { _id: payment._id },
    {
      $set: refunded
        ? { status: "refunded", refundReason: reason, refundedAt: now, updatedAt: now }
        : { status: "failed", needsManualRefund: true, refundReason: reason, updatedAt: now },
    }
  );

  await orders().updateOne(
    { _id: payment.orderId, status: "pending", paymentStatus: "unpaid" },
    asUpdate({
      $set: { status: "cancelled", updatedAt: now },
      $push: { timeline: { status: "cancelled", at: now, note: reason } },
    })
  );

  await notify(payment.buyerId, "payment_refunded", reason, `/orders/${payment.orderId}`);
}

// ---------------------------------------------------------------
// 3. Helpers used by the order service and the routes
// ---------------------------------------------------------------
export async function expireOpenSessions(orderId: ObjectId) {
  const open = await payments().find({ orderId, status: "pending" }).toArray();

  for (const p of open) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(p.stripeSessionId);
      if (session.payment_status === "paid") {
        await confirmSession(p.stripeSessionId); // money was taken: finish the order instead
        continue;
      }
      if (session.status === "open") await getStripe().checkout.sessions.expire(p.stripeSessionId);
    } catch (error) {
      console.error("Could not close checkout session:", (error as Error).message);
    }
    await payments().updateOne(
      { _id: p._id, status: "pending" },
      { $set: { status: "failed", updatedAt: new Date() } }
    );
  }
}

// For buyers who paid but closed the browser before coming back
export async function verifyOrderPayment(user: AuthUser, orderIdText: string) {
  const orderId = toObjectId(orderIdText, "order id");
  const order = await orders().findOne({ _id: orderId, buyerId: user._id });
  if (!order) throw new ApiError(404, "Order not found");

  const payment = await payments()
    .find({ orderId, stripeSessionId: { $exists: true } })
    .sort({ createdAt: -1 })
    .limit(1)
    .next();
  if (!payment) throw new ApiError(404, "No payment was started for this order");

  return confirmSession(payment.stripeSessionId);
}
