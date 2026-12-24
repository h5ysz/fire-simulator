"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Languages, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { LabLogo } from "@/components/brand/lab-logo";
import { Button, Input, Label } from "@/components/ui";
import { useI18n } from "@/lib/i18n/context";

export function LoginForm() {
  const { t, isAr, toggle } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        setError(
          payload.error === "TOO_MANY_ATTEMPTS"
            ? t("Too many attempts. Try again in a few minutes.", "محاولات كثيرة. حاول بعد دقائق.")
            : t("Incorrect email or password.", "البريد الإلكتروني أو كلمة المرور غير صحيحة."),
        );
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError(t("Could not reach the server.", "تعذر الوصول إلى الخادم."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Scene panel */}
      <div className="relative hidden overflow-hidden border-e border-line-soft lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(1000px_500px_at_70%_80%,rgba(117,25,40,0.09),transparent_60%),radial-gradient(700px_500px_at_20%_10%,rgba(194,86,115,0.05),transparent_60%)]" />

        <div className="relative flex h-full flex-col justify-between p-10">
          <div className="flex items-center gap-4">
            <div>
              <LabLogo imageClassName="h-12" />
              <p className="text-lg font-bold text-burgundy-deep">
                {t(
                  "Fire Safety & Defensive Driving Simulator",
                  "محاكي السلامة من الحرائق والقيادة الوقائية",
                )}
              </p>
            </div>
          </div>

          <div className="relative z-10 max-w-lg">
            <h2 className="text-3xl font-black leading-snug text-burgundy-deep">
              {t(
                "Practise the decision, not just the answer.",
                "تدرّب على القرار، لا على الإجابة فقط.",
              )}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-burgundy-deep/75">
              {t(
                "Realistic fire scenarios and a defensive-driving journey, from getting in the car to arriving safely. No trainee ever sees the correct answer before choosing.",
                "سيناريوهات حرائق واقعية ورحلة قيادة وقائية من ركوب السيارة إلى الوصول بسلام. لا يرى المتدرب الإجابة الصحيحة قبل أن يختار.",
              )}
            </p>
            <ul className="mt-6 space-y-3 text-sm text-burgundy-deep/85">
              {[
                [t("Fire safety: alarm, evacuation, isolation and the right extinguisher.", "السلامة من الحرائق: الإنذار والإخلاء والعزل واختيار الطفاية المناسبة.")],
                [t("Defensive driving: seat belt, mirrors, safe distance and anticipating road hazards.", "القيادة الوقائية: حزام الأمان والمرايا ومسافة الأمان وتوقّع مخاطر الطريق.")],
                [t("Safety comes first in every decision.", "السلامة أولًا في كل قرار.")],
              ].map(([line]) => (
                <li key={line} className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div aria-hidden="true" className="relative mt-auto h-40 w-full" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-1/2 z-0 h-48 w-full max-w-[22rem] -translate-x-1/2"
          >
            <video
              className="h-full w-full object-contain opacity-50"
              style={{
                maskImage: "radial-gradient(ellipse 48% 75% at 50% 58%, #000 14%, transparent 100%)",
                WebkitMaskImage: "radial-gradient(ellipse 48% 75% at 50% 58%, #000 14%, transparent 100%)",
              }}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
            >
              <source src="/media/brand/realistic-fire-overlay.webm" type="video/webm" />
            </video>
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center justify-between">
            <div className="flex items-center gap-3 lg:hidden">
              <LabLogo imageClassName="h-10" />
              <span className="font-bold text-white">{t("Fire & Driving Simulator", "محاكي الحرائق والقيادة")}</span>
            </div>
            <button
              type="button"
              onClick={toggle}
              className="ms-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-ember/50 hover:text-white"
            >
              <Languages className="h-3.5 w-3.5" />
              {isAr ? "English" : "العربية"}
            </button>
          </div>

          <h1 className="text-2xl font-bold text-white">{t("Sign in", "تسجيل الدخول")}</h1>
          <p className="mt-1 text-sm subtle">
            {t("Use the account issued by your training coordinator.", "استخدم الحساب الصادر من منسق التدريب.")}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <Label htmlFor="email">{t("Email", "البريد الإلكتروني")}</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@gcclab.com"
                  className="ps-9"
                  dir="ltr"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="password">{t("Password", "كلمة المرور")}</Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="px-9"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-burgundy"
                  aria-label={showPassword ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}
                  title={showPassword ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">{error}</p>
            )}

            <Button type="submit" size="lg" loading={loading} className="w-full">
              {t("Sign in", "دخول")}
            </Button>
          </form>

          <button
            type="button"
            onClick={() => window.location.assign("/forgot-password")}
            className="mt-4 block w-full text-center text-xs font-semibold text-burgundy hover:text-burgundy-deep"
          >
            {t("Forgot password?", "نسيت كلمة المرور؟")}
          </button>

          {process.env.NODE_ENV !== "production" && <div className="mt-7 rounded-xl border border-line-soft bg-panel/60 p-3 text-[11px] leading-relaxed text-slate-400">
            <p className="font-semibold text-slate-300">{t("Local sign-in", "تسجيل الدخول المحلي")}</p>
            <p className="mt-1">{t("Use the staff credentials configured for this installation.", "استخدم بيانات الموظف المهيأة لهذا النظام.")}</p>
          </div>}
        </div>
      </div>
    </div>
  );
}
