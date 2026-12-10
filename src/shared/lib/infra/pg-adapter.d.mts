import type { PrismaPg } from "@prisma/adapter-pg";

export declare function pgAdapterConfig(
  url: string | undefined,
  env?: Record<string, string | undefined>,
): { connectionString: string; options: string; ssl?: { rejectUnauthorized: boolean } };
export declare function createPgAdapter(url: string | undefined): PrismaPg;
export declare function createScriptPgAdapter(url: string | undefined, name?: string): PrismaPg;
