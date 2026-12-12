"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flame, Languages, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { useI18n } from "@/lib/i18n/context";

export function LoginForm() {
  const { t, isAr, toggle } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
        <div className="absolute inset-0 bg-[radial-gradient(1000px_500px_at_70%_80%,rgba(255,107,44,0.22),transparent_60%),radial-gradient(700px_500px_at_20%_10%,rgba(56,189,248,0.12),transparent_60%)]" />
        <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(rgba(34,48,74,0.55)_1px,transparent_1px),linear-gradient(90deg,rgba(34,48,74,0.55)_1px,transparent_1px)] [background-size:64px_64px]" />

        <div className="relative flex h-full flex-col justify-between p-10">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-ember/15 text-ember ring-1 ring-ember/40">
              <Flame className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">GCC LAB</p>
              <p className="text-lg font-bold text-white">
                {t("Fire Safety Simulator", "محاكي السلامة من الحرائق")}
              </p>
            </div>
          </div>

          <div className="max-w-lg">
            <h2 className="text-3xl font-black leading-snug text-white">
              {t(
                "Practise the decision, not just the answer.",
                "تدرّب على القرار، لا على الإجابة فقط.",
              )}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              {t(
                "Branching fire scenarios, realistic smoke and flame cues, and a server-graded practical assessment. No trainee ever sees the correct answer before choosing.",
                "سيناريوهات حرائق متفرعة، مؤثرات دخان ولهب واقعية، وتقييم عملي يُصحح على الخادم. لا يرى المتدرب الإجابة الصحيحة قبل أن يختار.",
              )}
            </p>
            <ul className="mt-6 space-y-3 text-sm text-slate-300">
              {[
                [t("Trained responders and ordinary staff are separated.", "فصل صريح بين المستجيب المدرّب والموظف العادي.")],
                [t("Critical safety errors fail the attempt automatically.", "أخطاء السلامة الحرجة تُرسب المحاولة تلقائياً.")],
                [t("Every attempt is versioned to the published scenario.", "كل محاولة مرتبطة بنسخة السيناريو المنشورة.")],
              ].map(([line]) => (
                <li key={line} className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative h-40">
            <div className="fx-flame absolute bottom-0 start-10 h-28 w-20" />
            <div className="fx-flame absolute bottom-0 start-28 h-40 w-24" style={{ animationDelay: "0.4s" }} />
            <div className="fx-flame absolute bottom-0 start-52 h-24 w-16" style={{ animationDelay: "0.9s" }} />
            <div className="fx-smoke absolute bottom-24 start-16 h-32 w-40" />
            <div className="fx-smoke absolute bottom-32 start-48 h-40 w-52" style={{ animationDelay: "3s" }} />
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center justify-between">
            <div className="flex items-center gap-2.5 lg:hidden">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-ember/15 text-ember ring-1 ring-ember/40">
                <Flame className="h-5 w-5" />
              </span>
              <span className="font-bold text-white">{t("Fire Simulator", "محاكي الحرائق")}</span>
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
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="ps-9"
                  dir="ltr"
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose">{error}</p>
            )}

            <Button type="submit" size="lg" loading={loading} className="w-full">
              {t("Sign in", "دخول")}
            </Button>
          </form>

          <div className="mt-7 rounded-xl border border-line-soft bg-panel/60 p-3 text-[11px] leading-relaxed text-slate-400">
            <p className="font-semibold text-slate-300">{t("Demo accounts (seeded)", "حسابات تجريبية (مزروعة)")}</p>
            <p className="mt-1 font-mono" dir="ltr">
              admin@gcclab.com · trainer@gcclab.com · reviewer@gcclab.com · trainee@gcclab.com
            </p>
            <p className="font-mono" dir="ltr">
              {t("Password", "كلمة المرور")}: GCCLab@2026
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
