# FixMate — Server

The Express and MongoDB API for **FixMate**, an on-demand device and home-appliance repair
platform. The Next.js client lives in the separate
[fix-mate-client](https://github.com/saifurbinkobir/fix-mate-client) repository.

- **Live API:** https://fix-mate-server-ten.vercel.app
- **Server repository:** https://github.com/saifurbinkobir/fix-mate-server
- **Client repository:** https://github.com/saifurbinkobir/fix-mate-client

---

## What this API does

- Stores users, services, bookings, and payments in MongoDB.
- Protects private routes with JWTs issued by BetterAuth in the client app.
- Enforces role rules: customer, technician, and admin.
- Enforces ownership rules: a technician only touches their own services and jobs; a
  customer only sees and pays for their own bookings.
- Enforces the job status pipeline and the pay-after-completion rule.
- Creates Stripe Checkout Sessions and verifies payments through the success page and a
  signed webhook.
- Saves each Stripe payment **at most once**.

---

## Tech stack

- **Node.js** with ES modules
- **Express 5**
- **MongoDB** driver
- **jose** for JWT verification through BetterAuth's remote JWKS
- **Stripe** (test mode)
- **cors** and **dotenv**

---

## npm packages used

| Package | Why it is used |
| --- | --- |
| `express` | HTTP server and route handlers |
| `mongodb` | Reads and writes the four app collections |
| `cors` | Allows requests from the Next.js client origin |
| `dotenv` | Loads environment variables from `.env` |
| `jose` | Verifies BetterAuth JWTs using the public JWKS endpoint |
| `stripe` | Checkout Sessions, payment verification, and webhook signatures |

---

## Environment variables

Create a `.env` file in the project root. Never commit it.

```bash
PORT=5000
MONGODB_URI=
CLIENT_URL=http://localhost:3000
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

`CLIENT_URL` is also used as the JWT issuer and audience, and to build the JWKS URL:

```txt
${CLIENT_URL}/api/auth/jwks
```

There is **no shared `JWT_SECRET`**. BetterAuth signs tokens in the Next.js app, and this
server verifies them with the public keys from JWKS.

---

## Getting started

```bash
npm install
node index.js
```

The API runs at <http://localhost:5000>.

The client must be running at `CLIENT_URL` (default `http://localhost:3000`) so the JWKS
endpoint is reachable.

### Vercel deployment

The live API runs as a Vercel serverless function:

- `api/index.js` connects to MongoDB and exports the Express app.
- `vercel.json` sends every request to that function.

Add the same environment variables in the Vercel project settings before deploying.

---

## Database

Database name: `fixmate`

| Collection | Contents |
| --- | --- |
| `user` | BetterAuth users with `role`, `phone`, `area`, and `bio` |
| `services` | Repair services with approval and availability flags |
| `bookings` | Repair requests with copied service/technician/customer details |
| `payments` | One paid record per Stripe Checkout session |

BetterAuth also creates `session`, `account`, and `verification` collections.

A unique index on `payments.stripeSessionId` prevents duplicate payments.

---

## API endpoints

All responses use this shape:

```json
{ "success": true, "data": {} }
{ "success": false, "message": "Human-readable reason" }
```

| Method and path | Who can call it |
| --- | --- |
| `GET /api/services`, `GET /api/services/:id` | Public |
| `POST /api/services`, `PATCH /api/services/:id`, `DELETE /api/services/:id` | Technician |
| `GET /api/services/mine` | Technician |
| `POST /api/bookings`, `GET /api/bookings/my`, `PATCH /api/bookings/:id/cancel` | Customer |
| `GET /api/bookings/technician`, `PATCH /api/bookings/:id/status` | Technician |
| `POST /api/payments/create-checkout-session`, `GET /api/payments/verify`, `GET /api/payments/my` | Customer |
| `PATCH /api/users/profile` | Any signed-in user |
| `GET /api/admin/stats` | Admin |
| `GET /api/admin/users`, `PATCH /api/admin/users/:id/role` | Admin |
| `GET /api/admin/services`, `PATCH /api/admin/services/:id/approval` | Admin |
| `GET /api/admin/bookings`, `GET /api/admin/payments` | Admin |
| `POST /api/payments/webhook` | Stripe signature only |

Missing or invalid token → `401`. Wrong role or wrong owner → `403`. Invalid input → `400`.

---

## Job status pipeline

| Current | Next | Who |
| --- | --- | --- |
| `requested` | `accepted` or `rejected` | Owning technician |
| `requested` | `cancelled` | Owning customer |
| `accepted` | `in-progress` | Owning technician |
| `in-progress` | `completed` (with `finalAmount > 0`) | Owning technician |
| `completed` + `unpaid` | `paid` | Stripe verification or webhook |

Every other transition is rejected.

---

## Stripe

Payments are test mode only, and the amount always comes from the stored booking — never
from the browser.

Flow:

1. Customer clicks **Pay Now** on a completed, unpaid booking.
2. `POST /api/payments/create-checkout-session` creates a Checkout Session.
3. Stripe redirects to `/payment/success?session_id=...` or `/payment/cancel`.
4. The success page calls `GET /api/payments/verify`, which saves one payment and marks the
   booking paid.
5. The webhook handles `checkout.session.completed` with the same idempotent write.

### Local webhook testing

```bash
stripe listen --forward-to localhost:5000/api/payments/webhook
```

Copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET`, then restart the server.

Test card: `4242 4242 4242 4242`, any future date, any CVC.

The webhook route reads the **raw request body** and verifies the Stripe signature before
writing anything. Duplicate events return `200` and do not create a second payment.

---

## Project structure

```txt
index.js                 starts the server and connects to MongoDB
src/
  app.js                 Express app and route mounting
  config/                database and environment setup
  middleware/            JWT and role middlewares, error handlers
  modules/
    bookings/            booking creation, status pipeline, ownership
    payments/            Stripe checkout, verification, webhook
    services/            service CRUD, public search/filter/sort
    users/               admin user management and profile updates
```
