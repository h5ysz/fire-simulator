"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileCheck2,
  Flame,
  Info,
  Layers,
  RotateCcw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Badge, Button, EmptyState, Input, Label, SectionTitle, Select, Stat, Textarea } from "@/components/ui";
import { Modal, StatusBadge } from "@/components/bits";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { SceneStage } from "@/components/scene/scene-stage";

interface ReviewScenario {
  id: string;
  refNumber: string;
  code: string;
  title: string;
  titleAr: string;
  description: string | null;
  descriptionAr: string | null;
  category: string;
  difficulty: string;
  status: string;
  version: number;
  durationMinutes: number;
  passScore: number;
  stageCount: number;
  decisionStages: number;
  questionCount: number;
  answerCount: number;
  criticalFailEnabled: boolean;
  reviewNotes: string | null;
  reviewedAt: string | null;
  updatedAt: string;
  creatorName: string | null;
  coverImageUrl: string | null;
  scene: string | null;
}

const STATUS_LABEL: Record<string, { en: string; ar: string }> = {
  DRAFT: { en: "Returned", ar: "مُعادة" },
  PENDING_REVIEW: { en: "Pending review", ar: "بانتظار المراجعة" },
  APPROVED: { en: "Approved", ar: "معتمد" },
  PUBLISHED: { en: "Published", ar: "منشور" },
  ARCHIVED: { en: "Archived", ar: "مؤرشف" },
};

const DIFFICULTY: Record<string, { en: string; ar: string; tone: "mint" | "amber" | "rose" }> = {
  EASY: { en: "Easy", ar: "سهل", tone: "mint" },
  MEDIUM: { en: "Medium", ar: "متوسط", tone: "amber" },
  HARD: { en: "Hard", ar: "صعب", tone: "rose" },
};

type Tab = "PENDING_REVIEW" | "APPROVED" | "RETURNED" | "PUBLISHED";

