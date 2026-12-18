# Hokm Telegram Mini App starter

This package is a **starter integration**, not a finished online multiplayer service.

## Included
- `webapp/index.html`: current Hokm game wrapped with Telegram Mini App SDK bootstrap.
- `server/server.js`: Express + Socket.IO starter, Telegram `initData` verification, health endpoint.
- `.env.example`: required environment variables.

## Run the server
1. Install Node.js 20 or newer.
2. Copy `.env.example` to `server/.env` (or configure the variables in your hosting panel).
3. Set `BOT_TOKEN` to the Telegram bot token. Never put this token in frontend code.
4. Set `WEBAPP_ORIGIN` to the HTTPS origin serving the Mini App.
5. In `server/`, run `npm install`, then `npm start`.

## Telegram setup
- Host `webapp/index.html` on an HTTPS domain.
- Configure that HTTPS URL as the bot's Mini App URL / menu button URL using BotFather or your bot backend.
- Open the app from Telegram to provide `Telegram.WebApp.initData`.

## Important next implementation steps
The online modes are not activated yet. The server still needs authoritative game rules and state,
matchmaking, private-room codes/invites, reconnect handling, database persistence, Elo-like team
rating, win/loss statistics, and (later) coin purchases/rewards/entry fees.

Do not trust `initDataUnsafe` or client-submitted scores. The server must validate Telegram `initData`
and calculate every move, result, rating change, and future coin transaction itself.
