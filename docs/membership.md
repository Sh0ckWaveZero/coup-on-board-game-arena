# Court membership

Copy the missing settings from .env.example into .env. Keep secrets outside source control.
Use a random URL-safe POSTGRES_PASSWORD and a separate BETTER_AUTH_SECRET of at least 32 random bytes.
Set BETTER_AUTH_URL to the public origin including the scheme and port. Use HTTPS outside localhost.
In the Discord developer portal, register the web callback at that origin plus
`/coup/api/auth/callback/discord`. Replace /coup if BASE_PATH changes.
Supply DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET. Without the auth settings the game stays in guest mode.

Run `docker compose up --build` to start PostgreSQL 19, apply the checked-in Drizzle migration and start the game.
The postgres service has no public port. For standalone Bun use an existing PostgreSQL 19 instance,
set DATABASE_URL, then run `bunx drizzle-kit migrate` and `bun run dev`.
Back up the previous /app/data directory before recreating any existing container and restore it into the rooms volume.
The rooms volume holds SQLite game snapshots and pending result writes. Keep one game server replica.
The members volume holds PostgreSQL accounts, friends and results.

After first login, obtain the Better Auth user ID from the signed-in user's own /coup/api/member response (me.id).
Set ADMIN_USER_IDS to a comma-separated list of those IDs and restart the game.
Admins can suspend or restore accounts on the Friends tab. Guest play is still available.
The member directory is visible to signed-in users. No email address is shown.

## Progress

Open Set up game and sign in with Discord. Open the account button or player stats.
Online matches including bots award 25 XP plus another 25 for winning.
Solo games and guests retain local stats only. Each 100 XP adds a level.
The monthly board ranks by XP since the start of the UTC month, breaking ties by wins and user ID.
Lifetime XP persists across months. The profile shows the last 50 online results.
The Phoenix and Eclipse backs unlock at levels 2 and 5. Embers and Aurora unlock at levels 3 and 7.
Each player's hidden cards use the card back and effect that player equipped, and everyone at the table sees them.
Member seats also show the avatar and level. The server reads these from the profile; clients cannot set them.
The court deck, bots and guests use the classic back. Cosmetics do not change role abilities.

## Integration test

Use an empty local database named court_member_test on 127.0.0.1 and migrate it.
Set BETTER_AUTH_URL=http://127.0.0.1:33989, HOST=127.0.0.1, PORT=33989,
ADMIN_USER_IDS=test-a, ROOMS_DB_PATH=off, a disposable BETTER_AUTH_SECRET and dummy Discord values.
Start the server and run `bun scripts/test-members.mjs` in a second shell with the same environment.
The script creates two temporary identities and verifies signed sessions, permissions, seat ownership,
friend approval, duplicate results, level gating and bans. It does not call Discord.

## Root-domain deployments

Keep settings in .env. Uncomment exactly one block (LOCAL, DEV or PROD) and comment out the other two.
Use different POSTGRES_PASSWORD and BETTER_AUTH_SECRET values for each deployment.
Keep COMPOSE_PROJECT_NAME and APP_PORT in the selected deployment block.
Set BETTER_AUTH_URL to the origin without a trailing slash. Register both callback URLs in Discord.

| Project | APP_PORT | BETTER_AUTH_URL | Discord callback |
| --- | --- | --- | --- |
| coup-dev | 3212 | https://coup-dev.midseelee.com | https://coup-dev.midseelee.com/api/auth/callback/discord |
| coup-prod | 3211 | https://coup.midseelee.com | https://coup.midseelee.com/api/auth/callback/discord |

Run `docker compose up -d --build` after selecting the environment.
Forward each hostname to its APP_PORT and preserve Host, HTTPS scheme and WebSocket upgrades.
The projects use separate named volumes. Local .env keeps the /coup path.
