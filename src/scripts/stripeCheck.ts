import "dotenv/config";
import { getStripe, currency, toMinorUnits } from "../config/stripe.js";

const stripe = getStripe();

try {
  const balance = await stripe.balance.retrieve();
  console.log("Stripe key works. Test mode:", !balance.livemode);

  // Creates a throwaway checkout to prove the currency is accepted, then closes it
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: currency(),
          unit_amount: toMinorUnits(5000),
          product_data: { name: "Currency check" },
        },
      },
    ],
    success_url: "https://example.com/ok",
    cancel_url: "https://example.com/no",
  });
  await stripe.checkout.sessions.expire(session.id);
  console.log(`Checkout accepts ${currency().toUpperCase()} for a 5000 BDT item.`);
} catch (error) {
  console.error("Stripe check failed:", (error as Error).message);
  console.error("If the message is about the currency, set STRIPE_CURRENCY=usd and BDT_PER_USD=120 in .env.");
  process.exit(1);
}
process.exit(0);