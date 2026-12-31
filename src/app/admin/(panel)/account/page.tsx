import { ShieldCheck, ShieldOff } from "lucide-react";
import { cancel2faSetup, confirm2faSetup, disable2fa, regenerateBackupCodes, start2faSetup } from "@/app/actions/admin-2fa";
import { changeOwnPassword } from "@/app/actions/admin-password";
import { ActionForm } from "@/components/admin/ActionForm";
import { TwoFactorCodeForm } from "@/components/admin/TwoFactorForm";
import { inputClass, L, PageHeader, Panel } from "@/components/admin/ui";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin";
import { adminTr } from "@/lib/admin-lang";
import { adminLocale } from "@/lib/admin-tr";
import { db } from "@/lib/db";
import { TIME_ZONE } from "@/lib/time";
import { groupKey, openTotpSecret, otpauthUrl } from "@/lib/totp";
import { adminTitle } from "@/lib/admin-title";

export const generateMetadata = () => adminTitle("الحساب", "Account");

const BAD = new Set(["login_failed", "login_blocked", "2fa_failed", "admin_denied"]);

/** The owner's account: two-step login (optional), password, and the security log. */
export default async function AccountPage() {
  const [me, { tr, lang }] = await Promise.all([requireAdmin(), adminTr()]);
  const user = await db.adminUser.findUniqueOrThrow({
    where: { id: me.id },
    select: { email: true, totpSecret: true, totpEnabledAt: true, totpBackupCodes: true },
  });
  const events = await db.securityEvent.findMany({ orderBy: { createdAt: "desc" }, take: 40 });
  const stamp = new Intl.DateTimeFormat(adminLocale(lang), { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });
  const LABELS: Record<string, [string, string]> = {
    login_ok: ["دخول", "Signed in"],
    login_failed: ["دخول فاشل", "Failed login"],
    login_blocked: ["تسدّ الدخول مؤقتاً", "Login blocked"],
    "2fa_failed": ["رمز خاطئ", "Wrong code"],
    password_changed: ["تبدلات كلمة السر", "Password changed"],
    manager_added: ["تزاد مسؤول", "Manager added"],
    manager_changed: ["تبدل حساب مسؤول", "Manager account changed"],
    admin_denied: ["موظف حاول صفحة ممنوعة", "Agent tried an owner page"],
    admin_visit: ["زيارة اللوحة", "Panel visit"],
  };
  const label = (type: string) => tr(...(LABELS[type] ?? [type, type]));
  const enabled = !!user.totpEnabledAt;
  // A setup in progress: the key is shown to the owner only, on this page, until confirmed.
  const pendingKey = enabled ? null : openTotpSecret(user.totpSecret);
  const date = new Intl.DateTimeFormat(adminLocale(lang), { dateStyle: "medium", timeZone: TIME_ZONE });

  return (
    <>
      <PageHeader title={tr("الحساب ديالي", "My account")} description={user.email} />

      <Panel title={tr("التحقق بخطوتين", "Two-step login")}>
        <div className="flex flex-col gap-4">
          <p className="flex flex-wrap items-center gap-2 text-sm text-warm-800">
            {enabled ? (
              <>
                <ShieldCheck className="size-5 text-success" aria-hidden="true" />
                <Badge tone="success">{tr("مفعّل", "On")}</Badge>
                {tr(`من ${date.format(user.totpEnabledAt!)}`, `since ${date.format(user.totpEnabledAt!)}`)} ·{" "}
                {tr(`${user.totpBackupCodes.length} رموز احتياطية باقية`, `${user.totpBackupCodes.length} backup codes left`)}
              </>
            ) : (
              <>
                <ShieldOff className="size-5 text-warm-600" aria-hidden="true" />
                <Badge tone="neutral">{tr("مطفي", "Off")}</Badge>
                {tr("الدخول بكلمة السر فقط.", "Password only.")}
              </>
            )}
          </p>
          <p className="max-w-prose text-sm text-warm-600">
            {tr(
              "من بعد كلمة السر، اللوحة كتطلب رمز ديال 6 أرقام كيتبدل كل 30 ثانية فتطبيق فهاتفك (Google Authenticator ولا Microsoft Authenticator). إلا شي حد عرف كلمة السر، ما يقدرش يدخل بلا الهاتف.",
              "After the password, the panel asks for a 6-digit code that changes every 30 seconds in an app on your phone (Google Authenticator or Microsoft Authenticator). Someone who learns the password still can't get in without the phone.",
            )}
          </p>

          {enabled ? (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <h3 className="text-base font-bold text-ink">{tr("رموز احتياطية جداد", "New backup codes")}</h3>
                <p className="text-sm text-warm-600">{tr("القدام كيوقفو كاملين.", "All the old ones stop working.")}</p>
                <TwoFactorCodeForm action={regenerateBackupCodes} submitLabel={tr("صايب رموز جداد", "Make new codes")} />
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-base font-bold text-ink">{tr("إطفاء التحقق بخطوتين", "Turn two-step login off")}</h3>
                <ActionForm action={disable2fa} submitLabel={tr("إطفاء", "Turn off")} variant="outline" confirm={tr("نطفيو التحقق بخطوتين؟", "Turn two-step login off?")}>
                  <L label={tr("رمز من التطبيق ولا رمز احتياطي", "A code from the app, or a backup code")}>
                    <input name="code" required autoComplete="one-time-code" maxLength={20} dir="ltr" className={`${inputClass} max-w-48 text-center tracking-widest`} />
                  </L>
                </ActionForm>
              </div>
            </div>
          ) : pendingKey ? (
            <ol className="flex max-w-prose list-decimal flex-col gap-4 ps-5 text-sm text-warm-800">
              <li>
                {tr("فهاتفك، حل تطبيق المصادقة وزيد حساب جديد.", "On your phone, open the authenticator app and add an account.")}
                <a href={otpauthUrl(pendingKey, user.email)} className="mt-2 flex w-fit text-sm font-semibold text-ink underline underline-offset-4">
                  {tr("ولا، إلا كنتي فاتح اللوحة من الهاتف: اضغط هنا", "Or, if this page is open on the phone: tap here")}
                </a>
              </li>
              <li>
                {tr("اختار «إدخال مفتاح الإعداد» وكتب هاد المفتاح (نوع: حسب الوقت):", "Choose \"Enter a setup key\" and type this key (type: time-based):")}
                <code className="mt-2 block w-fit rounded-lg bg-warm-100 px-3 py-2 font-mono text-base break-all text-ink select-all" dir="ltr">
                  {groupKey(pendingKey)}
                </code>
                <span className="mt-1 block text-xs text-warm-600">{tr("ما تعطي هاد المفتاح لحتى واحد.", "Never share this key.")}</span>
              </li>
              <li>
                {tr("كتب الرمز اللي بان فالتطبيق باش يتفعّل:", "Type the code the app shows to turn it on:")}
                <div className="mt-2">
                  <TwoFactorCodeForm action={confirm2faSetup} submitLabel={tr("تفعيل", "Turn on")} />
                </div>
              </li>
              <li className="list-none">
                <form action={cancel2faSetup}>
                  <button type="submit" className={buttonClass({ variant: "ghost" })}>
                    {tr("إلغاء", "Cancel")}
                  </button>
                </form>
              </li>
            </ol>
          ) : (
            <form action={start2faSetup}>
              <button type="submit" className={buttonClass()}>
                <ShieldCheck className="size-5" aria-hidden="true" />
                {tr("فعّل التحقق بخطوتين", "Turn on two-step login")}
              </button>
            </form>
          )}
        </div>
      </Panel>

      <Panel title={tr("تبديل كلمة السر", "Change password")}>
        <ActionForm action={changeOwnPassword} submitLabel={tr("بدّل كلمة السر", "Change password")} className="flex max-w-sm flex-col gap-3">
          <L label={tr("كلمة السر الحالية", "Current password")}>
            <input name="current" type="password" required autoComplete="current-password" maxLength={200} dir="ltr" className={inputClass} />
          </L>
          <L label={tr("كلمة السر الجديدة (12 حرف على الأقل)", "New password (at least 12 characters)")}>
            <input name="next" type="password" required minLength={12} autoComplete="new-password" maxLength={200} dir="ltr" className={inputClass} />
          </L>
          <L label={tr("عاود كتب الجديدة", "Type the new one again")}>
            <input name="again" type="password" required minLength={12} autoComplete="new-password" maxLength={200} dir="ltr" className={inputClass} />
          </L>
          <p className="text-sm text-warm-600">{tr("أي جهاز آخر داخل بالحساب كيخرج مباشرة.", "Any other device signed in to this account is signed out at once.")}</p>
        </ActionForm>
      </Panel>

      <Panel title={tr("سجل الأمان", "Security log")}>
        {events.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="text-warm-600">
                <tr>
                  <th className="py-2 pe-4 text-start font-semibold">{tr("الوقت", "When")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{tr("الحدث", "Event")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{tr("الإيميل", "Email")}</th>
                  <th className="py-2 text-start font-semibold">IP</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-t border-warm-200">
                    <td className="py-2 pe-4 whitespace-nowrap text-warm-600">{stamp.format(e.createdAt)}</td>
                    <td className="py-2 pe-4">
                      <Badge tone={BAD.has(e.type) ? "danger" : "neutral"}>{label(e.type)}</Badge>
                      {e.detail ? <span className="ms-2 text-warm-600">{e.detail}</span> : null}
                    </td>
                    <td className="py-2 pe-4 text-warm-800" dir="ltr">
                      {e.email ?? "-"}
                    </td>
                    <td className="py-2 font-mono text-warm-600" dir="ltr">
                      {e.ip ?? "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-warm-600">{tr("مازال ما كاين والو.", "Nothing yet.")}</p>
        )}
      </Panel>
    </>
  );
}
