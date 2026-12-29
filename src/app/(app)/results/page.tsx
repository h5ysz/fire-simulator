"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarPlus,
  Download,
  ExternalLink,
  Filter,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  SectionTitle,
  Select,
  Stat,
  Textarea,
} from "@/components/ui";
import { Modal, ProgressBar } from "@/components/bits";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { cn, normalizeDigits } from "@/lib/utils";

interface AttemptRow {
  id: string;
  refNumber: string;
  traineeName: string | null;
  employeeId: string | null;
  nationalId: string | null;
  companyName: string | null;
  isPublic: boolean;
  testLink: { refNumber: string } | null;
  trainer: { id: string | null; name: string; role: string | null };
  mode: string;
  status: string;
  scorePercent: number | null;
  passed: boolean | null;
  withdrawn?: boolean;
  criticalFail: boolean;
  timedOut: boolean;
  submittedAt: string | null;
  durationSec: number | null;
  scenario: { id: string; code?: string; refNumber: string; title: string; titleAr: string; category: string; passScore: number };
  result: { grade: string; scorePercent: number; passed: boolean } | null;
}

interface ScenarioOption {
  id: string;
  refNumber: string;
  title: string;
  titleAr: string;
  status: string;
}

interface TraineeOption {
  id: string;
  employeeId: string;
  fullName: string;
  fullNameAr: string | null;
  email: string | null;
  company: { name: string; nameAr: string | null } | null;
}

interface AssignmentRow {
  id: string;
  refNumber: string;
  status: string;
  dueAt: string | null;
  courseName: string | null;
  notes: string | null;
  createdAt: string;
  trainee: { id: string; fullName: string; employeeId: string; email: string | null } | null;
  scenario: { id: string; refNumber: string; title: string; titleAr: string; status: string };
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

function fmtDate(value: string | null, lang: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Riyadh",
  }).format(date);
}

