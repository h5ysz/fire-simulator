"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CirclePlus,
  ClipboardCheck,
  Eye,
  Flame,
  Layers,
  Pencil,
  Rocket,
  Search,
  Send,
  Undo2,
} from "lucide-react";
import { Badge, Button, EmptyState, Input, SectionTitle } from "@/components/ui";
import { StatusBadge } from "@/components/bits";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { SceneStage } from "@/components/scene/scene-stage";

interface LibraryScenario {
  id: string;
  refNumber: string;
  code: string;
  title: string;
  titleAr: string;
  category: string;
  difficulty: string;
  status: string;
  version: number;
  durationMinutes: number;
  passScore: number;
  updatedAt: string;
  stageCount: number;
  attemptCount: number;
  coverImageUrl: string | null;
  scene: string | null;
}

const STATUS_LABEL: Record<string, { en: string; ar: string }> = {
  DRAFT: { en: "Draft", ar: "مسودة" },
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

export function LibraryClient({ role, scenarios }: { role: string; scenarios: LibraryScenario[] }) {
  const { t, isAr } = useI18n();
  const router = useRouter();
  const [status, setStatus] = useState("ALL");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = role === "ADMIN";
  const canApprove = role === "ADMIN" || role === "REVIEWER";

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      if (status !== "ALL" && scenario.status !== status) return false;
      if (!needle) return true;
      return (
        scenario.title.toLowerCase().includes(needle) ||
        scenario.titleAr.includes(query.trim()) ||
        scenario.code.toLowerCase().includes(needle) ||
        scenario.refNumber.toLowerCase().includes(needle)
      );
    });
  }, [scenarios, status, query]);

  const counts = useMemo(
    () => ({
      all: scenarios.length,
      DRAFT: scenarios.filter((scenario) => scenario.status === "DRAFT").length,
      PENDING_REVIEW: scenarios.filter((scenario) => scenario.status === "PENDING_REVIEW").length,
      APPROVED: scenarios.filter((scenario) => scenario.status === "APPROVED").length,
      PUBLISHED: scenarios.filter((scenario) => scenario.status === "PUBLISHED").length,
      ARCHIVED: scenarios.filter((scenario) => scenario.status === "ARCHIVED").length,
    }),
    [scenarios],
  );

  async function workflow(scenario: LibraryScenario, action: string) {
    let notes: string | null = null;
    if (action === "publish") {
      if (!window.confirm(t("Publish this scenario to trainees?", "نشر هذا السيناريو للمتدربين؟"))) return;
    }
    if (action === "archive") {
      if (!window.confirm(t("Archive this scenario?", "أرشفة هذا السيناريو؟"))) return;
    }
    if (action === "return") {
      notes = window.prompt(t("What must the trainer change?", "ما الذي يجب على المدرب تغييره؟")) ?? null;
      if (!notes?.trim()) return;
    }

    setBusyId(scenario.id);
    setError(null);
    try {
      const response = await api.post<{ scenario?: { id: string } }>(
        `/api/simulations/scenarios/${scenario.id}/workflow`,
        { action, notes },
      );
      if (action === "revise" && response.scenario?.id) {
        router.push(`/scenario-library/${response.scenario.id}`);
        return;
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("Workflow action failed.", "فشل إجراء سير العمل."));
    } finally {
      setBusyId(null);
    }
  }

  async function preview(scenario: LibraryScenario) {
    setBusyId(scenario.id);
    setError(null);
    try {
      const response = await api.post<{ runUrl: string }>("/api/simulations/attempts", {
        scenarioId: scenario.id,
        preview: true,
      });
      router.push(response.runUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not start the preview.", "تعذر بدء المعاينة."));
    } finally {
      setBusyId(null);
    }
  }

  const tabs = ["ALL", "DRAFT", "PENDING_REVIEW", "APPROVED", "PUBLISHED", "ARCHIVED"];

  return (
    <div>
      <SectionTitle
        title={t("Scenario library", "مكتبة السيناريوهات")}
        subtitle={t(
          "Create bilingual practicals, edit the decision graph and move them through review to publication.",
          "أنشئ تدريبات ثنائية اللغة، عدّل شجرة القرارات، وانقلها عبر المراجعة حتى النشر.",
        )}
        action={
          <Button onClick={() => router.push("/scenario-library/new")}>
            <CirclePlus className="h-4 w-4" />
            {t("New scenario", "سيناريو جديد")}
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { key: "DRAFT", label: t("Drafts", "المسودات"), value: counts.DRAFT, tone: "text-slate-100" },
          { key: "PENDING_REVIEW", label: t("Pending review", "بانتظار المراجعة"), value: counts.PENDING_REVIEW, tone: "text-amber" },
          { key: "APPROVED", label: t("Approved", "المعتمدة"), value: counts.APPROVED, tone: "text-sky" },
          { key: "PUBLISHED", label: t("Published", "المنشورة"), value: counts.PUBLISHED, tone: "text-mint" },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => setStatus(item.key)}
            className="panel-flat px-4 py-3 text-start transition-colors hover:border-ember/40"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</p>
            <p className={cn("mt-1 text-2xl font-bold", item.tone)}>{item.value}</p>
          </button>
        ))}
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
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search title, code or reference…", "ابحث بالعنوان أو الرمز أو المرجع…")}
            className="ps-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setStatus(tab)}
              className={cn(
                "rounded-lg border px-2.5 py-2 text-[11px] font-semibold",
                status === tab
                  ? "border-ember/50 bg-ember/12 text-ember"
                  : "border-line text-slate-400 hover:text-white",
              )}
            >
              {tab === "ALL"
                ? `${t("All", "الكل")} (${counts.all})`
                : `${STATUS_LABEL[tab] ? t(STATUS_LABEL[tab].en, STATUS_LABEL[tab].ar) : tab} (${counts[tab as keyof typeof counts] ?? 0})`}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-8 w-8" />}
          title={t("No scenarios in this view", "لا توجد سيناريوهات في هذا العرض")}
          hint={t("Create a new scenario or change the filter.", "أنشئ سيناريو جديداً أو غيّر الفلتر.")}
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((scenario) => {
            const difficulty = DIFFICULTY[scenario.difficulty];
            return (
              <article
                key={scenario.id}
                className="panel flex flex-wrap items-center gap-3 p-3.5 sm:flex-nowrap"
              >
                <div className="relative hidden h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-[#080d17] sm:block">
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
                    <h3 className="truncate text-sm font-bold text-white">
                      {t(scenario.title, scenario.titleAr)}
                    </h3>
                    <StatusBadge
                      status={scenario.status}
                      label={t(
                        STATUS_LABEL[scenario.status]?.en ?? scenario.status,
                        STATUS_LABEL[scenario.status]?.ar ?? scenario.status,
                      )}
                    />
                    <Badge tone="slate">v{scenario.version}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {scenario.refNumber} · {scenario.code} ·{" "}
                    {t(`${scenario.stageCount} stages`, `${scenario.stageCount} مراحل`)} ·{" "}
                    {t(`${scenario.attemptCount} attempts`, `${scenario.attemptCount} محاولة`)}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    {difficulty && <Badge tone={difficulty.tone}>{t(difficulty.en, difficulty.ar)}</Badge>}
                    <span>{scenario.durationMinutes} {t("min", "د")}</span>
                    <span>·</span>
                    <span>{t("pass", "النجاح")} {scenario.passScore}%</span>
                    <span>·</span>
                    <span>
                      {t("updated", "آخر تحديث")}{" "}
                      {new Intl.DateTimeFormat(isAr ? "ar-SA" : "en-GB", { dateStyle: "short" }).format(
                        new Date(scenario.updatedAt),
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => preview(scenario)} loading={busyId === scenario.id}>
                    <Eye className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t("Preview", "معاينة")}</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => router.push(`/scenario-library/${scenario.id}`)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {scenario.status === "DRAFT" ? t("Edit", "تعديل") : t("Open", "فتح")}
                  </Button>

                  {scenario.status === "DRAFT" && (
                    <Button size="sm" onClick={() => workflow(scenario, "submit")}>
                      <Send className="h-3.5 w-3.5" />
                      {t("Submit", "إرسال")}
                    </Button>
                  )}

                  {scenario.status === "PENDING_REVIEW" && canApprove && (
                    <Button size="sm" variant="outline" onClick={() => router.push("/scenario-review")}>
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      {t("Review", "مراجعة")}
                    </Button>
                  )}

                  {scenario.status === "APPROVED" && isAdmin && (
                    <Button size="sm" onClick={() => workflow(scenario, "publish")}>
                      <Rocket className="h-3.5 w-3.5" />
                      {t("Publish", "نشر")}
                    </Button>
                  )}

                  {(scenario.status === "PUBLISHED" || scenario.status === "ARCHIVED") && (
                    <Button size="sm" variant="outline" onClick={() => workflow(scenario, "revise")}>
                      <Undo2 className="h-3.5 w-3.5" />
                      {t("Revise", "نسخة جديدة")}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