export function ReviewClient({ role, scenarios }: { role: string; scenarios: ReviewScenario[] }) {
  const { t, isAr } = useI18n();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("PENDING_REVIEW");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [dialog, setDialog] = useState<{ scenario: ReviewScenario; action: "approve" | "return" } | null>(null);
  const [notes, setNotes] = useState("");
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const canApprove = role === "ADMIN" || role === "REVIEWER";

  const counts = useMemo(
    () => ({
      PENDING_REVIEW: scenarios.filter((scenario) => scenario.status === "PENDING_REVIEW").length,
      APPROVED: scenarios.filter((scenario) => scenario.status === "APPROVED").length,
      RETURNED: scenarios.filter((scenario) => scenario.status === "DRAFT" && scenario.reviewNotes).length,
      PUBLISHED: scenarios.filter((scenario) => scenario.status === "PUBLISHED").length,
    }),
    [scenarios],
  );

  const categories = useMemo(() => [...new Set(scenarios.map((scenario) => scenario.category))], [scenarios]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      const matchesTab =
        tab === "RETURNED"
          ? scenario.status === "DRAFT" && Boolean(scenario.reviewNotes)
          : scenario.status === tab;
      if (!matchesTab) return false;
      if (category !== "ALL" && scenario.category !== category) return false;
      if (!needle) return true;
      return (
        scenario.title.toLowerCase().includes(needle) ||
        scenario.titleAr.includes(query.trim()) ||
        scenario.refNumber.toLowerCase().includes(needle) ||
        scenario.code.toLowerCase().includes(needle) ||
        (scenario.creatorName ?? "").toLowerCase().includes(needle)
      );
    });
  }, [scenarios, tab, category, query]);

  function openDialog(scenario: ReviewScenario, action: "approve" | "return") {
    setDialog({ scenario, action });
    setNotes(scenario.reviewNotes ?? "");
    setDialogError(null);
  }

  async function runWorkflow(scenario: ReviewScenario, action: string, reason?: string | null) {
    setBusyId(scenario.id);
    setError(null);
    try {
      await api.post(`/api/simulations/scenarios/${scenario.id}/workflow`, {
        action,
        notes: reason ?? null,
      });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("The workflow action failed.", "فشل إجراء سير العمل."));
    } finally {
      setBusyId(null);
    }
  }

  async function submitDialog() {
    if (!dialog) return;
    if (dialog.action === "return" && !notes.trim()) {
      setDialogError(t("Explain what the trainer must fix before resubmitting.", "وضّح ما يجب على المدرب تصحيحه قبل إعادة الإرسال."));
      return;
    }
    setDialogBusy(true);
    setDialogError(null);
    try {
      await api.post(`/api/simulations/scenarios/${dialog.scenario.id}/workflow`, {
        action: dialog.action,
        notes: notes.trim() || null,
      });
      setDialog(null);
      setNotes("");
      router.refresh();
    } catch (cause) {
      setDialogError(cause instanceof ApiError ? cause.message : t("The workflow action failed.", "فشل إجراء سير العمل."));
    } finally {
      setDialogBusy(false);
    }
  }

  async function preview(scenario: ReviewScenario) {
    setBusyId(scenario.id);
    setError(null);
    try {
      const response = await api.post<{ runUrl: string }>("/api/simulations/attempts", {
        scenarioId: scenario.id,
        preview: true,
      });
      router.push(response.runUrl);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("Could not open the preview.", "تعذر فتح المعاينة."));
    } finally {
      setBusyId(null);
    }
  }

  const tabs: Array<{ key: Tab; en: string; ar: string }> = [
    { key: "PENDING_REVIEW", en: "Pending review", ar: "بانتظار المراجعة" },
    { key: "APPROVED", en: "Approved", ar: "المعتمدة" },
    { key: "RETURNED", en: "Returned to trainer", ar: "مُعادة للمدرب" },
    { key: "PUBLISHED", en: "Published", ar: "المنشورة" },
  ];

  return (
    <div>
      <SectionTitle
        title={t("Scenario review", "مراجعة السيناريوهات")}
        subtitle={t(
          "Check the decision graph, preview the run, then approve or send it back with clear instructions.",
          "راجع شجرة القرارات، شغّل المعاينة، ثم اعتمد السيناريو أو أعدْه بتعليمات واضحة.",
        )}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={t("Waiting for you", "بانتظارك")}
          value={counts.PENDING_REVIEW}
          tone={counts.PENDING_REVIEW > 0 ? "text-amber" : undefined}
          hint={t("Submitted by trainers", "أرسلها المدربون")}
        />
        <Stat label={t("Approved", "معتمد")} value={counts.APPROVED} hint={t("Ready for publishing", "جاهز للنشر")} />
        <Stat label={t("Returned", "مُعادة")} value={counts.RETURNED} hint={t("Back with the trainer", "لدى المدرب")} />
        <Stat label={t("Published", "منشور")} value={counts.PUBLISHED} hint={t("Live for trainees", "متاح للمتدربين")} />
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3 text-sm text-rose">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-xs font-bold underline">
            {t("Dismiss", "إغلاق")}
          </button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-xl border border-line p-1">
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold",
                tab === item.key ? "bg-ember/15 text-ember" : "text-slate-400 hover:text-white",
              )}
            >
              {t(item.en, item.ar)} ({counts[item.key]})
            </button>
          ))}
        </div>

        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search title, code or trainer…", "ابحث بالعنوان أو الرمز أو المدرب…")}
            className="h-10 ps-9"
          />
        </div>
        <Select value={category} onChange={(event) => setCategory(event.target.value)} className="h-10 w-auto min-w-44">
          <option value="ALL">{t("All categories", "كل الفئات")}</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item.replace(/_/g, " ")}
            </option>
          ))}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={tab === "PENDING_REVIEW" ? <CheckCircle2 className="h-8 w-8" /> : <Layers className="h-8 w-8" />}
          title={
            tab === "PENDING_REVIEW"
              ? t("Nothing is waiting for review", "لا يوجد ما ينتظر المراجعة")
              : t("No scenarios in this view", "لا توجد سيناريوهات في هذا العرض")
          }
          hint={
            tab === "PENDING_REVIEW"
              ? t("New submissions from trainers will appear here.", "ستظهر هنا إرسالات المدربين الجديدة.")
              : t("Change the tab or the filters above.", "غيّر التبويب أو الفلاتر أعلاه.")
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((scenario) => {
            const difficulty = DIFFICULTY[scenario.difficulty];
            const ready = scenario.decisionStages > 0 && scenario.questionCount > 0 && scenario.stageCount >= 2;
            return (
              <article key={scenario.id} className="panel p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="relative hidden h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-line bg-[#080d17] sm:block">
                    <SceneStage
                      scene={scenario.scene}
                      atmosphere={scenario.code === "DEFENSIVE_DRIVING" ? "NONE" : "SMOKE_AND_FLAME"}
                      intensity={0.5}
                      image={scenario.coverImageUrl}
                      alt=""
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{t(scenario.title, scenario.titleAr)}</h3>
                      <StatusBadge
                        status={scenario.status}
                        label={t(
                          STATUS_LABEL[scenario.status]?.en ?? scenario.status,
                          STATUS_LABEL[scenario.status]?.ar ?? scenario.status,
                        )}
                      />
                      <Badge tone="slate">v{scenario.version}</Badge>
                      {difficulty && <Badge tone={difficulty.tone}>{t(difficulty.en, difficulty.ar)}</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 subtle">
                      {t(scenario.description ?? "", scenario.descriptionAr ?? "")}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>{scenario.refNumber}</span>
                      <span>·</span>
                      <span>
                        {scenario.stageCount} {t("stages", "مراحل")}
                      </span>
                      <span>·</span>
                      <span>
                        {scenario.decisionStages} {t("decision stages", "مراحل قرار")}
                      </span>
                      <span>·</span>
                      <span>
                        {scenario.questionCount} {t("questions", "سؤال")}
                      </span>
                      <span>·</span>
                      <span>
                        {scenario.durationMinutes} {t("min", "د")}
                      </span>
                      <span>·</span>
                      <span>
                        {t("pass", "النجاح")} {scenario.passScore}%
                      </span>
                      {scenario.creatorName && (
                        <>
                          <span>·</span>
                          <span>
                            {t("by", "بواسطة")} {scenario.creatorName}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-1.5 py-0.5",
                          scenario.stageCount >= 2
                            ? "border-mint/30 text-mint"
                            : "border-rose/30 text-rose",
                        )}
                      >
                        {scenario.stageCount >= 2 ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                        {t("stage graph", "شجرة المراحل")}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-1.5 py-0.5",
                          scenario.decisionStages > 0
                            ? "border-mint/30 text-mint"
                            : "border-rose/30 text-rose",
                        )}
                      >
                        {scenario.decisionStages > 0 ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                        {t("graded decisions", "قرارات مُقيَّمة")}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-1.5 py-0.5",
                          scenario.questionCount === scenario.answerCount
                            ? "border-mint/30 text-mint"
                            : "border-amber/30 text-amber",
                        )}
                      >
                        {scenario.questionCount === scenario.answerCount ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Info className="h-3 w-3" />
                        )}
                        {t("correct answers set", "الإجابات الصحيحة محددة")}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-1.5 py-0.5",
                          scenario.criticalFailEnabled ? "border-mint/30 text-mint" : "border-amber/30 text-amber",
                        )}
                      >
                        <ShieldAlert className="h-3 w-3" />
                        {t("critical safety errors", "أخطاء السلامة الحرجة")} {scenario.criticalFailEnabled ? "ON" : "OFF"}
                      </span>
                      {!ready && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber/30 px-1.5 py-0.5 text-amber">
                          <AlertTriangle className="h-3 w-3" />
                          {t("needs a decision stage before approval", "يحتاج مرحلة قرار قبل الاعتماد")}
                        </span>
                      )}
                    </div>

                    {scenario.reviewNotes && (
                      <div className="mt-2 rounded-lg border border-amber/25 bg-amber/8 px-2.5 py-1.5 text-[11px] text-amber">
                        <span className="font-bold">{t("Review notes", "ملاحظات المراجعة")}: </span>
                        {scenario.reviewNotes}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => preview(scenario)} loading={busyId === scenario.id}>
                      <Eye className="h-3.5 w-3.5" />
                      {t("Preview", "معاينة")}
                    </Button>

                    {scenario.status === "PENDING_REVIEW" && canApprove && (
                      <>
                        <Button size="sm" variant="success" onClick={() => openDialog(scenario, "approve")}>
                          <FileCheck2 className="h-3.5 w-3.5" />
                          {t("Approve", "اعتماد")}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => openDialog(scenario, "return")}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          {t("Return", "إعادة")}
                        </Button>
                      </>
                    )}

                    {scenario.status === "APPROVED" && role === "ADMIN" && (
                      <Button size="sm" onClick={() => runWorkflow(scenario, "publish")} loading={busyId === scenario.id}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("Publish", "نشر")}
                      </Button>
                    )}

                    {scenario.status === "APPROVED" && role !== "ADMIN" && (
                      <Badge tone="sky">{t("Awaiting admin publishing", "بانتظار نشر المسؤول")}</Badge>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="mt-6 flex items-start gap-2 rounded-xl border border-line bg-panel/60 px-4 py-3 text-xs subtle">
        <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky" />
        {isAr
          ? "لا يمكن النشر من هذه الشاشة إلا لمسؤول النظام، وفقط بعد أن يصبح السيناريو معتمداً. المدرب لا ينشر أبداً."
          : "Publishing is limited to the system administrator and only after a scenario is approved. A trainer can never publish."}
      </div>

      <Modal
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={
          dialog?.action === "approve"
            ? t("Approve scenario", "اعتماد السيناريو")
            : t("Return to trainer", "إعادة إلى المدرب")
        }
      >
        {dialog && (
          <div className="space-y-3">
            <div className="rounded-lg border border-line-soft bg-black/20 px-3 py-2 text-xs">
              <p className="font-semibold text-slate-100">{t(dialog.scenario.title, dialog.scenario.titleAr)}</p>
              <p className="mt-0.5 text-slate-500">
                {dialog.scenario.refNumber} · v{dialog.scenario.version} ·{" "}
                {dialog.scenario.stageCount} {t("stages", "مراحل")}
              </p>
            </div>

            <div>
              <Label>
                {dialog.action === "approve"
                  ? t("Approval note (optional)", "ملاحظة الاعتماد (اختياري)")
                  : t("What must the trainer change? (required)", "ما الذي يجب على المدرب تغييره؟ (مطلوب)")}
              </Label>
              <Textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={
                  dialog.action === "approve"
                    ? t("e.g. Approved for the September cohort.", "مثال: معتمد لدورة سبتمبر.")
                    : t(
                        "e.g. The evacuation branch is missing a critical answer; fix stage DECISION_3.",
                        "مثال: مسار الإخلاء ينقصه إجابة حرجة؛ صحّح المرحلة DECISION_3.",
                      )
                }
              />
            </div>

            {dialogError && (
              <div className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">{dialogError}</div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDialog(null)}>
                {t("Cancel", "إلغاء")}
              </Button>
              <Button
                variant={dialog.action === "approve" ? "success" : "danger"}
                onClick={submitDialog}
                loading={dialogBusy}
              >
                {dialog.action === "approve" ? t("Confirm approval", "تأكيد الاعتماد") : t("Send back", "إعادة الإرسال")}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
