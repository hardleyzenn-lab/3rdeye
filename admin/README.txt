3RDEYE WEB APP

The client experience is a React website served by a Node.js/Express backend. The admin fulfillment portal remains in its own `admin` folder and is available at `/admin`. Both use the same SQLite database and server-side PayPal verification. The catalog offers Automated Extended Reading ($7.77), Live Chat ($12.40), Live Chat + Extended Reading ($17.77), Recorded Live Presentation ($17.77), and Live Reader ($77.77), all in USD.

LOCAL SETUP

1. Install Node.js 22.13 or newer.
2. From the project root, run `npm install`.
3. Copy `admin\.env.example` to `admin\.env`.
4. Configure the admin username, email, and a unique password of at least 12 characters.
5. In the PayPal Developer Dashboard, create a REST app and use its sandbox client ID and secret for local testing.
6. Put those values in `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`. Keep the secret only in `admin\.env`; never put it in client-side code or commit it.
7. Optionally configure `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` for personalized AI readings. For Groq, use a Groq API key, `https://api.groq.com/openai/v1/chat/completions`, and a model available to your Groq account (the example uses `openai/gpt-oss-20b`). Keep the key only in `admin\.env`; never commit it. Reading generation reports an error until these are configured.
8. Run `npm run dev` to start the React dev server and API, or `npm start` to build and serve the full app. Open the URL printed in the terminal (default: `http://localhost:3000` for the API and `http://localhost:5173` for the dev website). Do not open an HTML file directly.

PAYPAL AND PRODUCTION

- Service names and prices are controlled by the server catalog in `src/catalog.js`; the server ignores client-supplied prices and validates the captured amount against the selected service.
- The checkout button uses PayPal Smart Buttons with server-created orders; it does not use the previously supplied hosted payment-link URL. Each order is tied to a catalog service and attached to the signed-in account when applicable.
- Use `PAYPAL_ENV=sandbox` for testing. Switch to `live` only after configuring live PayPal credentials and testing the complete flow.
- Configure a PayPal webhook to the public HTTPS URL `https://YOUR-DOMAIN/api/paypal/webhook`, subscribe to `PAYMENT.CAPTURE.COMPLETED`, and set the webhook ID as `PAYPAL_WEBHOOK_ID`. The checkout capture is also verified server-to-server.
- The client website is available at `/`; the independent admin fulfillment portal is available at `/admin`. Administrator actions are protected by sign-in and role checks.
- When AI readings are configured, only the entered reading username, chosen category, zodiac sign/life-path number, and selected card names/meanings are sent to the configured AI provider. Email, birth date, birth time, and birth location are not sent by this integration.
- The database file defaults to `./data/extended-reading.sqlite`. Production hosting must provide persistent storage for this file and regular backups.
- Deploy behind HTTPS. The app marks session cookies Secure in production.
- The admin account is created from `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` when the server starts. Do not use the example values or reuse a personal password.
- Never rely on a browser redirect as proof of payment. The server checks PayPal's capture status and amount before allowing signup or adding a paid purchase.

CLIENT FLOW

1. A new client selects a service and pays through PayPal, then creates an account, or enters a one-time signup code at the gateway. A signup code creates an account and grants one complimentary reading credit.
2. A signed-in client can purchase any listed service; confirmed orders appear in their account.
3. In the admin portal, choose Add Client to create an account with a username, email, and initial password, or choose Generate 5 Signup Codes to issue a batch of one-time codes. Codes are shown only once; save and share them privately.
4. The admin dashboard lists completed service orders. Track live services by changing fulfillment status. For reading-eligible services, choose the client and order, create the reading, and publish it.
5. Optionally attach a birth chart PDF (up to 10 MB) in Astrology Placements. The file is stored privately with that reading and is only downloadable by its assigned client or an admin.

Google, Microsoft, and Apple sign-in are not implemented yet; use username/email and password meanwhile. Existing browser-only readings and old access codes are not automatically migrated into SQLite. Password reset and email verification are not configured in this first backend version.
