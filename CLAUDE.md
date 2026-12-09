# VolleyLab — Claude Code

Read [`AGENTS.md`](AGENTS.md) first: rule locations, permissions, out-of-scope items.

- Start / test / acceptance criteria: [`README.md`](README.md). Spec: [`docs/specification.md`](docs/specification.md).
- Demo data: `cd backend && npm run db:seed` (re-runnable). Seed lineups and tactics must pass the real rule functions; keep it that way when changing rules.
- After a rule change: add or update the unit test next to the rule, then run `npm test` and `npm run test:e2e` in `backend`.
