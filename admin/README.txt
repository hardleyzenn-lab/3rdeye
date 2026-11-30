3RDEYE WEB APP

The client experience is a React website served by a Node.js/Express backend. The admin fulfillment portal remains in its own `admin` folder and is available at `/admin`. Both use the same SQLite database and server-side PayPal verification. The catalog offers Automated Extended Reading ($7.77), Live Chat ($12.40), Live Chat + Extended Reading ($17.77), Recorded Live Presentation ($17.77), and Live Reader ($77.77), all in USD.

LOCAL SETUP

1. Install Node.js 22.13 or newer.
2. From the project root, run `npm install`.
3. Copy `admin\.env.example` to `admin\.env`.
4. Configure the admin username, email, and a unique password of at least 12 characters.
5. Local account-recovery email is mocked by default; the verification code appears on the recovery page. For production, set `EMAIL_MODE=smtp` and configure `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS`. SMTP credentials must remain in `admin\.env`.
6. In the PayPal Developer Dashboard, create a REST app and use its sandbox client ID and secret for local testing.
7. Put those values in `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`. Keep the secret only in `admin\.env`; never put it in client-side code or commit it.
8. Optionally configure `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` for personalized AI readings. For Groq, use a Groq API key, `https://api.groq.com/openai/v1/chat/completions`, and a model available to your Groq account (the example uses `openai/gpt-oss-20b`). GPT-OSS requests use low reasoning effort and receive a larger completion-token budget on retry. Keep the key only in `admin\.env`; never commit it. Reading generation reports an error until these are configured.
9. Run `npm run dev` to start the API with automatic file watching and enable the local Client Access Gateway demo account. Open the server address printed in the terminal; when the frontend build is absent, the home page serves the gateway directly. You can also append `/admin` (for example, `http://localhost:3001/admin`). Sign in with username `demo` and password `Demo#123`. Set `DEMO_CLIENT_ENABLED=false` in `admin\.env` to disable it. The demo has no purchases or personal data and cannot be enabled in production.
10. Run `npm start` to start the server without file watching. Open the URL printed in the terminal. Do not open an HTML file directly.

SIGNED-IN THREE-CARD READINGS

Signed-in clients' birth details and consent are saved to their account profile when they confirm a birth location, so later three-card pulls can go straight to the reading. Anonymous profile details are not saved. Saved reading history keeps the AI summary and card names/images, not the full card definitions; these entries are stored in `three_card_readings`. Accounts without a completed PayPal purchase or administrator credit keep their five newest readings; a new one replaces the oldest. Either kind of completed credit removes the cap.

PAYPAL AND PRODUCTION

- Service names and prices are controlled by the server catalog in `src/catalog.js`; the server ignores client-supplied prices and validates the captured amount against the selected service.
- The checkout button uses PayPal Smart Buttons with server-created orders; it does not use the previously supplied hosted payment-link URL. Each order is tied to a catalog service and attached to the signed-in account when applicable.
- Use `PAYPAL_ENV=sandbox` for testing. Switch to `live` only after configuring live PayPal credentials and testing the complete flow.
- Configure a PayPal webhook to the public HTTPS URL `https://YOUR-DOMAIN/api/paypal/webhook`, subscribe to `PAYMENT.CAPTURE.COMPLETED`, and set the webhook ID as `PAYPAL_WEBHOOK_ID`. The checkout capture is also verified server-to-server.
- Checkout redirects customers to PayPal and returns to 3rdEye for server-side capture. Set `PUBLIC_APP_URL` to the public app base URL when the app is hosted below the domain root (for example, `https://YOUR-DOMAIN/3rdeye/`).
- The client website is available at `/`; the independent admin fulfillment portal is available at `/admin`. Administrator actions are protected by sign-in and role checks.
- When AI readings are configured, only the entered reading username, chosen category, zodiac sign/life-path number, and selected card names/meanings are sent to the configured AI provider. Email, birth date, birth time, and birth location are not sent by this integration.
- The database file defaults to `./data/extended-reading.sqlite`. Production hosting must provide persistent storage for this file and regular backups.
- Deploy behind HTTPS. The app marks session cookies Secure in production.
- The admin account is created from `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` when the server starts. If the configured email already belongs to a client, that account is promoted to admin, its history is kept, and its username and password are replaced by the configured values; it can no longer sign in through the client portal. Do not use the example values or reuse a personal password.
- Never rely on a browser redirect as proof of payment. The server checks PayPal's capture status and amount before allowing signup or adding a paid purchase.

TEMPORARY LOCAL DEMO IMPORT

The one-time import transfers client accounts and their payment orders, published readings, saved three-card readings, profiles, and reading attachments from `data\extended-reading.sqlite`. Administrator accounts, sessions, recovery codes, signup codes, and account-help requests are excluded. Existing live accounts and their credentials are not overwritten; conflicting usernames, emails, or payment records stop the import without partial changes. The endpoint stays disabled unless `DATA_IMPORT_SECRET` is configured and accepts one successful import per database.

1. Back up anything currently in the live app. A Free Render service has ephemeral storage; deploying or restarting it may erase the live database, and imported data is not durable.
2. Deploy the importer code to the Render service, then create a random 64-character hexadecimal secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Set that value as `DATA_IMPORT_SECRET` in the Render service environment and in the local, untracked `admin\.env` file. Do not send the secret or database file in chat or commit either one.
4. From the repository root, run `npm --prefix admin run import:demo-data -- https://threerdeye-m6wp.onrender.com`. The script reads the local database read-only and sends only the selected client data directly to that HTTPS service.
5. Confirm the returned counts. Do not redeploy or restart afterward if you need the temporary Free-tier copy; it may be lost at any restart or redeploy.
If an imported client's email is intentionally configured as the admin email, that client's orders and readings are attached to the admin account during import if the admin exists already. If the client account is already live, startup promotes it to admin while preserving its account history. In either case, the account can no longer sign in through the client portal.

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
