-- Spec 2 §2: the supervisor hands questions to staff and reviews answers.
-- The value sits before ADMIN: /admin/users sorts by role DESC and reads ADMIN, SUPERVISOR, STAFF.
-- This statement stays alone in its migration: PostgreSQL does not let a transaction use an enum value it added.
ALTER TYPE "Role" ADD VALUE 'SUPERVISOR' BEFORE 'ADMIN';
