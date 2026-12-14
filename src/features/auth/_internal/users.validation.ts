import { z } from "zod";

/** The most rows one list answer carries (plan 1F decision 7): the page asks for a search beyond it. */
export const USER_LIST_LIMIT = 200;

export const userListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(["staff", "user", "all"]).default("staff"),
});

const email = z.string().trim().toLowerCase().pipe(z.email().max(320));

/** Spec §5 step 1: an ADMIN adds an email and a staff role. */
export const addStaffInput = z.strictObject({
  email,
  name: z.string().trim().min(1).max(100).optional(),
  role: z.enum(["STAFF", "SUPERVISOR", "ADMIN"]),
});

export const updateUserInput = z
  .strictObject({
    role: z.enum(["USER", "STAFF", "SUPERVISOR", "ADMIN"]).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => value.role !== undefined || value.isActive !== undefined, { message: "nothing to update" });

export type UserListQuery = z.infer<typeof userListQuery>;
export type AddStaffInput = z.infer<typeof addStaffInput>;
export type UpdateUserInput = z.infer<typeof updateUserInput>;
