"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, ArrowLeft } from "lucide-react";
import { LabLogo } from "@/components/brand/lab-logo";
import { Button, Input, Label } from "@/components/ui";
import { useI18n } from "@/lib/i18n/context";

export default function ForgotPasswordPage() {
  const { t, isAr } = useI18n();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        setError(t("Enter a valid email address.", "أدخل عنوان بريد إلكتروني صالحاً."));
        return;
      }
      setSubmitted(true);
    } catch {
      setError(t("Could not send the request.", "تعذر إرسال الطلب."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-white px-4 py-10">
      <div className="mx-auto mb-8 max-w-sm">
        <LabLogo imageClassName="h-11" />
      </div>
      <div className="mx-auto w-full max-w-sm rounded-2xl border border-line-soft p-6 shadow-sm">
        <Link href="/login" className="mb-5 inline-flex items-center gap-1 text-xs font-semibold text-burgundy hover:text-burgundy-deep">
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          {t("Back to sign in", "العودة لتسجيل الدخول")}
        </Link>
        {submitted ? (
          <div>
            <h1 className="text-xl font-bold text-burgundy-deep">{t("Check your email", "تحقق من بريدك")}</h1>
            <p className="mt-2 text-sm text-burgundy-deep/70">
              {t("If an active account matches your email, a reset link has been sent.", "إذا كان حساب نشط يطابق بريدك، فقد أُرسل إليه رابط إعادة تعيين كلمة المرور.")}
            </p>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h1 className="text-xl font-bold text-burgundy-deep">{t("Forgot password", "نسيت كلمة المرور")}</h1>
            <p className="mt-2 text-sm text-burgundy-deep/70">{t("Enter your staff email address.", "أدخل بريد الموظف الإلكتروني.")}</p>
            <div className="mt-5">
              <Label htmlFor="reset-email">{t("Email", "البريد الإلكتروني")}</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
                <Input id="reset-email" type="email" dir="ltr" required value={email} onChange={(event) => setEmail(event.target.value)} className="ps-9" />
              </div>
            </div>
            {error && <p className="mt-3 text-xs text-rose">{error}</p>}
            <Button type="submit" size="lg" loading={loading} className="mt-5 w-full">
              {t("Send reset link", "إرسال رابط إعادة التعيين")}
            </Button>
          </form>
        )}
      </div>
      <p className="mt-6 text-center text-xs text-burgundy-deep/60" dir={isAr ? "rtl" : "ltr"}>GCC LAB</p>
    </main>
  );
}
