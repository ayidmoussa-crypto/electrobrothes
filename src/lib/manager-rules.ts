import { z } from "zod";

// Managers see and change everything, so their password follows the owner's own rule, not the agents' 10.
export const MIN_MANAGER_PASSWORD = 12;

const current = z.string().min(1).max(200);

export const newManagerInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(MIN_MANAGER_PASSWORD).max(200),
  current,
});

export const managerChangeInput = z.object({
  id: z.string().min(1).max(40),
  active: z.enum(["1", "0"]),
  // Empty = keep the current one.
  password: z.union([z.literal(""), z.string().min(MIN_MANAGER_PASSWORD).max(200)]).default(""),
  current,
});

/**
 * Whether `me` may switch this manager off or give them a new password. Never one's own account (that is
 * /admin/account), never an agent (their own form), never an account the panel did not add: the shop's own.
 */
export const mayChangeManager = (me: { id: string }, target: { id: string; role: string; addedBy: string | null }) =>
  target.role === "OWNER" && target.addedBy !== null && target.id !== me.id;
