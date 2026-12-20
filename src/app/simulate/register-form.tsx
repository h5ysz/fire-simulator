"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ClipboardList, ShieldCheck, UserRound } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";

interface SessionView {
  traineeName: string;
  nationalId: string;
  companyName: string | null;
  city: string | null;
  email: string | null;
  courseName: string | null;
  examNo: string | null;
  trainerId?: string | null;
  trainerName?: string | null;
  course?: string | null;
  courseSessionId?: string | null;
}

const EMPTY = {
  traineeName: "",
  nationalId: "",
  companyName: "",
  city: "",
  email: "",
  courseName: "",
  examNo: "",
};

export function RegisterForm({
  trainerCode = null,
  trainerName = null,
  invalidTrainerCode = false,
  course = null,
  trainerId = null,
  openSessionId = null,
  openSessionCourse = null,
}: {
  trainerCode?: string | null;
  trainerName?: string | null;
  invalidTrainerCode?: boolean;
  course?: "FIRE" | "DRIVING" | null;
  trainerId?: string | null;
  openSessionId?: string | null;
  openSessionCourse?: "FIRE" | "DRIVING" | null;
}) {
  const { t, isAr } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState({ ...EMPTY });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<SessionView | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .get<SessionView | null>("/api/public/session")
      .then((session) => {
        if (!alive) return;
        if (session) {
          setRegistered(session);
          setForm({
            traineeName: session.traineeName,
            nationalId: session.nationalId,
            companyName: session.companyName ?? "",
            city: session.city ?? "",
            email: session.email ?? "",
            courseName: session.courseName ?? "",
            examNo: session.examNo ?? "",
          });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/public/session", { ...form, trainerCode, course });
      router.push("/simulate/rooms");
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("Could not save your details. Check the fields and try again.", "تعذر حفظ بياناتك. تحقق من الحقول وحاول مرة أخرى."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitRegistered() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/public/session", { ...form, trainerCode, course });
      router.push("/simulate/rooms");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not save your details.", "تعذر حفظ بياناتك."));
    } finally {
      setBusy(false);
    }
  }

  async function changeDetails() {
    setBusy(true);
    await api.delete("/api/public/session").catch(() => undefined);
    setRegistered(null);
    setForm({ ...EMPTY });
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="text-center">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-ember">
          {course === "DRIVING" ? t("Defensive Driving training center", "مركز تدريب القيادة الوقائية") : course === "FIRE" ? t("Virtual fire training center", "مركز التدريب الافتراضي على الحرائق") : t("GCC LAB training center", "مركز تدريب GCC LAB")}
        </p>
        <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">
          {t("Register your details", "سجّل بياناتك")}
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-sm subtle">
          {t(
            "No account or password is needed. Your details are saved in a secure session and appear on your report.",
            "لا تحتاج إلى حساب أو كلمة مرور. تُحفظ بياناتك في جلسة آمنة وتظهر في تقريرك.",
          )}
        </p>
      </div>

      <Card className="space-y-5 p-5 sm:p-7">
        <div className="flex items-center gap-2 rounded-xl border border-mint/25 bg-mint/5 p-3 text-xs text-mint">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          {t(
            "After registration you will see only the simulation rooms that are open right now.",
            "بعد التسجيل سترى فقط غرف المحاكاة المفتوحة حالياً.",
          )}
        </div>

        {trainerName && (
          <div className="rounded-xl border border-sky/25 bg-sky/5 p-3 text-sm text-sky">
            {t(`Trainer course: ${trainerName}`, `دورة المدرب: ${trainerName}`)}
            {course === "DRIVING"
              ? t(" — 🚗 Defensive Driving", " — 🚗 القيادة الوقائية")
              : course === "FIRE"
                ? t(" — 🔥 Fire Safety", " — 🔥 سلامة الحرائق")
                : ""}
          </div>
        )}
        {invalidTrainerCode && (
          <div className="rounded-xl border border-amber/35 bg-amber/10 p-3 text-sm text-amber">
            {t(
              "This trainer QR code is no longer valid. You can still register; your result will go to the administration.",
              "باركود المدرب هذا لم يعد صالحاً. يمكنك التسجيل، وستذهب نتيجتك إلى الإدارة.",
            )}
          </div>
        )}

        {registered && !loading && (() => {
          // Stale registration: this device registered earlier under a
          // different trainer QR, a different course, or an older
          // course session of the SAME trainer. Continuing silently
          // would attribute the result to the wrong sitting, so the
          // primary action becomes re-registering under this QR.
          const effectiveCourse = course ?? openSessionCourse;
          const stale =
            (trainerId != null && registered.trainerId !== trainerId) ||
            (openSessionId != null && registered.courseSessionId !== openSessionId) ||
            (effectiveCourse != null && registered.course != null && registered.course !== effectiveCourse);
          return (
          <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${stale ? "border-amber/50 bg-amber/10" : "border-sky/25 bg-sky/5"}`}>
            {stale && (
              <p className="w-full text-sm font-bold text-amber">
                {t(
                  "You are registered from an earlier session. Register again under this trainer/course so your result is recorded in the right session.",
                  "أنت مسجّل من جلسة سابقة. سجّل من جديد عند هذا المدرب/الدورة حتى تُحسب نتيجتك في الدورة الصحيحة.",
                )}
              </p>
            )}
            <div className="text-sm">
              <p className="font-bold text-white">{registered.traineeName}</p>
              <p className="text-xs subtle" dir="ltr">
                {`••••${registered.nationalId.slice(-4)}`} · {registered.companyName}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {stale ? (
                <>
                  <Button size="sm" onClick={() => void submitRegistered()} disabled={busy}>
                    {trainerName ? t(`Register under ${trainerName}`, `التسجيل عند ${trainerName}`) : t("Register for this course", "التسجيل في هذه الدورة")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => router.push("/simulate/rooms")}>
                    {t("Continue with old registration", "المتابعة بالتسجيل القديم")}
                  </Button>
                </>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => router.push("/simulate/rooms")}>
                  {t("Continue to rooms", "المتابعة إلى الغرف")}
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => void changeDetails()} disabled={busy}>
                {t("Change details", "تغيير البيانات")}
              </Button>
            </div>
          </div>
          );
        })()}

        {!registered && (
          <form onSubmit={(event) => void submit(event)} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>{t("Full name", "الاسم الكامل")}</Label>
              <Input
                required
                value={form.traineeName}
                onChange={(event) => setForm({ ...form, traineeName: event.target.value })}
                placeholder={isAr ? "مثال: أحمد محمد العتيبي" : "e.g. Ahmed Mohammed"}
                autoComplete="name"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("National ID / Iqama", "رقم الهوية / الإقامة")}</Label>
              <Input
                required
                inputMode="numeric"
                value={form.nationalId}
                onChange={(event) => setForm({ ...form, nationalId: event.target.value })}
                placeholder="1098765432"
                dir="ltr"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("Company", "الشركة")}</Label>
              <Input
                required
                value={form.companyName}
                onChange={(event) => setForm({ ...form, companyName: event.target.value })}
                placeholder={isAr ? "اسم الشركة" : "Company name"}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("City", "المدينة")}</Label>
              <Input required value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} placeholder={isAr ? "مثال: الدمام" : "e.g. Dammam"} autoComplete="address-level2" />
            </div>
            <div className="space-y-1.5">
              <Label>{t("Email (optional)", "البريد الإلكتروني (اختياري)")}</Label>
              <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@example.com" autoComplete="email" dir="ltr" />
            </div>
            <div className="space-y-1.5">
              <Label>{t("Course name (optional)", "اسم الدورة (اختياري)")}</Label>
              <Input
                value={form.courseName}
                onChange={(event) => setForm({ ...form, courseName: event.target.value })}
                placeholder={course === "DRIVING" ? (isAr ? "القيادة الوقائية" : "Defensive Driving") : isAr ? "السلامة من الحرائق" : "Fire safety practical"}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("Exam number (optional)", "رقم الاختبار (اختياري)")}</Label>
              <Input
                value={form.examNo}
                onChange={(event) => setForm({ ...form, examNo: event.target.value })}
                dir="ltr"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button type="submit" loading={busy} disabled={busy || loading}>
                <UserRound className="h-4 w-4" />
                {t("Save and choose a room", "حفظ واختيار غرفة")}
              </Button>
              {error && <span className="text-sm text-rose">{error}</span>}
            </div>
          </form>
        )}
      </Card>

      <p className="flex items-center justify-center gap-2 text-center text-[11px] subtle">
        <ClipboardList className="h-3.5 w-3.5" />
        {t(
          "Your results are stored automatically at the end of each simulation.",
          "تُحفظ نتيجتك تلقائياً في نهاية كل محاكاة.",
        )}
      </p>
    </div>
  );
}
