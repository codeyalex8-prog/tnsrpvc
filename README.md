# TSRP Bot — Tennessee State Roleplay

Everything is Discord Components V2 (panels, commands, tickets, transcripts, logs).

## Setup
1. Install Node 18.17+ then run `npm install`
2. Copy `.env.example` to `.env` and fill it in (token, client ID, guild ID, role IDs, categories, channels, pings)
3. In the Developer Portal → Bot, turn ON **Server Members Intent** and **Message Content Intent** (needed for transcripts + nickname lookup)
4. `npm start` (slash commands register automatically for your server)

## Panels (`/panel type:`)
dashboard · regulations · links · departments · assistance · market · verification · sessions (the live session panel, also posted automatically in `CHANNEL_SESSIONS` on startup)
Your banner images are in `assets/` (dashboard, regulations, links, departments, assistance, sessions, marketplace, verification, footer).
Swap a file (same name) or set `IMG_<NAME>=https://...` in `.env`.

Links, departments, market items and rules text live in `src/content.js` (placeholders = `https://example.com`).

## Commands
- `/panel` `/emojis` (admin) — `/emojis` shows which of your white emojis the bot matched; override any with `EMOJI_<KEY>=name`
- `/session start|end|boost|full` — live panel in `CHANNEL_SESSIONS`, announcements + pings from `.env`
- `/update [ping] [channel]` — opens a form; only pings @everyone if `ping:true`
- `/status` (admin) · `/session vote`
- `/link` `/unlink` (admin) — Roblox linking · `/queue done` — market orders
- `/ban /unban /kick /timeout /untimeout /warn /warnings /purge` — each locked to its own `ROLE_*_IDS`
- `/ticket add|remove` — staff tools inside a ticket

## Verification / `/link`
The **Verify** button on the verification panel and `/link` are the same thing: the member enters their Roblox username, pastes a short code into their Roblox About to prove it's theirs (turn off with `VERIFY_REQUIRE_CODE=false`), and the bot then links the account, sets their server nickname to the Roblox username and gives `VERIFIED_ROLE_ID`. A Roblox account can only be linked to one Discord account. `/unlink` (admin) frees an account. Linked accounts are also used for the Roblox info in tickets.

Auto re-sync: if a verified member changes their Roblox username the bot updates their nickname (a callsign like `100 | Old` becomes `100 | New`), checked every `RESYNC_MINUTES`. If they leave and rejoin they get their nickname and verified role back automatically. The periodic check never re-gives the role, so staff can still remove it on purpose.

## Session vote
`/session vote [target]` posts a vote panel (Vote button toggles your vote, live count, optional `5 / 10` target, optional `SESSION_PING_VOTE` ping). Starting a session with `/session start` closes the vote and tells you how many voted.

## /whois
`/whois @user` (staff) — Bloxlink-style card: Roblox avatar, username, ID, profile link, account age (flags accounts under 30 days), friends / followers / following, past usernames, About; Discord account + join dates; moderation history (warns / timeouts / kicks / bans with case numbers) and warnings; open + total tickets; market purchases. Moderation actions are saved per user from this update onwards (older warnings are still shown).

## Emojis
Emojis show on headings, buttons and dropdown options, and no emoji is ever used twice in the same panel. The bot reads the names of every emoji in your server and puts each on the button / option whose label fits (a `ban` emoji on Ban, a `ticket` one on tickets...). If nothing fits, the button stays plain, never a random emoji. `EMOJI_POOL=white` limits it to white emojis only; `EMOJI_IN_TEXT=false` removes them from headings.

