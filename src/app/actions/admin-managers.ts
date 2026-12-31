"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { adminTr } from "@/lib/admin-lang";
import { db } from "@/lib/db";
import { clientIp, hit } from "@/lib/guard";
import { managerChangeInput, mayChangeManager, MIN_MANAGER_PASSWORD, newManagerInput } from "@/lib/manager-rules";
import { hashPassword, verifyPassword } from "@/lib/password";
import { logSecurity } from "@/lib/security-log";

type State = { ok?: boolean; message?: string };
type Tr = Awaited<ReturnType<typeof adminTr>>["tr"];

const problem = (field: PropertyKey | undefined, tr: Tr) =>
  field === "password"
    ? tr(`كلمة السر ديال المسؤول خاصها ${MIN_MANAGER_PASSWORD} حرف على الأقل.`, `The manager's password needs at least ${MIN_MANAGER_PASSWORD} characters.`)
    : field === "email"
      ? tr("الإيميل ماشي صحيح.", "The email is not valid.")
      : field === "current"
        ? tr("كتب كلمة السر ديالك نتا.", "Type your own password.")
        : tr("تحقق من الاسم.", "Check the name.");

/** Full access is handed out only by someone who knows the password, not by whoever finds an open panel. */
async function wrongOwnPassword(meId: string, current: string, tr: Tr) {
  if ((await hit(`managers:${meId}`, 900)) > 5) return tr("محاولات كثيرة. انتظر 15 دقيقة.", "Too many attempts. Wait 15 minutes.");
  const me = await db.adminUser.findUniqueOrThrow({ where: { id: meId }, select: { passwordHash: true } });
  return (await verifyPassword(current, me.passwordHash)) ? null : tr("كلمة السر ديالك غالطة.", "Your password is wrong.");
}

/** A second person with the whole panel. They sign in on /admin/login like the owner. */
export async function createManager(_: State, fd: FormData): Promise<State> {
  const me = await requireAdmin();
  const { tr } = await adminTr();
  const parsed = newManagerInput.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, message: problem(parsed.error.issues[0]?.path[0], tr) };
  const { name, email, password, current } = parsed.data;
  const refused = await wrongOwnPassword(me.id, current, tr);
  if (refused) return { ok: false, message: refused };
  if (await db.adminUser.findUnique({ where: { email }, select: { id: true } })) {
    return { ok: false, message: tr("هاد الإيميل عندو حساب من قبل.", "This email already has an account.") };
  }
  await db.adminUser.create({ data: { name, email, role: "OWNER", addedBy: me.email, passwordHash: await hashPassword(password) } });
  const ip = await clientIp();
  after(() => logSecurity("manager_added", { userId: me.id, email: me.email, ip, detail: email }));
  revalidatePath("/admin/staff");
  return { ok: true, message: tr("تزاد المسؤول. عطيه الإيميل وكلمة السر باش يدخل.", "Manager added. Give them the email and password to sign in.") };
}

/** On/off and an optional new password, for managers added from the panel only. */
export async function updateManager(_: State, fd: FormData): Promise<State> {
  const me = await requireAdmin();
  const { tr } = await adminTr();
  const parsed = managerChangeInput.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, message: problem(parsed.error.issues[0]?.path[0], tr) };
  const { id, active, password, current } = parsed.data;
  const refused = await wrongOwnPassword(me.id, current, tr);
  if (refused) return { ok: false, message: refused };
  const target = await db.adminUser.findUnique({ where: { id }, select: { id: true, email: true, role: true, addedBy: true } });
  if (!target || !mayChangeManager(me, target)) return { ok: false, message: tr("هاد الحساب ما يمكنش يتبدل من هنا.", "This account cannot be changed from here.") };
  // Switched off = out at once (getAdmin checks it); a new password also ends their open sessions.
  await db.adminUser.update({ where: { id }, data: { isActive: active === "1", ...(password ? { passwordHash: await hashPassword(password) } : {}) } });
  const ip = await clientIp();
  after(() => logSecurity("manager_changed", { userId: me.id, email: me.email, ip, detail: `${target.email}: ${active === "1" ? "on" : "off"}${password ? ", new password" : ""}` }));
  revalidatePath("/admin/staff");
  return { ok: true, message: tr("تحفظ.", "Saved.") };
}
