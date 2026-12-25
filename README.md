# Hair 'N' Bits 💫

> *Your beauty, beautifully stocked.*

Full-stack luxury e-commerce app for wigs, hair mesh, beads, dresses, shoes & jewelry.

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React 18 + Vite, Tailwind CSS, Framer Motion |
| Backend | Node.js + Express (Railway) |
| Database | Firebase Firestore |
| Auth | Firebase Auth (Email + Google) |
| Storage | Cloudinary |
| Payments | Paystack (GHS) |

---

## Quick Start

### 1. Firebase Setup
1. Create a project at [console.firebase.google.com](https://console.firebase.google.com)
2. Enable **Firestore**, **Authentication** (Email/Password + Google), and configure the Cloudinary unsigned image preset
3. Copy your config keys

### 2. Frontend
```bash
cd frontend
# Set frontend/.env using the variables below
npm install
npm run dev
```

### 3. Backend
```bash
cd backend
cp .env.example .env
# Fill in PAYSTACK_SECRET_KEY and FIREBASE_SERVICE_ACCOUNT
npm install
npm run dev
```

### 4. Seed Firestore
```bash
# Place your Firebase service account JSON as hair-n-bits/serviceAccount.json
node seed.js
```

### 5. Deploy Backend to Railway
```bash
# Push backend/ folder to a GitHub repo
# Connect to Railway → set env vars → deploy
```

---

## Environment Variables

### Frontend (`frontend/.env`)
```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_RAILWAY_BACKEND_URL=https://your-app.railway.app
VITE_CHECKOUT_PAUSED=true
```

### Backend (Railway env vars)
```
PAYSTACK_SECRET_KEY=sk_live_...
FIREBASE_SERVICE_ACCOUNT={"type":"service_account",...}
FRONTEND_URL=https://your-frontend.vercel.app
PORT=3000
```

---

## Pages

| Route | Page |
|-------|------|
| `/` | Homepage (Hero, Categories, Featured Products) |
| `/shop` | Product listing with filters & sorting |
| `/product/:id` | Product detail + related products |
| `/checkout` | Order form + Paystack payment |
| `/order-success/:orderId` | Confirmation + order summary |
| `/auth` | Sign in or create an account |
| `/admin` | Protected admin panel |
| `*` | 404 Not Found |

---

## Admin Panel (`/admin`)
- Sign in with the verified owner or staff account. See ADMIN-AUDIT.md.
- **Dashboard** — total orders, revenue, pending orders
- **Products** — add, edit, delete products; upload images to Cloudinary
- **Orders** — view all orders, update status (pending → paid → shipped → delivered)

---

## Design System

| Token | Value |
|-------|-------|
| `--color-black` | `#000000` |
| `--color-red-dark` | `#490101` |
| `--color-red-mid` | `#7D0909` |
| `--color-red-primary` | `#B40808` |
| `--color-red-bright` | `#E62525` |
| `--color-grey` | `#595757` |
| `--color-gold-deep` | `#C89116` |
| `--color-gold-light` | `#F4CD59` |

Fonts: **Playfair Display** (headings) + **DM Sans** (body)

## Checkout handover — local validation only

**Deploy the frontend and backend together.** Pause checkout during the switch and reconcile existing attempts first. The legacy API and client are incompatible with this revision. Old returns can fail closed. Roll both versions back together if needed.

- POST /api/paystack/initialize accepts customerName, email, phone, address, items (productId and quantity only) and amount in integer pesewas. Send a Firebase ID token as Bearer for accounts, omit Authorization for guests. The server reads the catalog, checks stock and total, creates a pending order, then returns authorization_url, reference and orderId. A 409 CART_CHANGED requires explicit cart review and a new submission.
- GET /api/paystack/verify/:reference?orderId=... returns verified, reference, orderId and order (items and total in GHS) only for a matching successful payment. Delivery details stay private. Errors return verified false, code and retryable. Recheck verification without initiating another payment. Paid, shipped and delivered orders retain their status.
- Set FRONTEND_URL to the exact storefront origin without a trailing slash and VITE_RAILWAY_BACKEND_URL to the API origin. The callback needs SPA routing and the original tab and origin for automatic cart clearing. Use Node 22+ and install dependencies in both packages. From repository root run `node --test backend/test/payment.test.js frontend/test/*.test.js` then `npm --prefix frontend run build`. Tests use fake services and local HTTP only.

### Outstanding launch gates
1. Verify Firestore rules in the emulator. Deny customer order reads/writes and unauthorized catalog changes. Restrict fulfillment to verified admins and prevent manual payment overrides. Confirm the UID-based owner record and verified staff rules are deployed. Review tracked frontend environment configuration before publishing.
2. Validate guest and account callbacks with Paystack test keys, including declines, refresh and lost connections. Configure allowed origins and rate limits. Confirm that Cloudinary preset restrictions are appropriate.
3. Reconcile abandoned pending orders and successful payments without callbacks before fulfillment. Add webhook reconciliation and agree on inventory reservation policy. A stock check alone cannot prevent overselling.

## Customer reviews

The /reviews page reads published store reviews. Signed-in shoppers can submit a public name, rating and message. Admins publish or unpublish submissions from Admin → Reviews. No customer email is copied into the review.

See ADMIN-AUDIT.md for role setup and testing. Deploy the reviewed firestore.rules with the matching frontend. The previous email-only example is obsolete.
