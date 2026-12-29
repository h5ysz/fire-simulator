"use client";

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, FileDown, Printer } from "lucide-react";
import { Button, Input, Label, SectionTitle, Select } from "@/components/ui";
import { LabLogo } from "@/components/brand/lab-logo";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { clusterGroupRows, todayInRiyadh, type GroupCluster, type GroupPeriodKind } from "@/lib/simulations/group-report";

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
  startedAt?: string | null;
  trainer: { id: string | null; name: string };
  courseSession?: { id: string; course: string; period: string; sessionDate: string; trainerName?: string } | null;
  scenario: { code?: string; title: string; titleAr: string };
  result: { grade: string } | null;
}

interface SessionOption {
  id: string; trainerName: string; course: string; period: string; sessionDate: string; status: string; traineeCount: number;
}

function GroupReport() {
  const { t, isAr } = useI18n();
  const params = useSearchParams();
  const today = todayInRiyadh();
  const [fromDate, setFromDate] = useState(`${today.slice(0, 8)}01`);
  const [toDate, setToDate] = useState(today);
  const [course, setCourse] = useState(params.get("course") === "DRIVING" || params.get("course") === "FIRE" ? params.get("course")! : "ALL");
  const [period, setPeriod] = useState("ALL");
  const [sessionId, setSessionId] = useState("ALL");
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!fromDate || !toDate || fromDate > toDate) {
      // Cleared/reversed range must never fall back to an all-time report.
      setRows([]);
      setSelectedIds(new Set());
      setLoading(false);
      setError(t("Choose a valid date range: from date must be on or before to date.", "اختر نطاق تاريخ صحيحًا: تاريخ البداية قبل تاريخ النهاية أو مساويًا له."));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ groupFrom: fromDate, groupTo: toDate });
      if (course !== "ALL") query.set("course", course);
      if (sessionId !== "ALL") query.set("sessionId", sessionId);
      // Period is a client-side cluster filter (visibleClusters):
      // changing it must NOT reload or reset the print selection.
      const loaded = await api.get<Row[]>(`/api/simulations/results?${query.toString()}`);
      setRows(loaded);
      // Keep existing selection for rows still present; select new
      // rows by default only on first load.
      setSelectedIds((current) => current.size === 0
        ? new Set(loaded.map((row) => row.id))
        : new Set(loaded.filter((row) => current.has(row.id)).map((row) => row.id)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load the group report.", "تعذر تحميل التقرير الجماعي."));
    } finally {
      setLoading(false);
    }
  }, [course, fromDate, sessionId, t, toDate]);

  useEffect(() => { void load(); }, [load]);

  // Exact sittings inside the chosen range (admin: all; trainer: own).
  useEffect(() => {
    if (!fromDate || !toDate || fromDate > toDate) { setSessions([]); return; }
    const query = new URLSearchParams({ from: fromDate, to: toDate });
    if (course !== "ALL") query.set("course", course);
    api.get<SessionOption[]>(`/api/simulations/course-sessions?${query.toString()}`)
      .then(setSessions)
      .catch(() => setSessions([]));
  }, [course, fromDate, toDate]);
  useEffect(() => { setSessionId("ALL"); }, [course, fromDate, toDate]);

  // Periods follow the actual course windows: morning 08:00-14:00,
  // evening 14:00-20:00 (Riyadh completion time); outside both is kept
  // and labelled, never dropped.
  const clusters = useMemo(() => clusterGroupRows(rows), [rows]);
  const presentKinds = useMemo(() => [...new Set(clusters.map((cluster) => cluster.kind))], [clusters]);
  const selectedKind = period !== "ALL" && presentKinds.includes(period as GroupPeriodKind) ? (period as GroupPeriodKind) : null;
  const visibleClusters: GroupCluster<Row>[] = selectedKind ? clusters.filter((cluster) => cluster.kind === selectedKind) : clusters;
  const visibleRows = useMemo(() => visibleClusters.flatMap((cluster) => cluster.rows), [visibleClusters]);
  const selectedRows = useMemo(() => visibleRows.filter((row) => selectedIds.has(row.id)), [visibleRows, selectedIds]);
  // Printed numbering counts selected rows only (1..N with no gaps
  // where a name was unchecked for this report).
  const printNumber = useMemo(() => new Map(selectedRows.map((row, index) => [row.id, index + 1])), [selectedRows]);
  const toggleRow = (id: string) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Summary must sum: total = passed + failed + withdrawn + training.
  const summary = useMemo(() => ({
    total: selectedRows.length,
    passed: selectedRows.filter((row) => row.passed && !row.withdrawn && row.result?.grade !== "TRAINING").length,
    failed: selectedRows.filter((row) => !row.passed && !row.withdrawn && row.result?.grade !== "TRAINING").length,
    withdrawn: selectedRows.filter((row) => row.withdrawn && row.result?.grade !== "TRAINING").length,
    training: selectedRows.filter((row) => row.result?.grade === "TRAINING").length,
  }), [selectedRows]);

  const courseLabel = course === "DRIVING"
    ? t("🚗 Defensive Driving", "🚗 القيادة الوقائية")
    : course === "FIRE"
      ? t("🔥 Fire Safety", "🔥 سلامة الحرائق")
      : t("All courses", "كل الدورات");
  const kindLabel = (kind: GroupPeriodKind) => kind === "MORNING"
    ? t("Morning period 08:00–14:00", "الفترة الصباحية 08:00–14:00")
    : kind === "EVENING"
      ? t("Evening period 14:00–20:00", "الفترة المسائية 14:00–20:00")
      : t("Outside both periods", "خارج الفترتين");
  const timeLabel = (value: Date | null) => value
    ? new Intl.DateTimeFormat(isAr ? "ar-SA" : "en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Riyadh" }).format(value)
    : "—";
  const dateTimeLabel = (value: string | null) => value
    ? new Intl.DateTimeFormat(isAr ? "ar-SA" : "en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Riyadh" }).format(new Date(value))
    : "—";
  const rangeLabel = (cluster: GroupCluster<Row>) => cluster.start && cluster.end && cluster.start.getTime() !== cluster.end.getTime()
    ? `${timeLabel(cluster.start)}–${timeLabel(cluster.end)}`
    : timeLabel(cluster.start ?? cluster.end);
  const clusterLabel = (cluster: GroupCluster<Row>) => cluster.session
    ? `${cluster.session.course === "DRIVING" ? t("🚗 Defensive Driving", "🚗 القيادة الوقائية") : t("🔥 Fire Safety", "🔥 سلامة الحرائق")} · ${cluster.session.period === "MORNING" ? t("Morning session", "جلسة صباحية") : t("Evening session", "جلسة مسائية")} · ${cluster.session.sessionDate}${cluster.session.trainerName ? ` · ${cluster.session.trainerName}` : ""} · ${t("actual", "فعليًا")} ${rangeLabel(cluster)}`
    : `${cluster.date ?? ""} · ${kindLabel(cluster.kind)} · ${t("actual", "فعليًا")} ${rangeLabel(cluster)}`;
  const periodLabel = selectedKind
    ? `${kindLabel(selectedKind)} · ${visibleClusters.length} ${t("sessions/days", "جلسة/يوم")}`
    : clusters.length > 0
      ? `${t("All periods", "كل الفترات")} · ${clusters.length} ${t("sessions/days", "جلسة/يوم")}`
      : t("All periods", "كل الفترات");
  const fullDate = (value: string) => new Intl.DateTimeFormat(isAr ? "ar-SA" : "en-GB", { dateStyle: "full", timeZone: "Asia/Riyadh" })
    .format(new Date(`${value}T12:00:00+03:00`));
  const dateLabel = fromDate && toDate
    ? fromDate === toDate ? fullDate(fromDate) : `${t("From", "من")} ${fullDate(fromDate)} ${t("to", "إلى")} ${fullDate(toDate)}`
    : t("No date range chosen", "لم يُختر نطاق تاريخ");

  // Print / Save-as-PDF share the browser print flow (A4 landscape via CSS);
  // the document title becomes the suggested PDF filename.
  const printReport = () => {
    const coursePart = course === "DRIVING" ? "القيادة-الوقائية" : course === "FIRE" ? "سلامة-الحرائق" : "كل-الدورات";
    const periodPart = selectedKind === "MORNING" ? "صباحية" : selectedKind === "EVENING" ? "مسائية" : selectedKind === "OUTSIDE" ? "خارج-الفترتين" : "كل-الفترات";
    const previousTitle = document.title;
    document.title = `تقرير-جماعي-${fromDate}-إلى-${toDate}-${coursePart}-${periodPart}`;
    const restore = () => { document.title = previousTitle; window.removeEventListener("afterprint", restore); };
    window.addEventListener("afterprint", restore);
    window.print();
    window.setTimeout(restore, 1000);
  };

  return (
    <div>
      <div className="no-print">
        <SectionTitle
          title={t("Group report", "تقرير جماعي")}
          subtitle={t("Choose a date range and course, then print one report for all trainees.", "اختر نطاق التاريخ والدورة، ثم اطبع تقريرًا واحدًا لجميع المتدربين.")}
          action={
            <div className="flex flex-wrap gap-2">
              <Link href="/results" className="inline-flex items-center gap-2 rounded-xl border border-line px-3.5 py-2.5 text-sm font-semibold text-slate-300 hover:text-white">
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                {t("Back to results", "رجوع للنتائج")}
              </Link>
              <Button onClick={printReport} disabled={loading || selectedRows.length === 0}>
                <Printer className="h-4 w-4" />
                {t("Print", "طباعة")}
              </Button>
              <Button onClick={printReport} disabled={loading || selectedRows.length === 0} title={t("Choose “Save as PDF” in the print dialog", "اختر «حفظ كـ PDF» في نافذة الطباعة")}>
                <FileDown className="h-4 w-4" />
                {t("Save PDF", "حفظ PDF")}
              </Button>
            </div>
          }
        />
        <div className="panel mb-4 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-400">{t("Quick range", "نطاق سريع")}:</span>
            <button type="button" onClick={() => { setFromDate(today); setToDate(today); }} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-ember hover:text-white">{t("Today", "اليوم")}</button>
            <button type="button" onClick={() => { setFromDate(`${today.slice(0, 8)}01`); setToDate(today); }} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-ember hover:text-white">{t("This month", "هذا الشهر")}</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[170px_170px_210px_230px_minmax(240px,1fr)] lg:items-end">
          <div>
            <Label>{t("From date", "من تاريخ")}</Label>
            <Input type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} />
          </div>
          <div>
            <Label>{t("To date", "إلى تاريخ")}</Label>
            <Input type="date" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} />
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
              {(["MORNING", "EVENING", "OUTSIDE"] as GroupPeriodKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {kindLabel(kind)}{presentKinds.includes(kind) ? ` (${clusters.filter((cluster) => cluster.kind === kind).reduce((sum, cluster) => sum + cluster.rows.length, 0)})` : ""}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("Course session", "جلسة الدورة")}</Label>
            <Select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
              <option value="ALL">{t("All sessions", "كل الجلسات")}</option>
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.sessionDate} · {session.course === "DRIVING" ? t("🚗 Driving", "🚗 قيادة") : t("🔥 Fire", "🔥 حريق")} · {session.period === "MORNING" ? t("Morning", "صباحية") : t("Evening", "مسائية")} · {session.trainerName} ({session.traineeCount}){session.status === "OPEN" ? ` · ${t("open", "مفتوحة")}` : ""}
                </option>
              ))}
            </Select>
          </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-10 gap-y-1 rounded-xl border border-line-soft bg-black/15 px-4 py-3 text-[13px] leading-6 text-slate-300">
            <p><strong className="text-slate-100">{t("Morning", "الصباحية")}:</strong> 08:00–14:00</p>
            <p><strong className="text-slate-100">{t("Evening", "المسائية")}:</strong> 14:00–20:00</p>
          </div>
        </div>
        {error && <div className="mb-4 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3 text-sm text-rose">{error}</div>}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => setSelectedIds(new Set(rows.map((row) => row.id)))} disabled={rows.length === 0}>
            {t("Select all", "تحديد الكل")}
          </Button>
          <Button type="button" onClick={() => setSelectedIds(new Set())} disabled={selectedIds.size === 0}>
            {t("Select none", "إلغاء تحديد الكل")}
          </Button>
          <p className="text-xs text-slate-400">
            {t(`${selectedRows.length} of ${visibleRows.length} selected for printing. Unchecking removes a name from this report only — the result itself is not deleted.`, `المحدد للطباعة ${selectedRows.length} من ${visibleRows.length}. إلغاء التحديد يحذف الاسم من هذا التقرير فقط ولا يحذف النتيجة.`)}
          </p>
        </div>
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

        <section className="grid grid-cols-2 gap-3 border-b border-line-soft px-5 py-4 text-center text-sm sm:grid-cols-5">
          {[
            [t("Total", "الإجمالي"), summary.total],
            [t("Passed", "ناجح"), summary.passed],
            [t("Failed", "راسب"), summary.failed],
            [t("Withdrawn", "منسحب"), summary.withdrawn],
            [t("Training", "تدريب"), summary.training],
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
          ) : visibleRows.length === 0 ? (
            <p className="p-8 text-center text-sm subtle">
              {t("No trainee results in this date range for this course and period.", "لا توجد نتائج متدربين في نطاق التاريخ هذا لهذه الدورة والفترة.")}
            </p>
          ) : (
            <table className="group-report-table w-full min-w-[980px] border-collapse text-[12px]">
              <thead>
                <tr className="border-b-2 border-line text-start text-[11px] uppercase tracking-wide text-slate-500 print:border-neutral-300 print:text-neutral-600">
                  <th className="no-print px-2 py-2 text-center">{t("Print", "طباعة")}</th>
                  <th className="px-2 py-2 text-start">#</th>
                  <th className="px-2 py-2 text-start">{t("Trainee", "المتدرب")}</th>
                  <th className="px-2 py-2 text-start">{t("National ID / Iqama", "رقم الهوية / الإقامة")}</th>
                  <th className="px-2 py-2 text-start">{t("Company / City", "الشركة / المدينة")}</th>
                  <th className="px-2 py-2 text-start">{t("Course / Room", "الدورة / الغرفة")}</th>
                  <th className="px-2 py-2 text-start">{t("Trainer", "المدرب")}</th>
                  <th className="px-2 py-2 text-center">{t("Combined score", "الدرجة المجموعة")}</th>
                  <th className="px-2 py-2 text-center">{t("Outcome", "النتيجة")}</th>
                  <th className="px-2 py-2 text-center">{t("Date & time", "التاريخ والوقت")}</th>
                </tr>
              </thead>
              <tbody>
                {visibleClusters.map((cluster) => {
                  const clusterSelected = cluster.rows.filter((row) => selectedIds.has(row.id)).length;
                  return (
                    <Fragment key={cluster.index}>
                      <tr className={`border-b-2 border-t-2 border-line bg-burgundy/15 print:border-neutral-400 print:bg-neutral-100 ${cluster.rows.some((row) => selectedIds.has(row.id)) ? "" : "no-print"}`}>
                        <td colSpan={10} className="px-2 py-2 text-[12px] font-black text-slate-100 print:text-black">
                          {clusterLabel(cluster)} · {clusterSelected} {t("trainees", "متدرب")}
                        </td>
                      </tr>
                      {cluster.rows.map((row) => {
                        const training = row.result?.grade === "TRAINING";
                        const outcome = training
                          ? t("Training", "تدريب")
                          : row.withdrawn
                            ? t("WITHDRAWN", "منسحب")
                            : row.passed
                              ? t("PASS", "ناجح")
                              : t("FAIL", "راسب");
                        return (
                          <tr key={row.id} className={`border-b border-line-soft/70 print:border-neutral-200 ${selectedIds.has(row.id) ? "" : "no-print opacity-45"}`}>
                            <td className="no-print px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(row.id)}
                                onChange={() => toggleRow(row.id)}
                                aria-label={t(`Include ${row.traineeName ?? ""} in print`, `تضمين ${row.traineeName ?? ""} في الطباعة`)}
                                className="h-4 w-4 accent-[#7a1f2b]"
                              />
                            </td>
                            <td className="px-2 py-2 tabular-nums text-slate-500 print:text-neutral-600">{printNumber.get(row.id) ?? "—"}</td>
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
                            <td className="px-2 py-2 text-center tabular-nums text-slate-300 print:text-black" dir="ltr">{dateTimeLabel(row.submittedAt)}</td>
                          </tr>
                        );
                      })}
                    </Fragment>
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
