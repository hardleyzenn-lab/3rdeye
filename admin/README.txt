3RD EYE ZENN WEB APP

The client experience is a React website served by a Node.js/Express backend. The admin fulfillment portal remains in its own `admin` folder and is available at `/admin`. Both use the same SQLite database and server-side PayPal verification. The catalog offers Automated Extended Reading ($3.69), Live Chat ($7.77), Both Extended & Live Chats ($17.77), Reading Recorded Live ($27.77), and Live Presentation ($77.77), all in USD. The monthly subscription is $7.77 and includes up to 10 extended-reading credits and 1 live-chat credit per billing month; unused subscription credits expire at renewal.

LOCAL SETUP

1. Install Node.js 22.13 or newer.
2. From the project root, run `npm install`.
3. Copy `admin\.env.example` to `admin\.env`.
4. Configure the admin username, email, and a unique password of at least 12 characters.
5. Local account-recovery email is mocked by default; the verification code appears on the recovery page. For production, set `EMAIL_MODE=smtp` and configure `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS`. SMTP credentials must remain in `admin\.env`.
6. In the PayPal Developer Dashboard, create a REST app and a subscription plan in the sandbox environment for local testing.
7. Put the sandbox REST app values in `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`, and the sandbox plan ID in `PAYPAL_SUBSCRIPTION_PLAN_ID`. Keep the secret only in `admin\.env`; never put it in client-side code or commit it. The supplied plan ID is used by default in live mode; sandbox must use a plan created in sandbox.
8. Optionally configure `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` for personalized AI readings. For Groq, use a Groq API key, `https://api.groq.com/openai/v1/chat/completions`, and a model available to your Groq account (the example uses `openai/gpt-oss-20b`). GPT-OSS requests use low reasoning effort and receive a larger completion-token budget on retry. Keep the key only in `admin\.env`; never commit it. Reading generation reports an error until these are configured.
9. Run `npm run dev` to start the API with automatic file watching and enable the local Client Access Gateway demo account. Open the server address printed in the terminal; when the frontend build is absent, the home page serves the gateway directly. You can also append `/admin` (for example, `http://localhost:3001/admin`). Sign in with username `demo` and password `Demo#123`. Set `DEMO_CLIENT_ENABLED=false` in `admin\.env` to disable it. The demo has no purchases or personal data and cannot be enabled in production.
10. Run `npm start` to start the server without file watching. Open the URL printed in the terminal. Do not open an HTML file directly.

SIGNED-IN THREE-CARD READINGS

Signed-in clients' birth details and consent are saved to their account profile when they confirm a birth location, so later three-card pulls can go straight to the reading. Anonymous profile details are not saved. Saved reading history keeps the AI summary and card names/images, not the full card definitions; these entries are stored in `three_card_readings`. Accounts without a completed PayPal purchase or administrator credit keep their five newest readings; a new one replaces the oldest. Either kind of completed credit removes the cap.

PAYPAL AND PRODUCTION

- Service names and prices are controlled by the server catalog in `admin/src/catalog.js`; the server ignores client-supplied prices and validates the captured amount against the selected service.
- One-time checkout uses on-page PayPal Smart Buttons with server-created orders rather than the supplied hosted payment links. Orders are tied to the server catalog and attached to the signed-in account when applicable. Subscription checkout requires a signed-in client and verifies the PayPal subscription server-side.
- Use `PAYPAL_ENV=sandbox` for testing. Switch to `live` only after configuring live PayPal credentials and testing the complete flow.
- Configure a PayPal webhook to the public HTTPS URL `https://YOUR-DOMAIN/api/paypal/webhook`; subscribe to `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.SALE.COMPLETED`, `BILLING.SUBSCRIPTION.ACTIVATED`, `BILLING.SUBSCRIPTION.CANCELLED`, `BILLING.SUBSCRIPTION.SUSPENDED`, and `BILLING.SUBSCRIPTION.EXPIRED`. Set its ID as `PAYPAL_WEBHOOK_ID`. One-time checkout capture and subscription activation are verified server-to-server; renewal webhooks grant the monthly subscription credits.
- PayPal approval opens in an on-page checkout popup; the server captures and verifies one-time payments before granting a purchase. Subscription approval uses an isolated on-site PayPal button to avoid mixing subscription and one-time SDK modes.
- The client website is available at `/`; the independent admin fulfillment portal is available at `/admin`. Administrator actions are protected by sign-in and role checks.
- When AI readings are configured, only the entered reading username, chosen category, zodiac sign/life-path number, and selected card names/meanings are sent to the configured AI provider. Email, birth date, birth time, and birth location are not sent by this integration.
- The database file defaults to `./data/extended-reading.sqlite`. Production hosting must provide persistent storage for this file and regular backups.
- Deploy behind HTTPS. The app marks session cookies Secure in production.
- The admin account is created or updated from `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` when the server starts. Startup refuses to convert a client account or reuse a client username/email. Do not use the example values or reuse a personal password.
- Never rely on a browser redirect as proof of payment. The server checks PayPal's capture status and amount before allowing signup or adding a paid purchase.

