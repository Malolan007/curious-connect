# Local demo

Runs the whole product on your computer with an **in-memory database**, so you can try it without Supabase.

```bash
npm run demo
```

Then open the address it prints. Stop it with Ctrl+C: **everything is deleted when you stop it**, and a fresh sample deck is
created the next time.

- Presenter: `http://localhost:8787/admin`, sign in with `demo@rrconnect.test` / `DemoPass123` (or create your own account)
- Participants: `http://localhost:8787/join`. For phones on the same Wi-Fi use the "On your network" address it prints.
  Open the presentation screen on that same network address so the QR code works on the phone.

The sample deck "RR-Connect product demo" has every activity type. Launch it, press Start event, join from a phone or a second
browser tab (use a private window so it is a separate participant), and answer.

## What is real and what is a stand-in

| Part | In the demo |
|---|---|
| Database | The real migrations in `supabase/migrations`, running in PGlite (Postgres compiled to WebAssembly, inside the Node process). No database server, no port, no connection to any other database on your machine |
| Access rules | Real roles (`anon`, `authenticated`) and the real row-level security and function grants |
| API | A small PostgREST-style layer (`server.mjs`) covering the calls this app makes |
| Sign-in | A stand-in: email and password, kept in memory, tokens signed with a random secret per run |
| Realtime | A stand-in that forwards the database's broadcasts over a WebSocket. Private-channel authorization is not enforced here |
| App | Built into `demo/dist` with the API set to the same address as the page |

Because of the stand-ins this is **not** a test of Supabase, of Cloudflare, or of load. It is for trying the product and checking
the application logic. Do not expose it to the internet: it has no real security.

## Other commands

| Command | What it does |
|---|---|
| `npm run demo:sql-test` | Installs the demo packages if needed, then runs `supabase/tests/01` to `06` against a fresh in-memory database (no PostgreSQL needed) |
| `npm run demo:smoke` | With the demo running, drives it with the real Supabase client: sign in, launch, join, vote, quiz scoring, leaderboard, export, Realtime. It creates an event and a second account, so restart the demo afterwards for a clean start |
| `PORT=9000 npm run demo` | Use another port (PowerShell: `$env:PORT=9000; npm run demo`) |
