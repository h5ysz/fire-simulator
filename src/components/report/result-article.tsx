"use client";

import { LabLogo } from "@/components/brand/lab-logo";
import type { getResult } from "@/lib/simulations/service";
import { useI18n } from "@/lib/i18n/context";

export type ResultData = Awaited<ReturnType<typeof getResult>>;

type Lang = "ar" | "en";

function fmtDate(value: string | Date | null, lang: Lang) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function fmtDuration(seconds: number | null | undefined, lang: Lang) {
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
  TRAINING: { en: "Training", ar: "تدريب" },
  WITHDRAWN: { en: "Withdrawn", ar: "منسحب" },
};

/** The printable report body shared by the staff and public result pages. */
export function ResultArticle({ data }: { data: ResultData }) {
  const { lang } = useI18n();
  const t = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const { attempt, scenario, result, decisions } = data;
  if (!result) return null;

  const training = data.gradingMode === "training" || result.grade === "TRAINING";
  const score = attempt.scorePercent ?? result.scorePercent;
  const passed = Boolean(attempt.passed);
  const withdrawn = Boolean((attempt as { withdrawn?: boolean }).withdrawn);
  const gradeLabel = GRADE_LABEL[result.grade] ?? { en: result.grade, ar: result.grade };
  const competencies = result.competencies as Array<{
    type: string;
    en: string;
    ar: string;
    correct: number;
    total: number;
  }>;

  return (
    <article className="panel brand-paper print-plain overflow-hidden p-0">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft bg-burgundy px-5 py-4 text-white print:bg-white" style={{ backgroundColor: "var(--color-burgundy)" }}>
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <LabLogo imageClassName="h-11" />
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-ember print:text-neutral-700">
              {t("Fire safety simulator", "محاكي السلامة من الحرائق")}
            </p>
          </div>
          <h1 className="mt-1 text-xl font-bold text-white print:text-black">
            {training
              ? t("Training report — no grade", "تقرير تدريب — بدون درجة")
              : t("Practical assessment report", "تقرير التقييم العملي")}
          </h1>
          <p className="mt-0.5 text-xs subtle print:text-neutral-600">
            {t("Reference", "المرجع")}: {attempt.refNumber}
          </p>
        </div>
        {training ? (
          <div
            className="brand-score rounded-2xl border border-sky/40 bg-sky/10 px-5 py-3 text-center print:border-neutral-300 print:bg-white"
            style={{ backgroundColor: "#e8f1fb" }}
          >
            <p className="text-3xl font-black leading-none text-white print:text-black">
              {t("Training", "تدريب")}
            </p>
            <p className="mt-1 text-xs font-bold text-sky print:text-black">
              {t("No final grade", "بدون درجة نهائية")}
            </p>
          </div>
        ) : (
          <div
            className={`brand-score rounded-2xl border px-5 py-3 text-center ${
              passed ? "border-mint/40 bg-mint/10" : "border-rose/40 bg-rose/10"
            } print:border-neutral-300 print:bg-white`}
            style={{ backgroundColor: passed ? "#e8f5ee" : "#fdecef" }}
          >
            <p className="text-3xl font-black leading-none tabular-nums text-white print:text-black">
              {score}
              <span className="text-base font-bold">%</span>
            </p>
            <p className={`mt-1 text-xs font-bold ${passed ? "text-mint" : "text-rose"} print:text-black`}>
              {withdrawn ? t("WITHDRAWN", "منسحب") : passed ? t("PASS", "ناجح") : t("FAIL", "راسب")}
            </p>
          </div>
        )}
      </header>

      {/* Trainee data */}
      <section className="grid gap-x-6 gap-y-3 border-b border-line-soft px-5 py-4 text-sm sm:grid-cols-2">
        {[
          [t("Trainee", "المتدرب"), attempt.traineeName ?? "—"],
          [t("National ID / Iqama", "رقم الهوية / الإقامة"), attempt.nationalId ?? attempt.employeeId ?? "—"],
          [t("Company", "الشركة"), attempt.companyName ?? "—"],
          [t("Course", "الدورة"), attempt.courseName ?? "—"],
          [t("Trainer", "المدرب"), attempt.trainer.id ? attempt.trainer.name : t("Administration", "الإدارة")],
          [t("Exam number", "رقم الاختبار"), attempt.examNo ?? "—"],
          [t("Course section", "قسم الدورة"), scenario.code === "DEFENSIVE_DRIVING" ? t("🚗 Defensive Driving", "🚗 القيادة الوقائية") : t("🔥 Fire Safety", "🔥 سلامة الحرائق")],
          [t("Scenario", "السيناريو"), t(scenario.title, scenario.titleAr)],
          [t("Scenario reference", "مرجع السيناريو"), scenario.refNumber],
          [t("Started", "البدء"), fmtDate(attempt.startedAt, lang)],
          [t("Completed", "الإكمال"), fmtDate(attempt.submittedAt, lang)],
          [t("Duration", "المدة"), fmtDuration(attempt.durationSec, lang)],
          [t("Mode", "الوضع"), training || attempt.mode === "TRAINING" ? t("Training", "تدريب") : t("Assessment", "تقييم")],
          ...(training
            ? [[t("Grade", "التقدير"), t("Training — no grade", "تدريب — بدون درجة")]]
            : [
                [t("Pass threshold (final combined score)", "حد النجاح (الدرجة النهائية المجموعة)"), "70%"],
                [t("Grade", "التقدير"), withdrawn ? t("Withdrawn — left before completing the mission", "منسحب — غادر قبل إكمال المهمة") : t(gradeLabel.en, gradeLabel.ar)],
              ]),
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-dashed border-line-soft/60 pb-1.5 last:border-0 print:border-neutral-200"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 print:text-neutral-500">
              {label}
            </span>
            <span className="text-end text-[13px] font-medium text-slate-100 print:text-black">{value}</span>
          </div>
        ))}
      </section>

      {!training && data.combined && (
        <section className="border-b border-line-soft px-5 py-4">
          <h2 className="mb-2 text-sm font-bold text-white print:text-black">{t("Final score breakdown", "تفصيل الدرجة النهائية")}</h2>
          <p className="text-sm font-bold text-slate-100 print:text-black">
            {t("Simulator", "المحاكي")}: {data.combined.simulatorScore}/100 ({data.combined.simulatorWeightPercent}%) • {t("Questions", "الأسئلة")}: {data.combined.questionsScorePercent}/100 ({100 - data.combined.simulatorWeightPercent}%) • {t("Combined final", "النهائية المجموعة")}: {score}/100 — {withdrawn ? t("WITHDRAWN (below 70)", "منسحب (أقل من 70)") : passed ? t("PASS (70+)", "ناجح (70 فأعلى)") : t("FAIL (below 70)", "راسب (أقل من 70)")}
          </p>
        </section>
      )}

      {/* Critical fail */}
      {(result.criticalFail || attempt.criticalFail) && (
        <section className="border-b border-rose/30 bg-rose/10 px-5 py-3 print:border-neutral-300 print:bg-white">
          <p className="text-sm font-bold text-rose print:text-black">
            ⚠ {t("Critical safety error recorded", "تم تسجيل خطأ سلامة حرج")}
          </p>
          <p className="mt-1 text-xs text-rose/90 print:text-neutral-700">
            {training
              ? t(
                  "Recorded as feedback for this training run — in a graded test this error is deducted in the breakdown.",
                  "سُجّل كملاحظة في جولة التدريب هذه — وفي الاختبار بدرجة يُخصم هذا الخطأ في التفصيل.",
                )
              : t(
                  "Critical error recorded and deducted in the breakdown — pass/fail is the final combined score (70+ passes).",
                  "سُجّل الخطأ الحرج وخُصم في التفصيل — والنجاح/الرسوب بالدرجة النهائية المجموعة (70 فأعلى ناجح).",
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
                  {decision.answers.map((answer) => t(answer.text, answer.textAr)).join(" · ") || "—"}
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
  );
}