TEMPORARY LOCAL DEMO IMPORT

The one-time import transfers client accounts and their payment orders, published readings, saved three-card readings, profiles, and reading attachments from `data\extended-reading.sqlite`. Administrator accounts, sessions, recovery codes, signup codes, and account-help requests are excluded. Existing live accounts and their credentials are not overwritten; conflicting usernames, emails, or payment records stop the import without partial changes. The endpoint stays disabled unless `DATA_IMPORT_SECRET` is configured and accepts one successful import per database.

1. Back up anything currently in the live app. A Free Render service has ephemeral storage; deploying or restarting it may erase the live database, and imported data is not durable.
2. Deploy the importer code to the Render service, then create a random 64-character hexadecimal secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Set that value as `DATA_IMPORT_SECRET` in the Render service environment and in the local, untracked `admin\.env` file. Do not send the secret or database file in chat or commit either one.
4. From the repository root, run `npm --prefix admin run import:demo-data -- https://threerdeye-m6wp.onrender.com`. The script reads the local database read-only and sends only the selected client data directly to that HTTPS service. If a client username or email conflicts with a live account and that client should be left out, add `--skip-conflicts`; that client's related records are skipped too, while the rest are imported.
5. Confirm the returned counts. Do not redeploy or restart afterward if you need the temporary Free-tier copy; it may be lost at any restart or redeploy.
By default, if an imported client's username or email belongs to an existing live account, the entire import is rejected rather than attaching the client to the admin or changing the live account's role. With `--skip-conflicts`, conflicting client accounts and their associated records are left out; existing live accounts and credentials are preserved.

CLIENT FLOW

1. Anyone can create a free account. A client can also create an account after paying through PayPal; the completed purchase is attached to that account. Entering a one-time signup code creates an account and grants one complimentary reading credit.
Client account passwords must be 8–12 characters and include at least one number and one symbol.
Password fields on the client and admin pages include a Show/Hide control while entering a password. Stored passwords remain one-way hashes and cannot be viewed later.
2. A signed-in client can purchase any listed service; confirmed orders appear in their account.
3. In the admin portal, choose Add Client to create an account with a username, email, and initial password, or choose Generate 5 Signup Codes to issue a batch of one-time codes. Codes are shown only once; save and share them privately.
4. The admin dashboard lists completed service orders. Track live services by changing fulfillment status. For reading-eligible services, choose the client and order, create the reading, and publish it.
5. Optionally attach a birth chart PDF (up to 10 MB) in Astrology Placements. The file is stored privately with that reading and is only downloadable by its assigned client or an admin.
6. Clients can request an 8-digit, 15-minute email code to reveal a username or reset a password. If they cannot access the registered email, they can submit an account-help request; administrators review and update its status in the admin portal. Help requests include a date of birth and remembered reading details and are visible only to administrators.
7. An authenticated administrator can reset a client password directly from the Client Accounts table without email delivery. Share the temporary password privately; the reset signs that client's existing sessions out.

Google, Microsoft, and Apple sign-in are not implemented yet; use username/email and password meanwhile. Existing browser-only readings and old access codes are not automatically migrated into SQLite. Email recovery requires SMTP configuration in production; development uses a mock email code.
