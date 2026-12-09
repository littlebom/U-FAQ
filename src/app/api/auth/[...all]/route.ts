import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/features/auth/server";

/** better-auth's endpoints: sign-in (email link, password, Microsoft), callbacks, session, sign-out, delete-user. */
export const { GET, POST } = toNextJsHandler(auth);
