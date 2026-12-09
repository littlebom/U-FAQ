import { describe, expect, it } from "vitest";
import { pgAdapterConfig } from "./pg-adapter.mjs";

const DB_URL = "postgresql://ufaq:ufaq@localhost:5432/ufaq";

describe("pgAdapterConfig", () => {
  it("asks for a UTC session on every connection", () => {
    expect(pgAdapterConfig(DB_URL, {})).toEqual({ connectionString: DB_URL, options: "-c TimeZone=UTC" });
  });

  it("keeps the UTC session when certificate checks are off, and still drops sslmode from the URL", () => {
    expect(pgAdapterConfig(`${DB_URL}?sslmode=require&schema=public`, { DATABASE_SSL_NO_VERIFY: "true" })).toEqual({
      connectionString: `${DB_URL}?schema=public`,
      ssl: { rejectUnauthorized: false },
      options: "-c TimeZone=UTC",
    });
  });

  it("points at a closed port, not at the default database, when there is no URL", () => {
    const config = pgAdapterConfig(undefined, {});
    expect(config.connectionString).toContain("database_url_is_not_set");
    expect(config.options).toBe("-c TimeZone=UTC");
  });
});