Nothing to upload — the bot reads the emojis already in your server (and the bot's own application emojis) and matches them by name, ignoring `white`, `_`, `-` and trailing numbers (so `Verify_White`, `white-verify` and `verify2` all match `verify`). If a key has no good match it borrows a similar one (e.g. `done` uses your check emoji). Run `/emojis` to see exactly what was matched; override one with `EMOJI_<KEY>=your_emoji_name` in `.env`.

## Alerts (`CHANNEL_ALERTS`)
The bot tells staff when something is wrong instead of failing silently:
- **Crashes + errors:** uncaught exceptions (alerts, then exits - run it under pm2 / auto-restart), unhandled rejections, failed commands / buttons (with user + channel), Discord client errors.
- **Outages:** Roblox API and ER:LC API - "down" after 3 failed calls in a row, and "recovered" with how long it was down. Bad ER:LC key. Discord disconnects over 30s.
- **Permission problems:** can't rename members, can't give the verified role or a market role, can't post to a log / transcript / queue channel, live session panel deleted, database can't save, backup failed.
- **Startup report:** every boot posts "Bot started" plus a self-check of your `.env` (wrong channel IDs, bot can't send / attach files there, roles above the bot, missing server permissions, market items with no gamepassId). Re-run it any time from `/status` > Run Checks; `/status` > Test Alert sends a test.
- Repeated alerts are rate-limited (and say "happened N more times"), max 10 a minute, and bot tokens / API keys are scrubbed. `ALERT_PING` pings a role for errors only.

## Backups
Every 24h `data/db.json` is copied to `data/backups/` (newest `BACKUP_KEEP` kept) and, if `CHANNEL_BACKUPS` is set, posted as a file in that private channel. To restore, stop the bot and copy a backup over `data/db.json`.

## Welcome
`/welcome [user] [channel]` (admin) posts the welcome message; it is also sent automatically when someone joins if `CHANNEL_WELCOME` is set (`WELCOME_AUTO=false` to disable). It uses your footer, the server name, a live member count button and links from `.env` (see the Welcome section).

## Logs
`CHANNEL_TRANSCRIPTS` ticket transcripts · `CHANNEL_MOD_LOGS` moderation cases · `CHANNEL_MARKET_LOGS` every market claim (Discord user, Roblox account, item, game pass, queue number).

## /status
Admin command. Shows market / sessions maintenance, session state, vote count, linked accounts, pending orders and config checks. Buttons flip `MARKET_MAINTENANCE` / `SESSION_MAINTENANCE` instantly and re-draw the already-posted panels (no restart). These overrides are saved in `data/db.json` and beat `.env` until you press **Reset to .env**. Panels sent with `/panel` after this update are remembered so they can be refreshed; re-send the market panel once.

## Market
Everything is greyed out and says "In Maintenance" while `MARKET_MAINTENANCE=true`. When live: **Claim Purchase** → member must be linked → bot checks their Roblox inventory for the item's `gamepassId` (inventory must be public) → `role` items give the role instantly, `queue` items (ads etc.) ask for details (content / post time / day) and join the queue. Each item can only be claimed once per member. Staff finish orders with the **Mark Complete** button (posted in `CHANNEL_MARKET_QUEUE`) or `/queue done number`; the buyer is DMed. Items, form fields, game pass IDs and the TOS text are in `src/content.js`.

## Look
All buttons are grey except the red Management ticket button and the green "Status: Online" button. The bot only uses your white emojis — if one isn't found nothing is shown (no coloured fallbacks). Run `/emojis` to see matches; new keys: `verify`, `maintenance`, `merch`, `tos`, `done`.

## Tickets
General / Management (and Market) buttons → form → private channel. Staff Controls: Claim, Close, Request Close, Escalate (general only → management category).
Closing sends a V2 transcript (.txt) to the opener's DMs and `CHANNEL_TRANSCRIPTS`.

## Notes
- Permissions: users in `OWNER_IDS` bypass everything; every other command needs a role listed in its `ROLE_*_IDS`.
- Session live counts (players / queue / staff) use the ER:LC API when `ERLC_SERVER_KEY` is set; otherwise they show N/A.
- Data (ticket numbers, warnings, session state) is stored in `data/db.json`.


## Security system + owner panel

Added from the Codey's Customs bot, rebuilt for TSRP (same white emojis, grey buttons, and the existing footer image at the bottom of every card; there is no top image).

**Setup (owner only, once):**
1. Put your user ID in `OWNER_IDS`, set `CHANNEL_SECURITY_LOGS` (private) and optionally `PRISON_STAFF_ROLE_IDS`.
2. Give the bot Administrator (or Manage Roles/Channels + View Audit Log + Ban/Kick) and drag its role **above** the Prisoner role.
3. `/setupsecurity` creates the **Prisoner** role and locks it out of every channel (new channels are locked automatically).
4. `/channelpanelsetup` builds the prison category, the appeal channel and the **Open Appeal Ticket** panel.
5. `/ownerpanel` in a private channel posts the live control panel.
6. `/securitycheck` tells you exactly what is missing.

**Commands:** `/jail` (ROLE_JAIL_IDS or admin) · `/unjail` `/immune` `/immunelist` `/securitycheck` `/security level|status` `/ownerpanel` `/setupsecurity` `/channelpanelsetup` (owners only).

**What it does:** jailing saves and strips a member's roles and gives them back on release; leaving and rejoining does not free a prisoner; deleting or editing the Prisoner role rebuilds it and jails the person. Anti-raid watches the audit log: mass channel/role delete, ban, kick, channel/role/webhook creation, giving out Administrator, adding bots, removing the Prisoner role. Offenders are jailed with an evidence list for the appeal ticket, deleted channels are restored and mass bans undone. Owners, the server owner, the bot and anyone added with `/immune` are never punished. Only owners can release prisoners.

**Owner panel pages:** Home · Bot (visibility, activity, username/avatar/nickname/about) · Security & prison · Protection & switches (raid options, market/session maintenance, bot maintenance mode, disable/enable commands) · Setup check · System (backup, re-register commands, errors, DM a user, restart/shutdown). Switches saved there beat `.env`, the same way `/status` does.

## AI security + strikes
- Messages are checked by free local rules first (swearing incl. disguised words, spam, scams, phishing, fake staff). Only suspicious messages go to the AI (Groq → Grok → Gemini).
- Every hit removes the message and gives a **strike**: 3 = 30m timeout · 6 = 24h timeout · 9 = kick · 12 = temp ban · 15 = permanent ban. Scams count 2, slurs / threats / phishing count 3.
- The member gets a DM each time and **every owner gets a DM** with the user, channel, message, detector (rules / AI) and outcome.
- `/strikes view|add|remove|clear`. The ladder is also in the Discord Guidelines (rule 10).

## Owner panel
`/ownerpanel` (owners only). Pages: Home, Bot, Security & prison, AI security & strikes, Moderation (ban / kick / timeout / warn / purge / lock / slowmode / roles), Owners (add or remove owners live), Protection, Setup check, System.
Re-post the panel with `/ownerpanel` after updating so the new top image shows.
