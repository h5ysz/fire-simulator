"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Printer } from "lucide-react";
import { Button, Input, Label, SectionTitle, Select } from "@/components/ui";
import { LabLogo } from "@/components/brand/lab-logo";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { todayInRiyadh } from "@/lib/simulations/group-report";

interface Row {
  id: string;
  traineeName: string | null;
  employeeId: string | null;
  nationalId: string | null;
  companyName: string | null;
  city: string | null;
  courseName: string | null;
  scorePercent: number | null;
  passed: boolean | null;
  withdrawn?: boolean;
  submittedAt: string | null;
  trainer: { id: string | null; name: string };
  scenario: { code?: string; title: string; titleAr: string };
  result: { grade: string } | null;
}

function GroupReport() {
  const { t, isAr } = useI18n();
  const params = useSearchParams();
  const [date, setDate] = useState(todayInRiyadh());
  const [course, setCourse] = useState(params.get("course") === "DRIVING" || params.get("course") === "FIRE" ? params.get("course")! : "ALL");
  const [period, setPeriod] = useState("ALL");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ groupDate: date });
      if (course !== "ALL") query.set("course", course);
      if (period !== "ALL") query.set("groupPeriod", period);
      setRows(await api.get<Row[]>(`/api/simulations/results?${query.toString()}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load the group report.", "تعذر تحميل التقرير الجماعي."));
    } finally {
      setLoading(false);
    }
  }, [course, date, period, t]);

  useEffect(() => { void load(); }, [load]);

  const summary = useMemo(() => ({
    total: rows.length,
    passed: rows.filter((row) => row.passed && !row.withdrawn).length,
    failed: rows.filter((row) => !row.passed && !row.withdrawn && row.result?.grade !== "TRAINING").length,
    withdrawn: rows.filter((row) => row.withdrawn).length,
  }), [rows]);

  const courseLabel = course === "DRIVING"
    ? t("🚗 Defensive Driving", "🚗 القيادة الوقائية")
    : course === "FIRE"
      ? t("🔥 Fire Safety", "🔥 سلامة الحرائق")
      : t("All courses", "كل الدورات");
  const periodLabel = period === "MORNING"
    ? t("Morning period (before 12:00)", "الفترة الصباحية (قبل 12 ظهرًا)")
    : period === "EVENING"
      ? t("Evening period (12:00 onwards)", "الفترة المسائية (12 ظهرًا فأكثر)")
      : t("All periods", "كل الفترات");
  const dateLabel = new Intl.DateTimeFormat(isAr ? "ar-SA" : "en-GB", { dateStyle: "full", timeZone: "Asia/Riyadh" })
    .format(new Date(`${date}T12:00:00+03:00`));

  return (
    <div>
      <div className="no-print">
        <SectionTitle
          title={t("Group report", "تقرير جماعي")}
          subtitle={t("Choose the day and course, then print one report for all trainees.", "اختر اليوم والدورة، ثم اطبع تقريرًا واحدًا لجميع المتدربين.")}
          action={
            <div className="flex flex-wrap gap-2">
              <Link href="/results" className="inline-flex items-center gap-2 rounded-xl border border-line px-3.5 py-2.5 text-sm font-semibold text-slate-300 hover:text-white">
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                {t("Back to results", "رجوع للنتائج")}
              </Link>
              <Button onClick={() => window.print()} disabled={loading || rows.length === 0}>
                <Printer className="h-4 w-4" />
                {t("Print report", "طباعة التقرير")}
              </Button>
            </div>
          }
        />
        <div className="panel mb-4 grid gap-3 p-4 sm:grid-cols-[200px_240px_240px_auto] sm:items-end">
          <div>
            <Label>{t("Day", "اليوم")}</Label>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div>
            <Label>{t("Course", "الدورة")}</Label>
            <Select value={course} onChange={(event) => setCourse(event.target.value)}>
              <option value="ALL">{t("All courses", "كل الدورات")}</option>
              <option value="FIRE">{t("🔥 Fire Safety", "🔥 سلامة الحرائق")}</option>
              <option value="DRIVING">{t("🚗 Defensive Driving", "🚗 القيادة الوقائية")}</option>
            </Select>
          </div>
          <div>
            <Label>{t("Period", "الفترة")}</Label>
            <Select value={period} onChange={(event) => setPeriod(event.target.value)}>
              <option value="ALL">{t("All periods", "الكل")}</option>
              <option value="MORNING">{t("Morning — before 12:00", "صباحية — قبل 12 ظهرًا")}</option>
              <option value="EVENING">{t("Evening — 12:00 onwards", "مسائية — 12 ظهرًا فأكثر")}</option>
            </Select>
          </div>
          <p className="text-xs text-slate-400">
            {t("Admin sees all trainees; each trainer sees only their own.", "المدير يرى جميع المتدربين؛ وكل مدرب يرى متدربيه فقط.")}
          </p>
        </div>
        {error && <div className="mb-4 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3 text-sm text-rose">{error}</div>}
      </div>

      <article className="panel brand-paper print-plain group-report overflow-hidden p-0">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft bg-burgundy px-5 py-4 text-white print:bg-white" style={{ backgroundColor: "var(--color-burgundy)" }}>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <LabLogo imageClassName="h-11" />
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-ember print:text-neutral-700">
                {t("GCC LAB training centre", "مركز تدريب GCC LAB")}
              </p>
            </div>
            <h1 className="mt-1 text-xl font-bold text-white print:text-black">
              {t("Group trainee report", "تقرير جماعي للمتدربين")}
            </h1>
            <p className="mt-0.5 text-xs subtle print:text-neutral-600">
              {courseLabel} · {dateLabel} · {periodLabel}
            </p>
          </div>
          <div className="brand-score rounded-2xl border border-mint/40 bg-mint/10 px-5 py-3 text-center print:border-neutral-300 print:bg-white" style={{ backgroundColor: "#e8f5ee" }}>
            <p className="text-3xl font-black leading-none tabular-nums text-white print:text-black">{summary.total}</p>
            <p className="mt-1 text-xs font-bold text-mint print:text-black">{t("Trainees", "متدرب")}</p>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 border-b border-line-soft px-5 py-4 text-center text-sm sm:grid-cols-4">
          {[
            [t("Total", "الإجمالي"), summary.total],
            [t("Passed", "ناجح"), summary.passed],
            [t("Failed", "راسب"), summary.failed],
            [t("Withdrawn", "منسحب"), summary.withdrawn],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-line-soft bg-black/15 px-3 py-2 print:border-neutral-200 print:bg-white">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 print:text-neutral-500">{label}</p>
              <p className="text-lg font-black tabular-nums text-slate-100 print:text-black">{value}</p>
            </div>
          ))}
        </section>

        <section className="overflow-x-auto px-3 py-3 sm:px-5">
          {loading ? (
            <p className="p-8 text-center text-sm subtle">{t("Loading…", "جارٍ التحميل…")}</p>
          ) : rows.length === 0 ? (
            <p className="p-8 text-center text-sm subtle">
              {t("No trainee results on this day for this course and period.", "لا توجد نتائج متدربين في هذا اليوم لهذه الدورة والفترة.")}
            </p>
          ) : (
            <table className="group-report-table w-full min-w-[980px] border-collapse text-[12px]">
              <thead>
                <tr className="border-b-2 border-line text-start text-[11px] uppercase tracking-wide text-slate-500 print:border-neutral-300 print:text-neutral-600">
                  <th className="px-2 py-2 text-start">#</th>
                  <th className="px-2 py-2 text-start">{t("Trainee", "المتدرب")}</th>
                  <th className="px-2 py-2 text-start">{t("National ID / Iqama", "رقم الهوية / الإقامة")}</th>
                  <th className="px-2 py-2 text-start">{t("Company / City", "الشركة / المدينة")}</th>
                  <th className="px-2 py-2 text-start">{t("Course / Room", "الدورة / الغرفة")}</th>
                  <th className="px-2 py-2 text-start">{t("Trainer", "المدرب")}</th>
                  <th className="px-2 py-2 text-center">{t("Combined score", "الدرجة المجموعة")}</th>
                  <th className="px-2 py-2 text-center">{t("Outcome", "النتيجة")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const training = row.result?.grade === "TRAINING";
                  const outcome = training
                    ? t("Training", "تدريب")
                    : row.withdrawn
                      ? t("WITHDRAWN", "منسحب")
                      : row.passed
                        ? t("PASS", "ناجح")
                        : t("FAIL", "راسب");
                  return (
                    <tr key={row.id} className="border-b border-line-soft/70 print:border-neutral-200">
                      <td className="px-2 py-2 tabular-nums text-slate-500 print:text-neutral-600">{index + 1}</td>
                      <td className="px-2 py-2 font-semibold text-slate-100 print:text-black">{row.traineeName ?? "—"}</td>
                      <td className="px-2 py-2 tabular-nums text-slate-300 print:text-black" dir="ltr">{row.nationalId ?? row.employeeId ?? "—"}</td>
                      <td className="px-2 py-2 text-slate-300 print:text-black">{[row.companyName, row.city].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-2 py-2 text-slate-300 print:text-black">
                        {row.scenario.code === "DEFENSIVE_DRIVING" ? t("🚗 Defensive Driving", "🚗 القيادة الوقائية") : t("🔥 Fire Safety", "🔥 سلامة الحرائق")}
                        <span className="block text-[11px] text-slate-500 print:text-neutral-600">{t(row.scenario.title, row.scenario.titleAr)}</span>
                      </td>
                      <td className="px-2 py-2 text-slate-300 print:text-black">{row.trainer.id ? row.trainer.name : t("Administration", "الإدارة")}</td>
                      <td className="px-2 py-2 text-center font-black tabular-nums text-slate-100 print:text-black">{training || row.scorePercent == null ? "—" : `${row.scorePercent}%`}</td>
                      <td className={`px-2 py-2 text-center font-black print:text-black ${training ? "text-sky" : row.withdrawn ? "text-amber" : row.passed ? "text-mint" : "text-rose"}`}>{outcome}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <footer className="flex flex-wrap items-end justify-between gap-6 border-t border-line-soft px-5 py-5 text-[11px] text-slate-500 print:text-neutral-600">
          <p className="font-semibold text-slate-400 print:text-neutral-700">
            {t("Generated by GCC LAB Fire Safety Simulator", "صادر من محاكي السلامة من الحرائق GCC LAB")}
            <span className="block font-normal">{t("Pass mark: final combined score 70 or above.", "حد النجاح: الدرجة النهائية المجموعة 70 فأعلى.")}</span>
          </p>
          <div className="text-center">
            <div className="mb-1 h-8 w-40 border-b border-slate-600 print:border-neutral-400" />
            {t("Trainer signature", "توقيع المدرب")}
          </div>
        </footer>
      </article>
    </div>
  );
}

export default function GroupReportPage() {
  return (
    <Suspense fallback={null}>
      <GroupReport />
    </Suspense>
  );
}
