
# 🏡 Cozio - Vacation Rental Platform

**Live Demo:** [https://cozio.karanrajbhar.in/](https://cozio.karanrajbhar.in/)

<div align="center"> 
  <img width="941" height="408" alt="Cozio Home Page" src="https://github.com/user-attachments/assets/d066a39d-4bba-42ee-95f4-6a60cd5e7da1" />
</div>

## 📖 Description
**Cozio** is a full-stack web application inspired by Airbnb. It allows users to browse, list, and review vacation rentals, villas, and unique stays. The platform features user authentication, image uploads, interactive maps, and a responsive design.

This project was built to understand the core concepts of RESTful APIs, MVC architecture, and database management using the **MERN** stack (MongoDB, Express, Node.js).

## ✨ Key Features
* **User Authentication:** Secure Signup and Login using Passport.js.
* **CRUD Operations:** Users can Create, Read, Update, and Delete listings.
* **Review System:** Users can leave ratings and reviews for listings.
* **Image Uploads:** Cloud storage integration using Cloudinary.
* **Interactive Maps:** Location markers powered by Ola Maps / MapLibre.
* **Responsive Design:** Optimized for mobile and desktop using Bootstrap.
* **MVC Architecture:** Clean code structure separating Models, Views, and Controllers.

## 🛠️ Tech Stack
* **Frontend:** EJS (Embedded JavaScript), Bootstrap 5, CSS
* **Backend:** Node.js, Express.js
* **Database:** MongoDB Atlas (Cloud Database)
* **Authentication:** Passport.js (Local Strategy)
* **Cloud Storage:** Cloudinary
* **Maps:** Ola Maps SDK / MapLibre GL
* **Tools:** VS Code, Git, Render (Deployment)

## 📂 Folder Structure
```text
Cozio/
├── controllers/    # Route logic (MVC)
├── init/           # Database seeding scripts
├── models/         # Mongoose Database Schemas
├── public/         # Static files (CSS, JS, Images)
├── routes/         # Express Routes (Listings, Reviews, Users)
├── utils/          # Helper functions & Error handling
├── views/          # EJS Templates
├── app.js          # Main entry point
├── cloudConfig.js  # Cloudinary configuration
└── middleware.js   # Custom middlewares (Auth, Validation)

```

## 🚀 Getting Started Locally

If you want to run this project on your local machine, follow these steps:

### 1. Clone the Repository

```bash
git clone [https://github.com/KaranRay444/cozio.git](https://github.com/KaranRay444/cozio.git)
cd cozio

```

### 2. Install Dependencies

```bash
npm install

```

### 3. Set up Environment Variables

Create a `.env` file in the root directory and add the following:

```env
DB_URL=your_mongodb_connection_string
SECRET=your_session_secret
CLOUD_NAME=your_cloudinary_name
CLOUD_API_KEY=your_cloudinary_api_key
CLOUD_API_SECRET=your_cloudinary_api_secret
MAP_TOKEN=your_ola_maps_api_key
# Email OTP (see "Email OTP / Resend setup" below)
RESEND_API_KEY=your_resend_api_key
MAIL_FROM=Cozio <noreply@karanrajbhar.in>
# Google sign-in (optional, see "Google sign-in setup" below)
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
GOOGLE_REDIRECT_URI=https://cozio.karanrajbhar.in/auth/google/callback
```

### 4. Seed demo listings (automatic, or manual)

On boot the app seeds 19 realistic Indian stays (Goa, Manali, Jaipur,
Udaipur, Coorg, Alleppey, Rishikesh, Mumbai, Bengaluru, Delhi, Varanasi,
Munnar, Pondicherry, Shimla, Kasol, Hampi, Jaisalmer, Lonavala) **only**
when the listings collection is empty or contains nothing but test junk.
Junk listings are paused (`status="paused"`), never deleted, and only if
they have no bookings/reviews. Disable with `COZIO_SEED_ON_BOOT=false`.

To seed manually (idempotent — safe to re-run, upserts by `seedKey`):

```bash
npm run seed              # seed / top up demo listings
npm run seed -- --force   # also refresh seed listing fields
```

> ⚠️ Do **not** run the legacy `node init/index.js`: it deletes every
> listing (`deleteMany({})`). It is kept only for reference.

Demo host accounts created by the seed (password `CozioDemo@123` for all):
`host.goa@cozio.example`, `host.hills@cozio.example`,
`host.rajasthan@cozio.example`, `host.south@cozio.example`,
`host.city@cozio.example`, `host.heritage@cozio.example`
(usernames `cozio_host_goa`, `cozio_host_hills`, etc.).
These are showcase accounts — change their passwords or disable them
before taking real bookings.

### 5. Run the Server

```bash
node app.js

```

Open your browser and go to `http://localhost:8080`

## 🤝 Contributing

Contributions are welcome! Feel free to fork this repository and submit a pull request.

## 👤 Author

**Karan Rajbhar**

* GitHub: [KaranRay444](https://github.com/KaranRay444)

## Booking platform features
- Roles: guest, host, admin (`ADMIN_EMAILS` env, comma separated, grants admin).
- Booking flow with date availability, overlap protection, 30-minute payment hold,
  instant book or request-to-book, host approve/decline, cancellation policies and refunds.
- Billing: price breakdown (nightly, cleaning, service fee, GST), printable invoice,
  host payout ledger (3% host fee) and admin payout marking.
- Payments: Razorpay Checkout when `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` are set
  (test keys work for test mode); otherwise a built-in test checkout with no real charge.
  Optional UPI QR when `UPI_ID` is set.
- Dashboards: guest trips, wishlist, notifications, host dashboard, admin dashboard.
- JSON API: `GET /api/v1/listings`, `/api/v1/listings/:id/availability`, `/api/v1/listings/:id/quote`.
- Optional email confirmations via Resend when `RESEND_API_KEY` is set.
- Tests: `npm test`.

## Email OTP / Resend setup
Signup sends a 6-digit email OTP (10-minute expiry, hashed storage, 5 attempts,
60-second resend cooldown, max 5 resends/hour). Unverified accounts cannot log
in until verified. Password reset also uses an email OTP
(`/forgot-password` -> `/reset-password`). Templates live in
`utils/mailTemplates.js`; delivery logic (never throws, returns
`{delivered, provider, reason}`) in `utils/mail.js`.

### ⚠️ Why OTP mail may not arrive: unverified Resend domain
With only `RESEND_API_KEY` set, Resend sends from its test sender
`onboarding@resend.dev`, which **only delivers to the Resend account owner's
own email address**. Every other recipient is rejected (403), the app logs a
loud warning and returns reason `domain_not_verified`, and the user sees an
honest "email could not be sent" message. To deliver OTPs to real users,
verify the sending domain once:

1. **Resend dashboard** (resend.com) → **Domains** → **Add Domain** →
   enter `karanrajbhar.in` → choose the region closest to your users
   (e.g. `ap-northeast-1` / Tokyo or `eu-west-1`) → **Add**.
2. Resend shows the DNS records to add — typically:
   - a **DKIM** `TXT` record on `resend._domainkey.karanrajbhar.in`,
   - an **SPF** `MX` record on the `send.karanrajbhar.in` subdomain
     (value like `feedback-smtp.<region>.amazonses.com`, priority 10),
   - an **SPF** `TXT` record on `send.karanrajbhar.in`
     (value like `v=spf1 include:amazonses.com ~all`),
   - optionally a **DMARC** `TXT` record on `_dmarc.karanrajbhar.in`
     (recommended: `v=DMARC1; p=none;` to start).
   **Copy the exact hostnames/values Resend shows you** — do not type them
   from memory; they differ per domain/region.
3. **GoDaddy** (where `karanrajbhar.in` is registered) → My Products →
   domain → **DNS** → **Add New Record** for each record above:
   - Type: `TXT` / `MX` as shown by Resend.
   - Name/Host: only the subdomain part Resend shows, e.g.
     `resend._domainkey`, `send`, `_dmarc` (GoDaddy appends the domain
     itself — do not paste the full `....karanrajbhar.in` into Name).
   - Value: paste exactly; for `MX` also set Priority as shown (10).
   - TTL: leave default (1 hour) or set 600 while verifying.
4. Back in Resend → Domains → `karanrajbhar.in` → **Verify DNS Records**.
   Propagation is usually minutes, can take up to a few hours. Status must
   become **Verified** for DKIM and SPF.
5. **Vercel** → Cozio project → Settings → Environment Variables
   (Production) → set:
   - `RESEND_API_KEY` = your Resend API key
   - `MAIL_FROM` = `Cozio <noreply@karanrajbhar.in>`
6. **Redeploy** (Vercel → Deployments → ⋯ → Redeploy, or push a commit) so
   the new env vars take effect, then sign up with a non-owner email to
   confirm the OTP arrives.

Until step 4 shows Verified **and** `MAIL_FROM` is set, OTP email only
reaches the Resend account owner's inbox.

### SMTP alternative
Instead of Resend you can use any SMTP provider (e.g. Brevo free tier, or a
Gmail app password): set `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`,
`SMTP_PASS`, and `MAIL_FROM`. Resend takes priority if both are set.

Until a provider is configured at all, signup still works and the account is
auto-verified, so the live site never breaks; OTP enforcement starts
automatically once a provider is configured.

## Google sign-in setup
"Continue with Google" sits above the email form on `/login` and `/signup`.
It is an OAuth 2.0 authorization-code flow implemented server-side in
`utils/googleAuth.js` (state CSRF token + nonce + PKCE, and the Google
`id_token` signature is verified against Google's JWKS before any account
is touched). Email + password and the email-OTP signup/reset flows keep
working exactly as before, with or without Google configured: until the
env vars below are set, the Google button is hidden and `/auth/google`
redirects back to `/login` with an explanation.

Account behaviour:
- Same email as an existing account -> Google is linked to that account
  (role and password preserved, email marked verified). Never a duplicate.
- New email -> a guest account is created with the Google name/avatar and
  a generated username. No password is set; one can be added later via
  "Forgot password" (email OTP).
- A Google account whose email is **not verified** is rejected with a
  clear message (linking is keyed on email, so an unverified address
  could otherwise take over someone else's account).

### 1. Create the OAuth client in Google Cloud Console
1. Go to [console.cloud.google.com](https://console.cloud.google.com/) and
   create (or select) a project, e.g. `cozio`.
2. **APIs & Services -> OAuth consent screen**: choose **External**, fill in
   the app name (`Cozio`), your support email and developer contact email,
   add the scopes `openid`, `email`, `profile` (the defaults), and save.
   While the app is in **Testing** status only listed test users can sign
   in — add your own email under **Test users** to try it, then click
   **Publish app** when ready for everyone (basic profile/email scopes do
   not need Google verification review).
3. **APIs & Services -> Credentials -> Create Credentials -> OAuth client
   ID**: application type **Web application**, name e.g. `Cozio web`.
4. Under **Authorized JavaScript origins** add:
   - `https://cozio.karanrajbhar.in`
   - `http://localhost:8080` (for local testing)
5. Under **Authorized redirect URIs** add exactly:
   - `https://cozio.karanrajbhar.in/auth/google/callback`
   - `http://localhost:8080/auth/google/callback` (for local testing)
6. Click **Create** and copy the **Client ID** and **Client secret**.

### 2. Set the environment variables
In **Vercel -> Cozio project -> Settings -> Environment Variables**
(Production), and in your local `.env` for local runs:

```env
GOOGLE_CLIENT_ID=<client id from step 1>
GOOGLE_CLIENT_SECRET=<client secret from step 1>
GOOGLE_REDIRECT_URI=https://cozio.karanrajbhar.in/auth/google/callback
```

`GOOGLE_REDIRECT_URI` must match an Authorized redirect URI from step 1
character for character. It is optional if `APP_BASE_URL` (or `BASE_URL`)
is set — the callback is then derived as `<base>/auth/google/callback` —
and falls back to the request origin otherwise; setting it explicitly in
production is recommended. For local testing use
`GOOGLE_REDIRECT_URI=http://localhost:8080/auth/google/callback`.

### 3. Redeploy and verify
Redeploy (Vercel -> Deployments -> Redeploy, or push a commit) so the env
vars take effect, open `/login`, and confirm the **Continue with Google**
button appears and signs you in. Signing in with the same email as an
existing Cozio account links the two; a brand-new email creates a guest
account.


## Tests
```bash
npm test   # booking, OTP, mail (mocked Resend), seed data, Google sign-in (mocked Google)
```
