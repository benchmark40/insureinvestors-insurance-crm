# Database

This repo shares one database — `insureinvestorsv2` — with `benchmark-dash`.

**benchmark-dash owns the schema.** It holds `prisma/migrations/`, and every
schema change is made and migrated there. The copy of `schema.prisma` in
`packages/db/prisma/` is byte-identical and exists so this repo's Prisma client
can be generated; it is not the place to edit.

## What was removed, and why

`db:push`, `db:migrate` and `db:seed` are gone from `package.json` and
`packages/db/package.json`. All three wrote to a database that now has tracked
migrations and real rows:

| script | what it did |
|---|---|
| `db:push` | `prisma db push --accept-data-loss` — rewrites the database to match the schema, dropping columns and tables without prompting, recording nothing |
| `db:migrate` | `prisma migrate dev` with no `migrations/` folder, against a database that has migration history — prompts to reset |
| `db:seed` | starts with `carrier.deleteMany({})`, so it wipes the carrier table before recreating it |

The seed script itself is untouched at `packages/db/scripts/seed-carriers.ts`.
It is only unwired. If you need it, point `DATABASE_URL` at a scratch database
first — it is destructive and not idempotent.

## Still available here

```bash
bun run db:generate   # regenerate the Prisma client from the schema
bun run db:studio     # browse the data (port 3005)
```

## Changing the schema

In `benchmark-dash`:

```bash
# edit prisma/schema.prisma, then
bun run db:migrate
```

Then copy the updated `schema.prisma` here and run `bun run db:generate`, so
this repo's client matches. The schemas must stay identical — two codebases on
one database only work while they agree about its shape.

## Why this repo still exists

`apps/onboarding` (the client-facing flow at `application.insureinvestors.com`)
has not been ported to benchmark-dash. `apps/dashboard` has. Until onboarding
moves across, this repo is not redundant.
