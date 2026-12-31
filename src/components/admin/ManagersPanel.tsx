import { ChevronDown, ShieldCheck } from "lucide-react";
import { createManager, updateManager } from "@/app/actions/admin-managers";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { adminTr } from "@/lib/admin-lang";
import { adminLocale } from "@/lib/admin-tr";
import { db } from "@/lib/db";
import { mayChangeManager, MIN_MANAGER_PASSWORD } from "@/lib/manager-rules";
import { TIME_ZONE } from "@/lib/time";
import { ActionForm } from "./ActionForm";
import { inputClass, L, Panel } from "./ui";

/** Everyone with the whole panel, and the form that adds one. The page has already checked the owner. */
export async function ManagersPanel({ me }: { me: { id: string } }) {
  const [{ tr, lang }, managers] = await Promise.all([
    adminTr(),
    db.adminUser.findMany({
      where: { role: "OWNER" },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, role: true, isActive: true, addedBy: true, lastLoginAt: true },
    }),
  ]);
  const seen = new Intl.DateTimeFormat(adminLocale(lang), { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });
  const own = (
    <L label={tr("كلمة السر ديالك نتا (للتأكيد)", "Your own password (to confirm)")} className="sm:col-span-2">
      <input name="current" type="password" required maxLength={200} dir="ltr" autoComplete="current-password" className={`${inputClass} text-start`} />
    </L>
  );

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Panel title={tr("زيد مسؤول", "Add a manager")}>
        <ActionForm
          action={createManager}
          submitLabel={tr("زيد المسؤول", "Add manager")}
          className="grid gap-3 sm:grid-cols-2"
        >
          <L label={tr("الاسم", "Name")}>
            <input name="name" required minLength={2} maxLength={80} autoComplete="off" className={inputClass} />
          </L>
          <L label={tr("الإيميل (للدخول)", "Email (to sign in)")}>
            <input name="email" type="email" required maxLength={120} dir="ltr" autoComplete="off" className={`${inputClass} text-start`} />
          </L>
          <L label={tr(`كلمة سر مؤقتة ليه (${MIN_MANAGER_PASSWORD} حرف على الأقل)`, `A temporary password for them (at least ${MIN_MANAGER_PASSWORD} characters)`)} className="sm:col-span-2">
            <input name="password" type="text" required minLength={MIN_MANAGER_PASSWORD} maxLength={200} dir="ltr" autoComplete="off" className={`${inputClass} text-start`} />
          </L>
          {own}
        </ActionForm>
        <p className="mt-3 flex items-start gap-2 text-xs text-warm-600">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {tr(
            "المسؤول عندو كاع الصلاحيات بحالك: الأرباح، ثمن الشراء، المنتجات، الإعدادات، ويقدر يزيد مسؤولين. من بعد أول دخول، يبدل كلمة السر من «الحساب ديالي».",
            "A manager can do everything you can: profits, purchase prices, products, settings, and adding managers. After the first sign-in, they change the password in \"My account\".",
          )}
        </p>
      </Panel>

      <Panel title={tr("المسؤولين", "Managers")}>
        <ul className="flex flex-col gap-2">
          {managers.map((m) => {
            const head = (
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  {m.name}
                  {m.id === me.id ? <Badge tone="neutral">{tr("نتا", "You")}</Badge> : null}
                  {m.isActive ? null : <Badge tone="neutral">{tr("موقوف", "Off")}</Badge>}
                </span>
                <span className="block text-xs break-all text-warm-600">
                  <bdi dir="ltr">{m.email}</bdi>
                </span>
                <span className="block text-xs text-warm-600">
                  {m.lastLoginAt ? tr(`آخر دخول ${seen.format(m.lastLoginAt)}`, `Last sign-in ${seen.format(m.lastLoginAt)}`) : tr("مازال ما دخلش", "Never signed in")}
                </span>
              </span>
            );
            if (!mayChangeManager(me, m)) {
              return (
                <li key={m.id} className="rounded-xl admin-field px-3 py-2">
                  {head}
                </li>
              );
            }
            return (
              <li key={m.id}>
                <details className="group rounded-xl admin-field">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2">
                    {head}
                    <ChevronDown className="size-4 shrink-0 text-warm-600 transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <ActionForm action={updateManager} submitLabel={tr("حفظ", "Save")} variant="dark" className="grid gap-3 border-t border-warm-200/60 p-3 sm:grid-cols-2">
                    <input type="hidden" name="id" value={m.id} />
                    <L label={tr("الحساب", "Account")} className="sm:col-span-2">
                      {/* Keyed: the list keeps its first value otherwise, and the next save would undo this one. */}
                      <Select key={String(m.isActive)} name="active" defaultValue={m.isActive ? "1" : "0"} className={inputClass}>
                        <option value="1">{tr("خدام", "Active")}</option>
                        <option value="0">{tr("موقوف (ما يقدرش يدخل)", "Off (cannot sign in)")}</option>
                      </Select>
                    </L>
                    <L label={tr("كلمة سر جديدة (خليها خاوية باش تبقى القديمة)", "New password (leave empty to keep the current one)")} className="sm:col-span-2">
                      <input name="password" type="text" minLength={MIN_MANAGER_PASSWORD} maxLength={200} dir="ltr" autoComplete="off" className={`${inputClass} text-start`} />
                    </L>
                    {own}
                  </ActionForm>
                </details>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-warm-600">
          {tr("الحسابات الأصلية ديال المتجر ما يقدر حتى مسؤول يوقفها من هنا.", "No manager can switch off the shop's original accounts from here.")}
        </p>
      </Panel>
    </div>
  );
}
