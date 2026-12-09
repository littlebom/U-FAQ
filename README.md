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
| `npm run db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `npm run mail:test -- you@example.com` | Send a test email through SMTP |

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. `npx prisma migrate dev --name <name> --create-only`
3. Read the generated SQL. Delete any `DROP INDEX "article_chunks_embedding_hnsw"` line.
4. `npm run db:migrate`, then `npm run test:db`.

Never run `prisma migrate dev` without `--create-only`: on drift it resets the database.

## Running in containers

```bash
docker compose --profile app up -d --build --wait
```

To send real mail from the containers, set `CONTAINER_SMTP_HOST`, `CONTAINER_SMTP_PORT`, `CONTAINER_SMTP_USER` and `CONTAINER_SMTP_PASS`.

## Ports in development

PostgreSQL 5433, Redis 6380, Mailpit SMTP 1026, Mailpit UI 8026, web 3000.
