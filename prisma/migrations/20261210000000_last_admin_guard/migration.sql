-- Spec 1 §5: the last active ADMIN can never be closed, demoted or deleted.
-- The application checks first, under the same lock, and answers a clear error (updateUser and
-- closeAdminBeforeDelete in features/auth/_internal/users.service.ts). These triggers are the guarantee for
-- every path outside the app (psql, scripts). The app reads SQLSTATE UF001 as 409 LAST_ADMIN.
--
-- 7203105 is the advisory lock the users service takes before it reads: one change to the set of active
-- ADMINs at a time. In READ COMMITTED the check below sees what committed while this session waited for the lock.

CREATE FUNCTION ufaq_keep_one_admin() RETURNS trigger AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(7203105);
  IF NOT EXISTS (SELECT 1 FROM "users" WHERE "role" = 'ADMIN' AND "is_active") THEN
    RAISE EXCEPTION 'LAST_ADMIN: the last active admin cannot be closed, demoted or deleted' USING ERRCODE = 'UF001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_keep_one_admin_update"
  AFTER UPDATE OF "role", "is_active" ON "users"
  FOR EACH ROW
  WHEN (OLD."role" = 'ADMIN' AND OLD."is_active" AND NOT (NEW."role" = 'ADMIN' AND NEW."is_active"))
  EXECUTE FUNCTION ufaq_keep_one_admin();

CREATE TRIGGER "users_keep_one_admin_delete"
  AFTER DELETE ON "users"
  FOR EACH ROW
  WHEN (OLD."role" = 'ADMIN' AND OLD."is_active")
  EXECUTE FUNCTION ufaq_keep_one_admin();
