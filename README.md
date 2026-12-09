# U-FAQ

Knowledge base and FAQ: a public Portal, an Admin area for staff, and content stored for RAG.
Design: `docs/superpowers/specs/`. Plans: `docs/superpowers/plans/`.

## Requirements

Node 22 and Docker.

## First run

```bash
cp .env.example .env
npm install
npm run db:up
npm run db:migrate
ADMIN_PASSWORD='choose-a-long-password' npm run admin:create -- --email you@example.com --name "Your Name"
npm run dev
```

Open http://localhost:3000. Mail sent in development is at http://localhost:8026.

Run the worker in a second terminal:

```bash
npm run worker
```

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Type-check, lint and unit tests |
| `npm run test:db` | Tests against the throwaway database, Redis and Mailpit (needs `npm run db:up`) |
| `npm run test:e2e` | Browser tests on port 3011 against the throwaway database (needs `npm run db:up` and Google Chrome) |
| `npm run db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `npm run mail:test -- you@example.com` | Send a test email through SMTP |
| `npm run admin:create -- --email <email>` | Create an ADMIN (or reset one's password). Password from `ADMIN_PASSWORD` |
| `npm run sync:liyon` | Copy the Liyon theme CSS from `/Users/jira/Liyon-Theme` (never edit the copies) |

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. `npx prisma migrate dev --name <name> --create-only`
3. Read the generated SQL. Delete any `DROP INDEX "article_chunks_embedding_hnsw"` line.
4. `npm run db:migrate`, then `npm run test:db`.

Never run `prisma migrate dev` without `--create-only`: on drift it resets the database.

## Signing in

- Staff and admins: Microsoft 365, when `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` and `ENTRA_CLIENT_SECRET` are set.
  Register the redirect URI `<APP_URL>/api/auth/callback/microsoft` in Entra ID. An admin adds staff by email first.
- General users: Microsoft 365 or an email link (read it in Mailpit during development).
- The backup admin: email and password, made by `npm run admin:create`.

## Running in containers

```bash
docker compose --profile app up -d --build --wait
```

To send real mail from the containers, set `CONTAINER_SMTP_HOST`, `CONTAINER_SMTP_PORT`, `CONTAINER_SMTP_USER` and `CONTAINER_SMTP_PASS`.

## Ports in development

PostgreSQL 5433, Redis 6380, Mailpit SMTP 1026, Mailpit UI 8026, web 3000.
