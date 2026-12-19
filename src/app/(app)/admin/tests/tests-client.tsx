"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Link2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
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
} from "@/components/ui";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";

interface ScenarioOption {
  id: string;
  refNumber: string;
  title: string;
  titleAr: string;
  scene: string | null;
  fireClass: string | null;
  durationMinutes: number;
  passScore: number;
}

interface TestLinkRow {
  id: string;
  refNumber: string;
  token: string;
  url: string;
  status: string;
  storedStatus: string;
  traineeName: string;
  nationalId: string;
  companyName: string | null;
  city: string | null;
  email: string | null;
  courseName: string | null;
  mode: string;
  expiresAt: string | null;
  createdAt: string;
  scenario: {
    id: string;
    refNumber: string;
    title: string;
    titleAr: string;
    fireClass: string | null;
  };
  attempt: {
    id: string;
    refNumber: string;
    status: string;
    scorePercent: number | null;
    passed: boolean | null;
    withdrawn?: boolean;
    criticalFail: boolean;
    timedOut: boolean;
    submittedAt: string | null;
  } | null;
}

const STATUS_LABEL: Record<string, { en: string; ar: string; tone: "mint" | "amber" | "rose" | "slate" | "sky" }> = {
  READY: { en: "Ready", ar: "جاهز", tone: "sky" },
  STARTED: { en: "In progress", ar: "قيد التنفيذ", tone: "amber" },
  COMPLETED: { en: "Completed", ar: "مكتمل", tone: "mint" },
  REVOKED: { en: "Revoked", ar: "ملغي", tone: "rose" },
  EXPIRED: { en: "Expired", ar: "منتهي", tone: "rose" },
};

const EMPTY_FORM = {
  scenarioId: "",
  traineeName: "",
  nationalId: "",
  companyName: "",
  city: "",
  email: "",
  courseName: "Fire safety practical",
  expiresAt: "",
};

