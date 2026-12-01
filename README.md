# Dark Side of the Moon Oracle

## Production hosting
Deploy the full app to Render using the Blueprint in `render.yaml` and the `render-deploy` branch. The Render service serves both the React frontend and Express API from one origin, which is required for the app's cookie-based login to work reliably.

The Blueprint uses a paid web service and a 1 GB persistent disk for the SQLite database. Set the prompted `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` values in Render; the password must be at least 12 characters. Configure SMTP environment variables in Render to enable account recovery by email, and configure PayPal credentials before enabling live checkout.

GitHub Pages can host only the static frontend; it cannot run the API or persist accounts. The Pages version therefore cannot support login, signup, checkout, or other `/api` features.

## AI reading configuration

The Express API requires an OpenAI-compatible chat-completions provider. Set these environment variables on the server:

- `AI_API_KEY`: provider API key
- `AI_API_URL`: chat-completions endpoint (the included Render configuration uses Groq)
- `AI_MODEL`: provider model name (the included Render configuration uses `openai/gpt-oss-20b`)

For local development, copy `admin/.env.example` to `admin/.env` and fill in `AI_API_KEY`. For Render, keep `AI_API_KEY` as a secret environment variable instead of placing it in `render.yaml`. Redeploy after setting the key.

Automated extended readings generate a standalone GPT definition the first time each card is drawn and save it in `carddefine/AI Tarot Meanings.json`. Later readings reuse that saved card definition; they still use the existing card and position data files. Render stores this file on its persistent disk at `/var/data/AI Tarot Meanings.json`.

## Description
The "Dark Side of the Moon Oracle" is a unique tarot reading application that combines the traditional art of tarot with modern technology to provide users with insightful and context-aware interpretations of their readings. 

## Features
- **78-card tarot deck**: A complete deck featuring all major and minor arcana cards.
- **6+ spread types**: Different tarot spreads to cater to various types of questions and insights.
- **Context-aware interpretations**: Detailed explanations based on the card placement and user queries.
- **Reading history**: Users can save and view their past readings.
- **Animations**: Engaging animations enhance the user experience during readings.

## Local Development
1. From the repository root, install dependencies with `npm ci`.
2. Start the app with `npm run dev`.
3. Open the local URL printed by Vite (usually `http://localhost:5173`).

Do not open `index.html` directly from disk. It loads React source modules that need Vite to serve and compile them.

## File Structure
- `index.html`: The landing page of the application.
- `oracle.html`: The main application interface for conducting readings.
- `deck-data.js`: Contains the data for the tarot deck, including card images and meanings.
- `card-meanings.js`: Script that holds the meanings of each tarot card.
- `spreads.js`: Defines the different tarot spreads available for readings.
- `oracle-main.js`: Main logic for the oracle app, handling user interactions and readings.
- `oracle-styles.css`: CSS file for styling the application.

## Production Build
Run `npm run build` from the repository root. Vite writes the deployable site to `dist`.

## Customization Guide
- To change the logo, replace `LOGO_URL_HERE` in the HTML file with the URL of your logo image.
- For customizing card images, update the URLs in `deck-data.js` file to point to your own image assets.

## Disclaimer
The Dark Side of the Moon Oracle is intended for entertainment purposes only. Please use it responsibly and for fun.

## Contribution Guidelines
We welcome contributions to improve the Dark Side of the Moon Oracle. Please fork the repository and submit a pull request with your proposed changes.  All contributions should adhere to the project's coding standards.

Thank you for using the Dark Side of the Moon Oracle!