export default function ResultsPage() {
  const { t, isAr } = useI18n();
  const lang = isAr ? "ar" : "en";

  const [tab, setTab] = useState<"results" | "assignments">("results");
  const [rows, setRows] = useState<AttemptRow[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioOption[]>([]);
  const [trainees, setTrainees] = useState<TraineeOption[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [query, setQuery] = useState("");
  const [scenarioFilter, setScenarioFilter] = useState("ALL");
  const [outcome, setOutcome] = useState("ALL");
  const [trainerFilter, setTrainerFilter] = useState("ALL");
  const [courseFilter, setCourseFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [serverSummary, setServerSummary] = useState<{
    total: number; passed: number; passRate: number | null; average: number | null; critical: number;
  } | null>(null);
  const [serverTrainers, setServerTrainers] = useState<Array<{ id: string; name: string }>>([]);
  const PAGE_SIZE = 50;

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [form, setForm] = useState({ scenarioId: "", traineeId: "", dueAt: "", notes: "" });

  // Server-side filter + pagination: the screen, the summary stats
  // and the company Excel export all describe the same full filtered
  // set — no silent 200-row truncation.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const me = await api.get<{ role: string }>("/api/auth/me").catch(() => null);
      setIsAdmin(me?.role === "ADMIN");
      const params = new URLSearchParams({
        format: "json", includeTotal: "1", page: String(page), pageSize: String(PAGE_SIZE),
      });
      if (scenarioFilter !== "ALL") params.set("scenarioId", scenarioFilter);
      if (outcome !== "ALL") params.set("outcome", outcome);
      if (query.trim()) params.set("q", query.trim());
      if (trainerFilter !== "ALL") params.set("trainerId", trainerFilter);
      if (courseFilter !== "ALL") params.set("course", courseFilter);
      const [results, scenarioList, traineeList, assignmentList] = await Promise.all([
        api.get<{
          rows: AttemptRow[]; total: number;
          trainers: Array<{ id: string; name: string }>;
          summary: { total: number; passed: number; passRate: number | null; average: number | null; critical: number };
        }>(`/api/simulations/results?${params.toString()}`),
        api.get<ScenarioOption[]>("/api/simulations/scenarios?pageSize=100&status=ALL"),
        api.get<TraineeOption[]>("/api/simulations/trainees"),
        api.get<AssignmentRow[]>("/api/simulations/assignments?pageSize=100"),
      ]);
      setRows(results.rows);
      setTotal(results.total);
      setServerSummary(results.summary);
      if (results.trainers?.length) setServerTrainers(results.trainers);
      setScenarios(scenarioList.filter((scenario) => scenario.status === "PUBLISHED"));
      setTrainees(traineeList);
      setAssignments(assignmentList);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load results.", "تعذر تحميل النتائج."));
    } finally {
      setLoading(false);
    }
  }, [t, page, scenarioFilter, outcome, query, trainerFilter, courseFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);

  // Any filter change returns to the first page.
  useEffect(() => { setPage(1); }, [scenarioFilter, outcome, query, trainerFilter, courseFilter]);

  const trainerOptions = useMemo(
    () => serverTrainers
      .map((trainer) => ({
        id: trainer.id,
        name: trainer.id === "ADMINISTRATION" ? t("Administration", "الإدارة") : trainer.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [serverTrainers, t],
  );

  // Rows arrive already filtered + paginated from the server.
  const filtered = rows;
  const summary = serverSummary ?? { total, passed: 0, passRate: null, average: null, critical: 0 };
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function exportUrl() {
    const params = new URLSearchParams({ format: "xlsx" });
    if (scenarioFilter !== "ALL") params.set("scenarioId", scenarioFilter);
    if (outcome !== "ALL") params.set("outcome", outcome);
    if (query.trim()) params.set("q", query.trim());
    if (trainerFilter !== "ALL") params.set("trainerId", trainerFilter);
    if (courseFilter !== "ALL") params.set("course", courseFilter);
    return `/api/simulations/results?${params.toString()}`;
  }

  async function deleteAttempt(row: AttemptRow) {
    if (
      !window.confirm(
        t(
          `Delete the test record ${row.refNumber}? This cannot be undone.`,
          `حذف سجل الاختبار ${row.refNumber}؟ لا يمكن التراجع عن الحذف.`,
        ),
      )
    ) {
      return;
    }
    setDeleting(row.id);
    setError(null);
    try {
      await api.delete(`/api/simulations/attempts/${row.id}`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not delete the record.", "تعذر حذف السجل."));
    } finally {
      setDeleting(null);
    }
  }

  async function deleteFiltered() {
    if (filtered.length === 0) return;
    if (
      !window.confirm(
        t(
          `Delete ${filtered.length} shown record(s)? This cannot be undone.`,
          `حذف ${filtered.length} سجلاً معروضاً؟ لا يمكن التراجع عن الحذف.`,
        ),
      )
    ) {
      return;
    }
    setBulkBusy(true);
    setError(null);
    try {
      await api.delete("/api/simulations/attempts", { ids: filtered.map((row) => row.id) });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not delete the records.", "تعذر حذف السجلات."));
    } finally {
      setBulkBusy(false);
    }
  }

  async function submitAssignment() {
    if (!form.scenarioId || !form.traineeId) {
      setAssignError(t("Choose a scenario and a trainee.", "اختر سيناريو ومتدرباً."));
      return;
    }
    setAssignBusy(true);
    setAssignError(null);
    try {
      await api.post("/api/simulations/assignments", {
        scenarioId: form.scenarioId,
        traineeId: form.traineeId,
        dueAt: form.dueAt || undefined,
        notes: form.notes || undefined,
      });
      setAssignOpen(false);
      setForm({ scenarioId: "", traineeId: "", dueAt: "", notes: "" });
      await load();
      setTab("assignments");
    } catch (cause) {
      setAssignError(cause instanceof Error ? cause.message : t("Could not save the assignment.", "تعذر حفظ التكليف."));
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <div>
      <SectionTitle
        title={t("Trainee results", "نتائج المتدربين")}
        subtitle={t(
          "Monitor completed practicals, compare performance and export records.",
          "راقب التدريبات المكتملة، قارن الأداء، وصدّر السجلات.",
        )}
        action={
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <Button variant="danger" onClick={deleteFiltered} loading={bulkBusy} disabled={filtered.length === 0}>
                <Trash2 className="h-4 w-4" />
                {t("Delete shown", "حذف المعروض")}
              </Button>
            )}
            <a
              href={exportUrl()}
              className="inline-flex items-center gap-2 rounded-xl border border-mint/40 px-3.5 py-2.5 text-sm font-semibold text-mint hover:border-mint/70 hover:text-white"
            >
              <Download className="h-4 w-4" />
              {t("Company Excel form", "نموذج الشركة Excel")}
            </a>
            <Link
              href={`/results/group${courseFilter !== "ALL" ? `?course=${courseFilter}` : ""}`}
              className="inline-flex items-center gap-2 rounded-xl border border-ember/40 px-3.5 py-2.5 text-sm font-semibold text-ember hover:border-ember/70 hover:text-white"
            >
              <Printer className="h-4 w-4" />
              {t("Group report", "تقرير جماعي")}
            </Link>
            <Button onClick={() => setAssignOpen(true)}>
              <CalendarPlus className="h-4 w-4" />
              {t("Assign practical", "تعيين تدريب")}
            </Button>
          </div>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("Attempts (all matching)", "المحاولات (كل المطابقة)")} value={summary.total} />
        <Stat
          label={t("Pass rate", "نسبة النجاح")}
          value={summary.passRate == null ? "—" : `${summary.passRate}%`}
          tone={summary.passRate != null ? (summary.passRate >= 80 ? "text-mint" : "text-amber") : undefined}
          hint={`${summary.passed} ${t("passed", "ناجح")}`}
        />
        <Stat label={t("Average score", "متوسط الدرجة")} value={summary.average == null ? "—" : `${summary.average}%`} />
        <Stat
          label={t("Critical errors", "أخطاء حرجة")}
          value={summary.critical}
          tone={summary.critical > 0 ? "text-rose" : undefined}
          hint={t("Deducted in the breakdown", "تُخصم في التفصيل")}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-line p-1">
          <button
            onClick={() => setTab("results")}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold",
              tab === "results" ? "bg-ember/15 text-ember" : "text-slate-400 hover:text-white",
            )}
          >
            {t("Results", "النتائج")}
          </button>
          <button
            onClick={() => setTab("assignments")}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold",
              tab === "assignments" ? "bg-ember/15 text-ember" : "text-slate-400 hover:text-white",
            )}
          >
            {t("Assignments", "التكليفات")} ({assignments.length})
          </button>
        </div>

        {tab === "results" && (
          <>
            <div className="relative min-w-52 flex-1 sm:max-w-xs">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Search trainee or reference…", "ابحث عن متدرب أو مرجع…")}
                className="h-10 ps-9"
              />
            </div>
            <Select
              value={courseFilter}
              onChange={(event) => setCourseFilter(event.target.value)}
              aria-label={t("Course", "الدورة")}
            >
              <option value="ALL">{t("All courses", "كل الدورات")}</option>
              <option value="FIRE">{t("🔥 Fire Safety", "🔥 سلامة الحرائق")}</option>
              <option value="DRIVING">{t("🚗 Defensive Driving", "🚗 القيادة الوقائية")}</option>
            </Select>
            <Select
              value={scenarioFilter}
              onChange={(event) => setScenarioFilter(event.target.value)}
              className="h-10 w-auto min-w-40"
            >
              <option value="ALL">{t("All scenarios", "كل السيناريوهات")}</option>
              {scenarios.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {t(scenario.title, scenario.titleAr)}
                </option>
              ))}
            </Select>
            <Select
              value={outcome}
              onChange={(event) => setOutcome(event.target.value)}
              className="h-10 w-auto"
            >
              <option value="ALL">{t("All outcomes", "كل النتائج")}</option>
              <option value="PASS">{t("Passed", "ناجح")}</option>
              <option value="FAIL">{t("Failed", "راسب")}</option>
              <option value="WITHDRAWN">{t("Withdrawn", "منسحب")}</option>
              <option value="CRITICAL">{t("Critical error", "خطأ حرج")}</option>
            </Select>
            {trainerOptions.length > 1 && (
              <Select
                value={trainerFilter}
                onChange={(event) => setTrainerFilter(event.target.value)}
                className="h-10 w-auto min-w-40"
                aria-label={t("Trainer", "المدرب")}
              >
                <option value="ALL">{t("All trainers", "كل المدربين")}</option>
                {trainerOptions.map((trainer) => (
                  <option key={trainer.id} value={trainer.id}>
                    {trainer.name}
                  </option>
                ))}
              </Select>
            )}
          </>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3 text-sm text-rose">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      )}

      {tab === "results" && (
        <div className="panel overflow-hidden p-0">
          {loading ? (
            <div className="p-10 text-center text-sm subtle">{t("Loading results…", "جارٍ تحميل النتائج…")}</div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Filter className="h-7 w-7" />}
                title={t("No attempts match the filters", "لا توجد محاولات تطابق الفلاتر")}
                hint={t("Adjust the search or filters above.", "عدّل البحث أو الفلاتر أعلاه.")}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 text-start font-semibold">{t("Trainee", "المتدرب")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Trainer", "المدرب")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Scenario", "السيناريو")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Score", "الدرجة")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Outcome", "النتيجة")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Submitted", "التسليم")}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.id} className="border-b border-line-soft/70 last:border-0 hover:bg-white/4">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-100">{row.traineeName ?? "—"}</p>
                        <p className="text-[11px] text-slate-500" dir="auto">
                          {row.nationalId ?? row.employeeId ?? "—"} · {row.companyName ?? "—"}
                        </p>
                        {row.testLink && (
                          <p className="text-[10px] text-slate-600">
                            {t("Test link", "رابط الاختبار")} {row.testLink.refNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] font-medium text-slate-200">
                          {row.trainer.id ? row.trainer.name : t("Administration", "الإدارة")}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] text-slate-200">{t(row.scenario.title, row.scenario.titleAr)}</p>
                        <p className="text-[11px] text-slate-500">{row.scenario.refNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        {row.result?.grade === "TRAINING" ? (
                          <span className="text-xs font-bold text-sky">{t("Training", "تدريب")}</span>
                        ) : (
                          <div className="flex w-28 items-center gap-2">
                            <span className="w-9 text-xs font-bold tabular-nums text-white">
                              {row.scorePercent ?? 0}%
                            </span>
                            <ProgressBar value={row.scorePercent ?? 0} tone={row.passed ? "bg-mint" : "bg-rose"} />
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {row.result?.grade === "TRAINING" ? (
                            <Badge tone="sky">{t("TRAINING — no grade", "تدريب — بدون درجة")}</Badge>
                          ) : (
                            <Badge tone={row.withdrawn ? "amber" : row.passed ? "mint" : "rose"}>{row.withdrawn ? t("WITHDRAWN", "منسحب") : row.passed ? t("PASS", "ناجح") : t("FAIL", "راسب")}</Badge>
                          )}
                          {row.result && row.result.grade !== "TRAINING" && (
                            <Badge tone="slate">
                              {t(
                                GRADE_LABEL[row.result.grade]?.en ?? row.result.grade,
                                GRADE_LABEL[row.result.grade]?.ar ?? row.result.grade,
                              )}
                            </Badge>
                          )}
                          {row.criticalFail && <Badge tone="rose">{t("Critical", "حرج")}</Badge>}
                          {row.timedOut && <Badge tone="amber">{t("Timeout", "انتهى الوقت")}</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">{fmtDate(row.submittedAt, lang)}</td>
                      <td className="px-4 py-3 text-end">
                        <div className="flex items-center justify-end gap-3">
                          <Link
                            href={`/simulations/results/${row.id}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-ember hover:underline"
                          >
                            {t("Report", "التقرير")}
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                          {isAdmin && (
                          <button
                            onClick={() => deleteAttempt(row)}
                            disabled={deleting === row.id}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose hover:underline disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            {deleting === row.id ? t("Deleting…", "جارٍ الحذف…") : t("Delete", "حذف")}
                          </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "results" && total > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-slate-400">
            {t(`Showing ${rows.length} of ${total} results — page ${page} of ${pageCount}`,
               `عرض ${rows.length} من ${total} نتيجة — صفحة ${page} من ${pageCount}`)}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              {t("Previous", "السابق")}
            </Button>
            <Button variant="secondary" disabled={page >= pageCount || loading} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
              {t("Next", "التالي")}
            </Button>
          </div>
        </div>
      )}

      {tab === "assignments" && (
        <div className="panel overflow-hidden p-0">
          {assignments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users className="h-7 w-7" />}
                title={t("No assignments yet", "لا توجد تكليفات بعد")}
                hint={t("Assign a published scenario to a trainee to get started.", "عيّن سيناريو منشوراً لمتدرب للبدء.")}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 text-start font-semibold">{t("Reference", "المرجع")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Trainee", "المتدرب")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Trainer", "المدرب")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Scenario", "السيناريو")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Due", "الاستحقاق")}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t("Status", "الحالة")}</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => (
                    <tr key={assignment.id} className="border-b border-line-soft/70 last:border-0">
                      <td className="px-4 py-3 text-xs font-semibold text-slate-300">{assignment.refNumber}</td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] font-semibold text-slate-100">
                          {assignment.trainee?.fullName ?? "—"}
                        </p>
                        <p className="text-[11px] text-slate-500">{assignment.trainee?.employeeId ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-slate-200">
                        {t(assignment.scenario.title, assignment.scenario.titleAr)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">{fmtDate(assignment.dueAt, lang)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={assignment.status === "COMPLETED" ? "mint" : assignment.status === "EXPIRED" ? "rose" : "amber"}>
                          {assignment.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={t("Assign a practical assessment", "تعيين تقييم عملي")}
      >
        <div className="space-y-3">
          <div>
            <Label>{t("Scenario", "السيناريو")}</Label>
            <Select
              value={form.scenarioId}
              onChange={(event) => setForm((current) => ({ ...current, scenarioId: event.target.value }))}
            >
              <option value="">{t("Choose a published scenario", "اختر سيناريو منشوراً")}</option>
              {scenarios.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {t(scenario.title, scenario.titleAr)} · {scenario.refNumber}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("Trainee", "المتدرب")}</Label>
            <Select
              value={form.traineeId}
              onChange={(event) => setForm((current) => ({ ...current, traineeId: event.target.value }))}
            >
              <option value="">{t("Choose a trainee", "اختر متدرباً")}</option>
              {trainees.map((trainee) => (
                <option key={trainee.id} value={trainee.id}>
                  {trainee.fullName} · {trainee.employeeId}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("Due date (optional)", "تاريخ الاستحقاق (اختياري)")}</Label>
            <Input
              type="date"
              value={form.dueAt}
              onChange={(event) => setForm((current) => ({ ...current, dueAt: event.target.value }))}
            />
          </div>
          <div>
            <Label>{t("Notes for the trainee (optional)", "ملاحظات للمتدرب (اختياري)")}</Label>
            <Textarea
              value={form.notes}
              onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
              placeholder={t("e.g. Complete before the site drill.", "مثال: أكمل قبل تمرين الموقع.")}
            />
          </div>

          {assignError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">
              <ShieldAlert className="h-3.5 w-3.5" />
              {assignError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setAssignOpen(false)}>
              {t("Cancel", "إلغاء")}
            </Button>
            <Button onClick={submitAssignment} loading={assignBusy}>
              {t("Create assignment", "إنشاء تكليف")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
