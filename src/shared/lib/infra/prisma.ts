import { PrismaClient } from "@/generated/prisma";
import { createPgAdapter } from "./pg-adapter.mjs";

/**
 * One client per copy of the generated module, kept across dev reloads. `next dev` bundles the generated client once
 * for pages and once for route handlers; a client made by the other copy does not recognise this copy's `Prisma.sql`
 * fragments (they would be sent as a `$1` parameter) or error classes, so each copy keys its own client.
 */
const globalForPrisma = globalThis as unknown as { prismaClients: Map<typeof PrismaClient, PrismaClient> | undefined };

function createPrismaClient() {
  return new PrismaClient({
    adapter: createPgAdapter(process.env.DATABASE_URL),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

const clients = globalForPrisma.prismaClients ?? new Map<typeof PrismaClient, PrismaClient>();

export const prisma = clients.get(PrismaClient) ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  clients.set(PrismaClient, prisma);
  globalForPrisma.prismaClients = clients;
}
