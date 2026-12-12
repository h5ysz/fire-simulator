import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import { authorizeAttempt, getResult } from "@/lib/simulations/service";
import { getServerLang, pick } from "@/lib/i18n/server";
import { PrintButton } from "./print-button";

function fmtDate(value: string | Date | null, lang: "ar" | "en") {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function fmtDuration(seconds: number | null | undefined, lang: "ar" | "en") {
  if (seconds == null) return "—";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return lang === "ar" ? `${minutes} د ${rest} ث` : `${minutes}m ${rest}s`;
}

const GRADE_LABEL: Record<string, { en: string; ar: string }> = {
  EXCELLENT: { en: "Excellent", ar: "ممتاز" },
  VERY_GOOD: { en: "Very good", ar: "جيد جداً" },
  GOOD: { en: "Good", ar: "جيد" },
  PASS: { en: "Pass", ar: "ناجح" },
  FAIL: { en: "Fail", ar: "راسب" },
};

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { id } = await params;

  try {
    await authorizeAttempt(id, user);
  } catch {
    notFound();
  }

  const data = await getResult(id);
  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);

  if (!data.result) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="panel p-8 text-center">
          <p className="text-sm font-semibold text-white">
            {t("This attempt has not been submitted yet.", "لم تُسلَّم هذه المحاولة بعد.")}
          </p>
          <Link
            href={`/simulations/run/${id}`}
            className="mt-4 inline-flex rounded-xl bg-ember px-4 py-2 text-sm font-semibold text-white"
          >
            {t("Continue the simulation", "متابعة المحاكاة")}
          </Link>
        </div>
      </div>
    );
  }

  const { attempt, scenario, result, decisions } = data;
  const score = attempt.scorePercent ?? result.scorePercent;
  const passed = Boolean(attempt.passed);
  const gradeLabel = GRADE_LABEL[result.grade] ?? { en: result.grade, ar: result.grade };
  const competencies = result.competencies as Array<{
    type: string;
    en: string;
    ar: string;
    correct: number;
    total: number;
  }>;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/simulations" className="text-xs font-semibold text-slate-400 hover:text-white">
          ← {t("Back to simulations", "عودة إلى المحاكاة")}
        </Link>
        <div className="flex items-center gap-2">
          {user.role !== "TRAINEE" && (
            <Link
              href={`/simulations/run/${id}`}
              className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-slate-300 hover:border-ember/40"
            >
              {t("Open the run view", "فتح عرض الجلسة")}
            </Link>
          )}
          <PrintButton label={t("Print / save as PDF", "طباعة / حفظ PDF")} />
        </div>
      </div>

      <article className="panel print-plain overflow-hidden p-0">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft bg-black/20 px-5 py-4 print:bg-white">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-ember">
              GCC LAB · {t("Fire safety simulator", "محاكي السلامة من الحرائق")}
            </p>
            <h1 className="mt-1 text-xl font-bold text-white print:text-black">
              {t("Practical assessment report", "تقرير التقييم العملي")}
            </h1>
            <p className="mt-0.5 text-xs subtle print:text-neutral-600">
              {t("Reference", "المرجع")}: {attempt.refNumber}
            </p>
          </div>
          <div
            className={`rounded-2xl border px-5 py-3 text-center ${
              passed ? "border-mint/40 bg-mint/10" : "border-rose/40 bg-rose/10"
            } print:border-neutral-300 print:bg-white`}
          >
            <p className="text-3xl font-black leading-none tabular-nums text-white print:text-black">
              {score}
              <span className="text-base font-bold">%</span>
            </p>
            <p className={`mt-1 text-xs font-bold ${passed ? "text-mint" : "text-rose"} print:text-black`}>
              {passed ? t("PASS", "ناجح") : t("FAIL", "راسب")}
            </p>
          </div>
        </header>

        {/* Trainee data */}
        <section className="grid gap-x-6 gap-y-3 border-b border-line-soft px-5 py-4 text-sm sm:grid-cols-2">
          {[
            [t("Trainee", "المتدرب"), attempt.traineeName ?? "—"],
            [t("Employee ID", "الرقم الوظيفي"), attempt.employeeId ?? "—"],
            [t("Company", "الشركة"), attempt.companyName ?? "—"],
            [t("Course", "الدورة"), attempt.courseName ?? "—"],
            [t("Scenario", "السيناريو"), t(scenario.title, scenario.titleAr)],
            [t("Scenario reference", "مرجع السيناريو"), scenario.refNumber],
            [t("Started", "البدء"), fmtDate(attempt.startedAt, lang)],
            [t("Completed", "الإكمال"), fmtDate(attempt.submittedAt, lang)],
            [t("Duration", "المدة"), fmtDuration(attempt.durationSec, lang)],
            [t("Mode", "الوضع"), attempt.mode === "TRAINING" ? t("Training", "تدريب") : t("Assessment", "تقييم")],
            [t("Pass threshold", "حد النجاح"), `${scenario.passScore}%`],
            [t("Grade", "التقدير"), t(gradeLabel.en, gradeLabel.ar)],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 border-b border-dashed border-line-soft/60 pb-1.5 last:border-0 print:border-neutral-200">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 print:text-neutral-500">
                {label}
              </span>
              <span className="text-end text-[13px] font-medium text-slate-100 print:text-black">{value}</span>
            </div>
          ))}
        </section>

        {/* Critical fail */}
        {(result.criticalFail || attempt.criticalFail) && (
          <section className="border-b border-rose/30 bg-rose/10 px-5 py-3 print:border-neutral-300 print:bg-white">
            <p className="text-sm font-bold text-rose print:text-black">
              ⚠ {t("Critical safety error recorded", "تم تسجيل خطأ سلامة حرج")}
            </p>
            <p className="mt-1 text-xs text-rose/90 print:text-neutral-700">
              {t(
                "This attempt fails automatically, regardless of the percentage score.",
                "ترسب هذه المحاولة تلقائياً بغض النظر عن النسبة المئوية.",
              )}
            </p>
          </section>
        )}

        {/* Competencies */}
        {competencies.length > 0 && (
          <section className="border-b border-line-soft px-5 py-4">
            <h2 className="mb-3 text-sm font-bold text-white print:text-black">
              {t("Competency summary", "ملخص الكفايات")}
            </h2>
            <div className="space-y-2">
              {competencies.map((item) => {
                const percent = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
                return (
                  <div key={item.type} className="flex items-center gap-3">
                    <span className="w-52 shrink-0 text-xs text-slate-300 print:text-black">
                      {t(item.en, item.ar)}
                    </span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10 print:bg-neutral-200">
                      <span
                        className={`block h-full rounded-full ${percent >= 70 ? "bg-mint" : "bg-amber"}`}
                        style={{ width: `${percent}%` }}
                      />
                    </span>
                    <span className="w-14 text-end text-[11px] font-bold tabular-nums text-slate-300 print:text-black">
                      {item.correct}/{item.total}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Decisions */}
        <section className="px-5 py-4">
          <h2 className="mb-3 text-sm font-bold text-white print:text-black">
            {t("Decision review", "مراجعة القرارات")}
          </h2>
          <div className="space-y-3">
            {decisions.length === 0 && (
              <p className="text-xs subtle">{t("No decisions were recorded.", "لم تُسجَّل أي قرارات.")}</p>
            )}
            {decisions.map((decision, index) => (
              <div
                key={`${decision.stageKey}-${index}`}
                className="rounded-xl border border-line-soft bg-black/15 p-3 print:border-neutral-200 print:bg-white"
              >
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-line px-1.5 py-0.5 text-[10px] font-bold text-slate-400 print:border-neutral-300 print:text-neutral-600">
                    {decision.stageKey}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      decision.correct ? "text-mint" : "text-rose"
                    } print:text-black`}
                  >
                    {decision.correct ? t("Correct", "صحيح") : t("Incorrect", "غير صحيح")}
                  </span>
                  {decision.isCritical && (
                    <span className="rounded border border-rose/40 px-1.5 py-0.5 text-[9px] font-bold text-rose print:border-neutral-400 print:text-black">
                      {t("CRITICAL", "حرج")}
                    </span>
                  )}
                  <span className="ms-auto text-[10px] tabular-nums text-slate-500 print:text-neutral-600">
                    {decision.score} / {decision.maxPoints}
                  </span>
                </div>
                <p className="text-[13px] font-semibold text-slate-100 print:text-black">
                  {t(decision.question, decision.questionAr)}
                </p>
                <p className="mt-1 text-xs text-slate-400 print:text-neutral-700">
                  {t("Your answer", "إجابتك")}:{" "}
                  <span className="text-slate-200 print:text-black">
                    {decision.answers
                      .map((answer) => t(answer.text, answer.textAr))
                      .join(" · ") || "—"}
                  </span>
                </p>
                {decision.explanation && (
                  <p className="mt-1 text-[11px] leading-5 text-slate-500 print:text-neutral-600">
                    {t(decision.explanation, decision.explanationAr ?? "")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Strengths / weaknesses */}
        <section className="grid gap-4 border-t border-line-soft px-5 py-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-mint">
              {t("Strengths", "نقاط القوة")}
            </h3>
            <ul className="space-y-1 text-xs text-slate-300 print:text-black">
              {(result.strengths as Array<{ en: string; ar: string }>).slice(0, 6).map((item, index) => (
                <li key={`strength-${index}`}>• {t(item.en, item.ar)}</li>
              ))}
              {result.strengths.length === 0 && <li className="subtle">—</li>}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-amber">
              {t("Areas to improve", "مجالات التحسين")}
            </h3>
            <ul className="space-y-1 text-xs text-slate-300 print:text-black">
              {(result.weaknesses as Array<{ en: string; ar: string }>).slice(0, 6).map((item, index) => (
                <li key={`weakness-${index}`}>• {t(item.en, item.ar)}</li>
              ))}
              {result.weaknesses.length === 0 && <li className="subtle">—</li>}
            </ul>
          </div>
        </section>

        <footer className="flex flex-wrap items-end justify-between gap-6 border-t border-line-soft px-5 py-5 text-[11px] text-slate-500 print:text-neutral-600">
          <div>
            <p className="font-semibold text-slate-400 print:text-neutral-700">
              {t("Generated by GCC LAB Fire Safety Simulator", "صادر من محاكي السلامة من الحرائق GCC LAB")}
            </p>
            <p>
              {t("Scenario version", "نسخة السيناريو")} {attempt.scenarioVersion} ·{" "}
              {t("Attempt", "المحاولة")} {attempt.attemptNumber}
            </p>
            {attempt.preview && <p>{t("Preview run — not a trainee record", "جلسة معاينة — ليست سجل متدرب")}</p>}
          </div>
          <div className="flex gap-10">
            <div className="text-center">
              <div className="mb-1 h-8 w-36 border-b border-slate-600 print:border-neutral-400" />
              {t("Trainee signature", "توقيع المتدرب")}
            </div>
            <div className="text-center">
              <div className="mb-1 h-8 w-36 border-b border-slate-600 print:border-neutral-400" />
              {t("Trainer signature", "توقيع المدرب")}
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
}
