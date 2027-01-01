# Bechedaw.com (Server)

The **Express + MongoDB API** for the Bechedaw.com community marketplace. The Next.js client lives in the client repository.


## Purpose
Provides authentication checks, role-based authorization, listings, orders, Stripe payments, reviews, analytics and the AI assistant for the marketplace.

## Test credentials
| Role | Email | Password |
|---|---|---|
| Admin | secret
| Seller (approved) | {{SELLER_EMAIL}} | {{SELLER_PASS}} |
| Buyer | {{USER_EMAIL}} | {{USER_PASS}} |

## Key features
- JWT verification against BetterAuth's JWKS endpoint, then a database lookup, so bans and seller status apply immediately
- Role middleware for admin, user and approved seller, plus ownership checks on every resource
- Modular structure: routes, controller, service and Zod validation per module
- Listings search with `$regex`, `$gte`, `$lte`, `$in`, sorting, `skip` and `limit` in MongoDB
- Stripe Checkout: amount always read from the database, unique transaction IDs, server-side verification, unique index allowing one paid payment per order, automatic refund when two buyers pay for one item
- Soft delete for listings so order history is never lost
- One review per order enforced by a unique index
- Aggregation pipelines (`$match`, `$group`, `$project`, `$lookup`, `$sort`, `$facet`) for all dashboard statistics
- Gemini assistant: the server searches real listings and sends only safe fields to the model; the API key never leaves the server; rate limited

## Main collections
`users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications`

## API overview
| Prefix | Purpose |
|---|---|
| `/api/categories` | Public list, admin create, update, delete |
| `/api/listings` | Public search and details, seller CRUD, admin moderation |
| `/api/orders` | Create order, buyer and seller views, ship, deliver, cancel |
| `/api/payments` | Stripe checkout, success and cancel callbacks, verification |
| `/api/reviews` | Create, list, seller summary, testimonials, admin removal |
| `/api/seller-applications` | Apply and check status |
| `/api/admin` | Users, applications, orders, refunds, transactions |
| `/api/analytics` | Dashboard statistics per role |
| `/api/wishlist`, `/api/notifications` | Buyer wishlist, notification center |
| `/api/ai/chat` | AI shopping assistant |

## npm packages used
`express`, `cors`, `dotenv`, `mongodb`, `zod`, `jose`, `stripe`, `@google/genai`, `typescript`, `tsx`, `@types/express`, `@types/cors`, `@types/node`
