#!/bin/sh
# Applies the migrations to the throwaway database, then runs the *.db.test.ts files against it.
set -e
export DATABASE_URL="${UFAQ_TEST_DATABASE_URL:-postgresql://ufaq:ufaq@localhost:5432/ufaq_test}"
npx prisma migrate deploy
UFAQ_DB_TESTS=1 npx vitest run .db.test.ts "$@"