export function TestsClient({ scenarios }: { scenarios: ScenarioOption[] }) {
  const { t, isAr } = useI18n();
  const lang = isAr ? "ar" : "en";

  const [rows, setRows] = useState<TestLinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [form, setForm] = useState({ ...EMPTY_FORM, scenarioId: scenarios[0]?.id ?? "" });
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ url: string; refNumber: string } | null>(null);

  const [integrationKey, setIntegrationKey] = useState("");
  const [origin, setOrigin] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<TestLinkRow[]>("/api/admin/tests?take=200");
      setRows(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load test links.", "تعذر تحميل روابط الاختبار."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    void load();
    api
      .get<{ key: string }>("/api/admin/integration-key")
      .then((data) => setIntegrationKey(data.key))
      .catch(() => undefined);
  }, [load]);

  async function copy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    setCopied(id);
    window.setTimeout(() => setCopied(null), 1800);
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setCreated(null);
    if (!form.scenarioId || !form.traineeName.trim() || !form.nationalId.trim()) {
      setFormError(
        t("Choose a scenario and enter the trainee name and ID.", "اختر السيناريو وأدخل اسم المتدرب ورقم الهوية."),
      );
      return;
    }
    setCreating(true);
    try {
      const data = await api.post<{ url: string; refNumber: string }>("/api/admin/tests", {
        scenarioId: form.scenarioId,
        traineeName: form.traineeName,
        nationalId: form.nationalId,
        companyName: form.companyName || undefined,
        city: form.city || undefined,
        email: form.email || undefined,
        courseName: form.courseName || undefined,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
      });
      setCreated({ url: data.url, refNumber: data.refNumber });
      setForm((current) => ({
        ...EMPTY_FORM,
        scenarioId: current.scenarioId,
        companyName: current.companyName,
        city: current.city,
        courseName: current.courseName,
      }));
      await load();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : t("Could not create the link.", "تعذر إنشاء الرابط."));
    } finally {
      setCreating(false);
    }
  }

  async function revoke(row: TestLinkRow) {
    if (!window.confirm(t("Revoke this test link?", "هل تريد إلغاء رابط الاختبار؟"))) return;
    try {
      await api.patch(`/api/admin/tests/${row.id}`, { action: "revoke" });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not revoke the link.", "تعذر إلغاء الرابط."));
    }
  }

  async function remove(row: TestLinkRow) {
    if (!window.confirm(t("Delete this unused link?", "هل تريد حذف هذا الرابط غير المستخدم؟"))) return;
    try {
      await api.delete(`/api/admin/tests/${row.id}`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not delete the link.", "تعذر حذف الرابط."));
    }
  }

  async function rotateKey() {
    if (!window.confirm(t("Rotate the key? Existing integrations must be updated.", "هل تريد تدوير المفتاح؟ يجب تحديث الأنظمة المرتبطة."))) {
      return;
    }
    setKeyBusy(true);
    try {
      const data = await api.post<{ key: string }>("/api/admin/integration-key");
      setIntegrationKey(data.key);
    } finally {
      setKeyBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== "ALL" && row.status !== statusFilter) return false;
      if (!needle) return true;
      return (
        row.traineeName.toLowerCase().includes(needle) ||
        row.nationalId.includes(needle) ||
        row.refNumber.toLowerCase().includes(needle) ||
        (row.companyName ?? "").toLowerCase().includes(needle) ||
        row.scenario.title.toLowerCase().includes(needle) ||
        row.scenario.titleAr.includes(query.trim())
      );
    });
  }, [rows, query, statusFilter]);

  const summary = useMemo(() => {
    const completed = rows.filter((row) => row.attempt?.status === "SUBMITTED");
    const passed = completed.filter((row) => row.attempt?.passed).length;
    return {
      total: rows.length,
      ready: rows.filter((row) => row.status === "READY" || row.status === "STARTED").length,
      completed: completed.length,
      passRate: completed.length ? Math.round((passed / completed.length) * 100) : null,
    };
  }, [rows]);

  function fmtDate(value: string | null) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(date);
  }

  const integrationUrl = origin ? `${origin}/api/integration/tests` : "/api/integration/tests";

  return (
    <div>
      <SectionTitle
        title={t("Simulation tests", "اختبارات المحاكاة")}
        subtitle={t(
          "Pick a fire scenario, enter the trainee details, and share the unique link. No trainee account is needed.",
          "اختر سيناريو الحريق، أدخل بيانات المتدرب، وشارك الرابط الفريد. لا يحتاج المتدرب إلى حساب.",
        )}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("Test links", "روابط الاختبار")} value={summary.total} />
        <Stat label={t("Ready / in progress", "جاهزة / قيد التنفيذ")} value={summary.ready} tone="text-sky" />
        <Stat label={t("Completed", "مكتملة")} value={summary.completed} tone="text-mint" />
        <Stat
          label={t("Pass rate", "نسبة النجاح")}
          value={summary.passRate == null ? "—" : `${summary.passRate}%`}
          tone={summary.passRate != null && summary.passRate >= 80 ? "text-mint" : "text-amber"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Create */}
        <form onSubmit={create} className="panel p-5 xl:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <Plus className="h-4 w-4 text-ember" />
            {t("New simulation test", "اختبار محاكاة جديد")}
          </h2>
          <p className="mt-1 text-[11px] subtle">
            {t(
              "The scenario is fixed for this link; the trainee never chooses another one.",
              "السيناريو ثابت لهذا الرابط، ولا يستطيع المتدرب اختيار سيناريو آخر.",
            )}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>{t("Fire scenario", "سيناريو الحريق")} *</Label>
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
              <Label>{t("Trainee name", "اسم المتدرب")} *</Label>
              <Input
                value={form.traineeName}
                onChange={(event) => setForm((current) => ({ ...current, traineeName: event.target.value }))}
                placeholder={t("Full name as on the ID", "الاسم الكامل كما في الهوية")}
              />
            </div>

            <div>
              <Label>{t("National ID / Iqama", "رقم الهوية / الإقامة")} *</Label>
              <Input
                value={form.nationalId}
                onChange={(event) => setForm((current) => ({ ...current, nationalId: event.target.value }))}
                placeholder="1xxxxxxxxx"
                inputMode="numeric"
                dir="ltr"
              />
            </div>

            <div>
              <Label>{t("Company", "الشركة")}</Label>
              <Input
                value={form.companyName}
                onChange={(event) => setForm((current) => ({ ...current, companyName: event.target.value }))}
                placeholder={t("Employer name", "اسم جهة العمل")}
              />
            </div>

            <div>
              <Label>{t("City", "المدينة")}</Label>
              <Input value={form.city} onChange={(event) => setForm((current) => ({ ...current, city: event.target.value }))} placeholder={t("e.g. Dammam", "مثال: الدمام")} />
            </div>
            <div>
              <Label>{t("Email (optional)", "البريد الإلكتروني (اختياري)")}</Label>
              <Input type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} placeholder="name@example.com" dir="ltr" />
            </div>
            <div>
              <Label>{t("Course / exam name", "اسم الدورة / الاختبار")}</Label>
              <Input
                value={form.courseName}
                onChange={(event) => setForm((current) => ({ ...current, courseName: event.target.value }))}
                placeholder={t("e.g. Fire safety practical", "مثال: السلامة من الحرائق العملي")}
              />
            </div>

            <div className="sm:col-span-2">
              <Label>{t("Link expiry (optional)", "انتهاء صلاحية الرابط (اختياري)")}</Label>
              <Input
                type="datetime-local"
                value={form.expiresAt}
                onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))}
              />
            </div>
          </div>

          {formError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {formError}
            </div>
          )}

          {created && (
            <div className="mt-3 rounded-xl border border-mint/35 bg-mint/10 p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-mint">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("Link created", "تم إنشاء الرابط")} · {created.refNumber}
              </p>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-200" dir="ltr">
                {created.url}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => copy(created.url, "created")}>
                  {copied === "created" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied === "created" ? t("Copied", "تم النسخ") : t("Copy link", "نسخ الرابط")}
                </Button>
                <a
                  href={created.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-slate-200 hover:border-ember/50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t("Open trainee view", "فتح صفحة المتدرب")}
                </a>
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-[10px] leading-4 subtle">
              {t(
                "The link contains a random 64-character token only — never the name or ID.",
                "الرابط يحتوي على رمز عشوائي من 64 حرفاً فقط — دون الاسم أو رقم الهوية.",
              )}
            </p>
            <Button type="submit" loading={creating} className="shrink-0">
              <Link2 className="h-4 w-4" />
              {t("Create link", "إنشاء الرابط")}
            </Button>
          </div>
        </form>

        {/* Integration key */}
        <div className="panel p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <KeyRound className="h-4 w-4 text-sky" />
            {t("External integration", "التكامل الخارجي")}
          </h2>
          <p className="mt-1 text-[11px] leading-5 subtle">
            {t(
              "Any exam system can create a link through this API using the key below. The trainee data is passed in the request body, never in the URL.",
              "يمكن لأي نظام اختبارات إنشاء رابط عبر هذه الواجهة باستخدام المفتاح أدناه. تُمرَّر بيانات المتدرب في جسم الطلب، لا في الرابط.",
            )}
          </p>

          <Label className="mt-3">{t("API endpoint", "نقطة الوصول")}</Label>
          <div className="flex items-center gap-2">
            <Input readOnly value={integrationUrl} dir="ltr" className="font-mono text-[11px]" />
            <button
              type="button"
              onClick={() => copy(integrationUrl, "endpoint")}
              className="rounded-lg border border-line p-2.5 text-slate-300 hover:border-ember/50"
              title={t("Copy", "نسخ")}
            >
              {copied === "endpoint" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>

          <Label className="mt-3">{t("API key", "مفتاح الواجهة")}</Label>
          <div className="flex items-center gap-2">
            <Input readOnly value={integrationKey} dir="ltr" className="font-mono text-[11px]" />
            <button
              type="button"
              onClick={() => copy(integrationKey, "key")}
              className="rounded-lg border border-line p-2.5 text-slate-300 hover:border-ember/50"
              title={t("Copy", "نسخ")}
            >
              {copied === "key" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>

          <pre className="mt-3 overflow-x-auto rounded-lg border border-line-soft bg-black/30 p-2.5 text-[10px] leading-4 text-slate-400" dir="ltr">
{`POST ${integrationUrl}
x-api-key: <key>
{
  "scenario": "ELECTRICAL_TRANSFORMER_FIRE",
  "traineeName": "...",
  "nationalId": "...",
  "companyName": "...",
  "courseName": "..."
}`}
          </pre>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-3 w-full"
            loading={keyBusy}
            onClick={rotateKey}
          >
            {t("Rotate key", "تدوير المفتاح")}
          </Button>
        </div>
      </div>

      {/* List */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-sm">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search name, ID, reference…", "ابحث بالاسم أو الهوية أو المرجع…")}
            className="h-10 ps-9"
          />
        </div>
        <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 w-auto">
          <option value="ALL">{t("All statuses", "كل الحالات")}</option>
          <option value="READY">{t("Ready", "جاهز")}</option>
          <option value="STARTED">{t("In progress", "قيد التنفيذ")}</option>
          <option value="COMPLETED">{t("Completed", "مكتمل")}</option>
          <option value="REVOKED">{t("Revoked", "ملغي")}</option>
          <option value="EXPIRED">{t("Expired", "منتهي")}</option>
        </Select>
        <a
          href="/api/simulations/results?format=csv"
          className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold text-slate-200 hover:border-ember/50"
        >
          <FileText className="h-3.5 w-3.5" />
          {t("Export results CSV", "تصدير النتائج CSV")}
        </a>
        <a
          href="/api/simulations/results?format=xlsx"
          className="inline-flex items-center gap-1.5 rounded-xl border border-mint/40 px-3 py-2.5 text-xs font-semibold text-mint hover:border-mint/70"
        >
          <Download className="h-4 w-4" />
          {t("Company Excel form", "نموذج الشركة Excel")}
        </a>
      </div>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3 text-sm text-rose">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      )}

      <div className="panel mt-3 overflow-hidden p-0">
        {loading ? (
          <div className="p-10 text-center text-sm subtle">{t("Loading test links…", "جارٍ تحميل روابط الاختبار…")}</div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Link2 className="h-7 w-7" />}
              title={t("No test links yet", "لا توجد روابط اختبار بعد")}
              hint={t("Create the first link above.", "أنشئ أول رابط من النموذج أعلاه.")}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 text-start font-semibold">{t("Trainee", "المتدرب")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("Scenario", "السيناريو")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("Status", "الحالة")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("Result", "النتيجة")}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t("Created", "الإنشاء")}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t("Actions", "الإجراءات")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const statusInfo = STATUS_LABEL[row.status] ?? STATUS_LABEL.READY;
                  return (
                    <tr key={row.id} className="border-b border-line-soft/70 last:border-0 hover:bg-white/4">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-100">{row.traineeName}</p>
                        <p className="text-[11px] text-slate-500" dir="auto">
                          {row.nationalId} · {row.companyName ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[13px] text-slate-200">{t(row.scenario.title, row.scenario.titleAr)}</p>
                        <p className="text-[11px] text-slate-500">{row.scenario.refNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusInfo.tone}>{t(statusInfo.en, statusInfo.ar)}</Badge>
                        <p className="mt-1 text-[10px] text-slate-500">{row.refNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        {row.attempt && (row.attempt.status === "SUBMITTED" || row.attempt.status === "GRADED") ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold tabular-nums text-white">{row.attempt.scorePercent ?? 0}%</span>
                            <Badge tone={row.attempt.withdrawn ? "amber" : row.attempt.passed ? "mint" : "rose"}>
                              {row.attempt.withdrawn ? t("WITHDRAWN", "منسحب") : row.attempt.passed ? t("PASS", "ناجح") : t("FAIL", "راسب")}
                            </Badge>
                            {row.attempt.criticalFail && <Badge tone="rose">{t("Critical", "حرج")}</Badge>}
                            {row.attempt.timedOut && <Badge tone="amber">{t("Timeout", "انتهى الوقت")}</Badge>}
                          </div>
                        ) : row.attempt?.status === "IN_PROGRESS" ? (
                          <Badge tone="amber">{t("In progress", "قيد التنفيذ")}</Badge>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">{fmtDate(row.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => copy(row.url, row.id)}
                            className="rounded-lg border border-line p-2 text-slate-300 hover:border-ember/50"
                            title={t("Copy link", "نسخ الرابط")}
                          >
                            {copied === row.id ? <Check className="h-3.5 w-3.5 text-mint" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                          <Link
                            href={`/t/${row.token}`}
                            target="_blank"
                            className="rounded-lg border border-line p-2 text-slate-300 hover:border-ember/50"
                            title={t("Open trainee view", "فتح صفحة المتدرب")}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          {row.attempt && (
                            <Link
                              href={`/simulations/results/${row.attempt.id}`}
                              className="rounded-lg border border-line p-2 text-slate-300 hover:border-ember/50"
                              title={t("Open report", "فتح التقرير")}
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </Link>
                          )}
                          {row.status !== "REVOKED" && row.status !== "COMPLETED" && (
                            <button
                              type="button"
                              onClick={() => revoke(row)}
                              className="rounded-lg border border-line p-2 text-rose hover:border-rose/50"
                              title={t("Revoke", "إلغاء")}
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!row.attempt && (
                            <button
                              type="button"
                              onClick={() => remove(row)}
                              className="rounded-lg border border-line p-2 text-slate-400 hover:border-rose/50 hover:text-rose"
                              title={t("Delete", "حذف")}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
