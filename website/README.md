# TSRP Website (frontend foundation)

Dependency-free site plus a small Node server (`server.js`) for Discord sign-in.

## Run it
    npm run web          # from the tsrp-bot folder, then open http://localhost:3000

(Opening `index.html` directly still works, but sign-in needs the server.)

## Discord sign-in setup (one time)
1. Developer Portal > your bot's application > OAuth2 > copy the **Client Secret**.
2. Put it in `.env` as `DISCORD_CLIENT_SECRET=...` (`CLIENT_ID` is already used by the bot).
3. OAuth2 > Redirects > add `http://localhost:3000/auth/callback`
   (when hosted, set `WEB_BASE_URL=https://yourdomain` in `.env` and add `https://yourdomain/auth/callback` instead).
4. Restart `npm run web`. The console prints the exact redirect URI to use.

Signed-in profiles (Discord ID, username, display name, avatar, first/last sign-in, settings) are saved in
`data/web-users.json`, separate from the bot's `data/db.json`. Only the `identify` scope is requested and the
access token is never stored. Sessions last 30 days in a signed, HttpOnly cookie.

## Edit these first
- `assets/js/config.js` — paste your Discord invite into `discordInvite`; every "Join Server" button then goes to it.
- `assets/js/components.js` — nav links, footer links and the text of every maintenance / coming-soon page.
- `build`-free: pages are plain HTML (`index.html`, `departments.html`, `dashboard.html`, `feedback.html`, `faq.html`, ...).

## Structure
- `assets/css/` base (tokens, buttons) · components (header, footer, cards, forms) · pages (per-page styles)
- `assets/js/` config · icons · components (shared header/footer/maintenance) · effects (snow, lights, scenery) · main (behaviour)
- `assets/img/` your logo, unmodified, in a few sizes

## Placeholders (not live)
Homepage stats, department cards, dashboard values and the sample application rows are labelled as samples.
Feedback forms validate but send nothing. Sign-in, CAD, marketplace and applications show maintenance pages.

## Removing Christmas later
Delete the `data-lights` elements, the `#treeline` / `#stars` hero layers and `effects.js` (snow), and swap the
`--gold` accents. Everything else is season-neutral.
