"use client";

import { useState } from "react";
import { LockKeyhole, CheckCircle2 } from "lucide-react";
import { Card, SectionTitle, Button, Input, Label } from "@/components/ui";
import { useI18n } from "@/lib/i18n/context";

export default function ChangePasswordPage() {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError(t("The new password must be at least 8 characters.", "يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف."));
      return;
    }
    if (newPassword !== confirm) {
      setError(t("Passwords do not match.", "كلمتا المرور غير متطابقتين."));
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) {
        if (body?.error === "INCORRECT_CURRENT_PASSWORD") {
          setError(t("Current password is incorrect.", "كلمة المرور الحالية غير صحيحة."));
        } else if (body?.error === "PASSWORD_MUST_CHANGE") {
          setError(t("Choose a password different from the current one.", "اختر كلمة مرور مختلفة عن الحالية."));
        } else {
          setError(t("Could not change the password.", "تعذر تغيير كلمة المرور."));
        }
        return;
      }
      setDone(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
    } catch {
      setError(t("Could not change the password.", "تعذر تغيير كلمة المرور."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <SectionTitle
        title={t("Change password", "تغيير كلمة المرور")}
        subtitle={t("Update the password for your own account.", "تحديث كلمة المرور لحسابك الشخصي.")}
      />
      {done ? (
        <div className="rounded-xl border border-mint/30 bg-mint/10 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-mint">
            <CheckCircle2 className="h-4 w-4" />
            {t("Password changed successfully.", "تم تغيير كلمة المرور بنجاح.")}
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="max-w-md space-y-4">
          <div>
            <Label htmlFor="current-password">{t("Current password", "كلمة المرور الحالية")}</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
              <Input id="current-password" type="password" dir="ltr" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="ps-9" />
            </div>
          </div>
          <div>
            <Label htmlFor="self-new-password">{t("New password", "كلمة المرور الجديدة")}</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
              <Input id="self-new-password" type="password" dir="ltr" minLength={8} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="ps-9" />
            </div>
          </div>
          <div>
            <Label htmlFor="self-confirm-password">{t("Confirm new password", "تأكيد كلمة المرور الجديدة")}</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
              <Input id="self-confirm-password" type="password" dir="ltr" minLength={8} required value={confirm} onChange={(event) => setConfirm(event.target.value)} className="ps-9" />
            </div>
          </div>
          {error && <p className="text-xs text-rose">{error}</p>}
          <Button type="submit" loading={loading}>{t("Change password", "تغيير كلمة المرور")}</Button>
        </form>
      )}
    </Card>
  );
}
