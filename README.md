# Mirro
A real-time collaborative whiteboard with an AI facilitator.

## Run locally
1. Create `.env` with DB_PASSWORD, JWT_SECRET, INTERNAL_SECRET, EVAL_HOOKS_ENABLED=true, GEMINI_API_KEY (optional).
2. `docker compose up -d --build`
3. First run only: apply `db/002_auth.sql` and `db/003_comments.sql` with psql.
4. `cd web && npm install && npm start`, then open http://localhost:4200
5. Test: `node --test test/api.test.mjs`

## Test logins
Call `POST /api/eval/session` for a board with all four roles, or create an account in the app.

## Feature status
- Done: roles, share links, canvas, live cursors, offline cache, snapshots, restore, comments, mentions, AI cluster/diagram/summary, export, templates.
- Limits: one sync instance; AI runs inside the sync server; notifications refresh every 3 seconds; share links do not expire.
- Not done: Redis scaling, voice notes, AI design critique.

## AI usage log
- Claude: generated most of the code, tests and docs. I assembled and ran it.
- Gemini: powers the facilitator at runtime, with a fallback when no key is set.