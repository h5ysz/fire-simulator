"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { LabLogo } from "@/components/brand/lab-logo";
import { Button, Input, Label } from "@/components/ui";
import { useI18n } from "@/lib/i18n/context";

export default function ResetPasswordPage() {
  const { t } = useI18n();
  const search = useSearchParams();
  const token = search.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError(t("Password must be at least 8 characters.", "يجب ألا تقل كلمة المرور عن 8 أحرف."));
      return;
    }
    if (password !== confirm) {
      setError(t("Passwords do not match.", "كلمتا المرور غير متطابقتين."));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) {
        setError(t("This reset link is invalid or has expired.", "رابط إعادة التعيين غير صالح أو انتهت صلاحيته."));
        return;
      }
      setDone(true);
    } catch {
      setError(t("Could not update the password.", "تعذر تحديث كلمة المرور."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-white px-4 py-10">
      <div className="mx-auto mb-8 max-w-sm"><LabLogo imageClassName="h-11" /></div>
      <div className="mx-auto w-full max-w-sm rounded-2xl border border-line-soft p-6 shadow-sm">
        {done ? (
          <div>
            <h1 className="text-xl font-bold text-burgundy-deep">{t("Password updated", "تم تحديث كلمة المرور")}</h1>
            <p className="mt-2 text-sm text-burgundy-deep/70">{t("You can now sign in with your new password.", "يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.")}</p>
            <Link href="/login"><Button size="lg" className="mt-5 w-full">{t("Sign in", "تسجيل الدخول")}</Button></Link>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h1 className="text-xl font-bold text-burgundy-deep">{t("Set a new password", "تعيين كلمة مرور جديدة")}</h1>
            <div className="mt-5">
              <Label htmlFor="new-password">{t("New password", "كلمة المرور الجديدة")}</Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
                <Input id="new-password" type={showPassword ? "text" : "password"} dir="ltr" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="px-9" />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-burgundy" aria-label={showPassword ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </div>
            <div className="mt-4">
              <Label htmlFor="confirm-password">{t("Confirm password", "تأكيد كلمة المرور")}</Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
                <Input id="confirm-password" type={showConfirm ? "text" : "password"} dir="ltr" minLength={8} required value={confirm} onChange={(event) => setConfirm(event.target.value)} className="px-9" />
                <button type="button" onClick={() => setShowConfirm((visible) => !visible)} className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-burgundy" aria-label={showConfirm ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}>{showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </div>
            {!token && <p className="mt-3 text-xs text-rose">{t("Missing reset link.", "رابط إعادة التعيين مفقود.")}</p>}
            {error && <p className="mt-3 text-xs text-rose">{error}</p>}
            <Button type="submit" size="lg" loading={loading} disabled={!token} className="mt-5 w-full">
              {t("Update password", "تحديث كلمة المرور")}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
