# Hair 'N' Bits operational audit

## Production findings

The public home, catalog, category, review, about, admin, auth, checkout, order return and unknown paths served the application shell over HTTPS. The Railway health endpoint answered. This does not verify authenticated actions or payments. Production checkout remains paused on both sides. The public reviews query previously failed. Live rules, admin identity, upload restrictions and provider settings require inspection before release. No live inventory, role, order or payment writes were used for testing.

## Council findings and changes

Claude Code independently reviewed source and cross-checked the new permissions. The prior client compared one email and could not delegate access. The delete handler called Firestore but hid errors. The previous combined data request lost both lists if one failed. An HTML dialog now replaces native confirmation. Separate listeners handle order and product failures. A data field named id cannot override the actual product document ID. Product actions fit the mobile viewport. The exact production rejection still requires the deployed rules and authenticated evidence.

Only a verified Firebase UID with a storeOwners document controls Team. The owner grants and revokes access by email, including before signup. No email invitation is sent. An account must verify that email or sign in through Google before access. The grant follows the verified mailbox, so remove it before recycling an address. Staff can see delivery details, manage products, moderate reviews and move paid orders to shipped and shipped orders to delivered. They cannot change prices on orders, set paid, or manage staff. Removing a grant does not delete a customer account. Removing a product leaves order history and external Cloudinary files intact.

## Release checklist

1. Inspect active Firebase Authentication users and Firestore rules for hair-n-bits. Export the prior rules. Check for other collections, unexpected existing storeOwners/storeAdmins records and legacy product documents with extra fields. Preserve unrelated grants intentionally. Never activate these roles against untrusted preexisting records.
2. Confirm the store owner's verified UID with the business. With trusted console access, establish storeOwners/{uid} using a document with a createdAt timestamp. Existence grants ownership. Only privileged operators can create or remove that document. Confirm both storefront hosts are authorized for Firebase sign-in.
3. Release reviewed rules and frontend together. Keep VITE_CHECKOUT_PAUSED=true and CHECKOUT_PAUSED=true. Set VITE_RAILWAY_BACKEND_URL to the Railway HTTPS API. Use fresh frontend source, not the prior railway-storefront staging copy. Verify owner access, customer denial, an approved test item and staff grant/revocation. Roll back both frontend and rules if needed.
4. Before sales, check unsigned upload restrictions, test Paystack with test credentials, secure server credentials, verify return paths on both domains, define stock reservations and add reconciliation for paid transactions without callbacks. Test email verification and live Google sign-in. No automated check here proves settlement.

## Repeatable local checks

Use Node 22+ and a supported Java runtime for the Firebase emulator. Install the test packages locally with npm install --no-save --prefix .audit-tools firebase-tools@16.0.1 firebase@10.14.1 @firebase/rules-unit-testing@3.0.4 and set NODE_PATH to the absolute .audit-tools/node_modules folder. From the project root start the Firebase CLI emulators with --only firestore,auth --project demo-hair-n-bits. Run node --test firestore.test.cjs backend/test/payment.test.js frontend/test/*.test.js and npm --prefix frontend run build. The rules test resets only the demo database at 127.0.0.1 port 8189. Never target production. To run the local UI with emulated services, set VITE_FIREBASE_PROJECT_ID=demo-hair-n-bits and VITE_FIREBASE_API_KEY=demo-key in the development process.

The emulator checks owner and delegated CRUD, blocked guest and unverified writes, role management and revocation, order privacy and status restrictions, review publication and moderation. Browser checks used a disposable owner to test login, add/edit/delete, cancellation, team add/remove, storefront visibility, cart controls and mobile layout. The drawer initially allowed three units with stock of two. It now listens for stock while open. Server validation remains necessary.

## Production rules inspected in Firebase Console

The active policy permits all authenticated users to write products and read or write orders. Anonymous order creation is allowed. The only listed collections were orders and products. Reviews have no matching read grant. This confirms a permissions issue and explains the review failure. The policy permits signed-in deletion, so a denial cannot be inferred for the reported deletion symptom. No production deletion was attempted. Assess any available access logs and reconcile historical orders against Paystack independently, since stored status and references were client-writable.
