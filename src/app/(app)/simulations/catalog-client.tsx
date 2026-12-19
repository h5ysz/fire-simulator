"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Eye,
  Flame,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";
import { Badge, Button, EmptyState, Input, SectionTitle } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { SceneStage } from "@/components/scene/scene-stage";

interface CatalogCard {
  id: string;
  refNumber: string;
  code: string;
  title: string;
  titleAr: string;
  description: string | null;
  descriptionAr: string | null;
  category: string;
  fireClass: string | null;
  difficulty: string;
  durationMinutes: number;
  passScore: number;
  maxAttempts: number;
  criticalFailEnabled: boolean;
  coverImageUrl: string | null;
  scene: string | null;
  stageCount: number;
  attemptsUsed: number;
  attemptsLeft: number;
  bestScore: number | null;
  openAttemptId: string | null;
}

const PREVIEW_ROOM_BY_CODE: Record<string, string> = {
  KITCHEN_OIL_FIRE: "kitchen",
  ELECTRICAL_PANEL_FIRE: "panel",
  ELECTRICAL_TRANSFORMER_FIRE: "transformer",
  WAREHOUSE_FIRE: "warehouse",
  GASOLINE_FIRE: "gas-station",
  INDUSTRIAL_EQUIPMENT_FIRE: "industrial",
  WOODEN_ROOM_FIRE: "archive",
  DEFENSIVE_DRIVING: "driving",
};

const DIFFICULTY_TONE: Record<string, "mint" | "amber" | "rose"> = {
  EASY: "mint",
  MEDIUM: "amber",
  HARD: "rose",
};

const DIFFICULTY_LABEL: Record<string, { en: string; ar: string }> = {
  EASY: { en: "Easy", ar: "سهل" },
  MEDIUM: { en: "Medium", ar: "متوسط" },
  HARD: { en: "Hard", ar: "صعب" },
};

export function CatalogClient({
  role,
  fullName,
  scenarios,
}: {
  role: string;
  fullName: string;
  scenarios: CatalogCard[];
}) {
  const { t, isAr } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [course, setCourse] = useState<"ALL" | "FIRE" | "DRIVING">("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const staff = role !== "TRAINEE";

  const categories = useMemo(() => {
    const unique = new Map<string, { en: string; ar: string }>();
    for (const scenario of scenarios) {
      if (!unique.has(scenario.category)) {
        unique.set(scenario.category, {
          en: scenario.category.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()),
          ar: scenario.category.replace(/_/g, " "),
        });
      }
    }
    return [...unique.entries()];
  }, [scenarios]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      const isDriving = scenario.code === "DEFENSIVE_DRIVING";
      if (course === "DRIVING" && !isDriving) return false;
      if (course === "FIRE" && isDriving) return false;
      if (category !== "ALL" && scenario.category !== category) return false;
      if (!needle) return true;
      return (
        scenario.title.toLowerCase().includes(needle) ||
        scenario.titleAr.includes(query.trim()) ||
        scenario.refNumber.toLowerCase().includes(needle) ||
        scenario.category.toLowerCase().includes(needle)
      );
    });
  }, [scenarios, query, category, course]);

  async function start(scenario: CatalogCard, preview = false) {
    setBusyId(scenario.id);
    setError(null);
    try {
      const response = await api.post<{ attemptId: string; resumed: boolean; runUrl: string }>(
        "/api/simulations/attempts",
        { scenarioId: scenario.id, preview },
      );
      router.push(response.runUrl);
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.code === "COOLDOWN") {
          setError(
            t(
              "The retake cooldown is still active for this scenario. Check the date in the message and try again later.",
              "فترة الانتظار قبل إعادة المحاولة ما زالت فعالة لهذا السيناريو. راجع التاريخ في الرسالة وحاول لاحقاً.",
            ),
          );
        } else if (cause.code === "ATTEMPT_LIMIT") {
          setError(
            t(
              "You have used all attempts allowed for this scenario. Ask your trainer to assign a new attempt.",
              "لقد استخدمت كل المحاولات المسموحة لهذا السيناريو. اطلب من مدربك تعيين محاولة جديدة.",
            ),
          );
        } else {
          setError(cause.message);
        }
      } else {
        setError(t("Could not start the simulation.", "تعذر بدء المحاكاة."));
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <SectionTitle
        title={t("Practical simulations", "المحاكاة العملية")}
        subtitle={t(
          `Welcome ${fullName}. Choose a fire scenario and work through it step by step.`,
          `أهلاً ${fullName}. اختر سيناريو حريقاً واعمل عليه خطوة بخطوة.`,
        )}
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="panel-flat flex items-center gap-3 px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-ember/15 text-ember">
            <Flame className="h-4.5 w-4.5" />
          </span>
          <div>
            <p className="text-lg font-bold text-white">{scenarios.length}</p>
            <p className="text-[11px] subtle">{t("Published scenarios", "سيناريوهات منشورة")}</p>
          </div>
        </div>
        <div className="panel-flat flex items-center gap-3 px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-mint/15 text-mint">
            <Trophy className="h-4.5 w-4.5" />
          </span>
          <div>
            <p className="text-lg font-bold text-white">
              {scenarios.reduce<number | null>(
                (best, scenario) =>
                  scenario.bestScore == null ? best : Math.max(best ?? 0, scenario.bestScore),
                null,
              ) ?? "—"}
              <span className="text-xs font-medium subtle"> %</span>
            </p>
            <p className="text-[11px] subtle">{t("Your best score", "أفضل نتيجة لك")}</p>
          </div>
        </div>
        <div className="panel-flat flex items-center gap-3 px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-sky/15 text-sky">
            <Target className="h-4.5 w-4.5" />
          </span>
          <div>
            <p className="text-lg font-bold text-white">
              {scenarios.filter((scenario) => (scenario.bestScore ?? 0) >= scenario.passScore).length}
              <span className="text-xs font-medium subtle"> / {scenarios.length}</span>
            </p>
            <p className="text-[11px] subtle">{t("Scenarios passed", "سيناريوهات ناجحة")}</p>
          </div>
        </div>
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

      <div className="mb-4 grid gap-2 sm:grid-cols-3" role="tablist" aria-label={t("Course", "الدورة")}>
        {(
          [
            ["ALL", "All courses", "كل الدورات"],
            ["FIRE", "🔥 Fire Safety", "🔥 سلامة الحرائق"],
            ["DRIVING", "🚗 Defensive Driving", "🚗 القيادة الوقائية"],
          ] as const
        ).map(([key, en, ar]) => (
          <button
            key={key}
            role="tab"
            aria-selected={course === key}
            onClick={() => setCourse(key)}
            className={cn(
              "rounded-xl border px-4 py-3 text-sm font-extrabold transition",
              course === key
                ? "border-ember/60 bg-ember/15 text-white"
                : "border-line text-slate-400 hover:text-white",
            )}
          >
            {t(en, ar)}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search scenarios…", "ابحث في السيناريوهات…")}
            className="ps-9"
          />
        </div>
        <button
          onClick={() => setCategory("ALL")}
          className={cn(
            "rounded-lg border px-3 py-2 text-xs font-semibold",
            category === "ALL"
              ? "border-ember/50 bg-ember/12 text-ember"
              : "border-line text-slate-400 hover:text-white",
          )}
        >
          {t("All", "الكل")}
        </button>
        {categories.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setCategory(key)}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs font-semibold",
              category === key
                ? "border-ember/50 bg-ember/12 text-ember"
                : "border-line text-slate-400 hover:text-white",
            )}
          >
            {t(label.en, label.ar)}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Flame className="h-8 w-8" />}
          title={t("No scenarios match this filter", "لا توجد سيناريوهات تطابق هذا الفلتر")}
          hint={t(
            "Clear the search or choose another category.",
            "أزل البحث أو اختر فئة أخرى.",
          )}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((scenario) => {
            const tone = DIFFICULTY_TONE[scenario.difficulty] ?? "slate";
            const label = DIFFICULTY_LABEL[scenario.difficulty] ?? {
              en: scenario.difficulty,
              ar: scenario.difficulty,
            };
            const exhausted = !scenario.openAttemptId && scenario.attemptsLeft === 0;
            return (
              <article key={scenario.id} className="panel group flex flex-col overflow-hidden p-0">
                <div className="relative h-32 overflow-hidden border-b border-line-soft bg-[#080d17]">
                  <SceneStage
                    scene={scenario.scene}
                    atmosphere="SMOKE_AND_FLAME"
                    intensity={0.55}
                    image={scenario.coverImageUrl}
                    alt={t(scenario.title, scenario.titleAr)}
                    className="transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/20 to-transparent" />
                  <div className="absolute left-3 top-3 flex gap-1.5">
                    <Badge tone={tone}>{t(label.en, label.ar)}</Badge>
                    <Badge tone={scenario.code === "DEFENSIVE_DRIVING" ? "amber" : "rose"}>
                      {scenario.code === "DEFENSIVE_DRIVING"
                        ? t("Defensive Driving", "القيادة الوقائية")
                        : t("Fire Safety", "سلامة الحرائق")}
                    </Badge>
                    {scenario.fireClass && <Badge tone="slate">{scenario.fireClass}</Badge>}
                  </div>
                  <span className="absolute bottom-2 right-3 rounded-lg bg-black/50 px-2 py-0.5 text-[10px] font-bold text-slate-300 backdrop-blur">
                    {scenario.refNumber}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <h3 className="text-sm font-bold leading-6 text-white">
                    {t(scenario.title, scenario.titleAr)}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-5 subtle">
                    {t(scenario.description ?? "", scenario.descriptionAr ?? "")}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {scenario.durationMinutes} {t("min", "د")}
                    </span>
                    <span className="text-slate-700">·</span>
                    <span>
                      {scenario.stageCount} {t("stages", "مراحل")}
                    </span>
                    <span className="text-slate-700">·</span>
                    <span>
                      {t("pass", "النجاح")} {scenario.passScore}%
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between rounded-lg border border-line-soft bg-black/20 px-2.5 py-1.5 text-[11px]">
                    <span className="subtle">
                      {staff
                        ? t("Trainer preview — unlimited", "معاينة كمدرب — بلا حد")
                        : `${t("Attempts", "المحاولات")}: ${scenario.attemptsUsed}/${scenario.maxAttempts}`}
                    </span>
                    {staff ? (
                      <span className="text-amber">{t("nothing recorded", "لا تُسجَّل نتيجة")}</span>
                    ) : scenario.bestScore != null ? (
                      <span
                        className={cn(
                          "font-bold tabular-nums",
                          scenario.bestScore >= scenario.passScore ? "text-mint" : "text-rose",
                        )}
                      >
                        {t("best", "الأفضل")} {scenario.bestScore}%
                      </span>
                    ) : (
                      <span className="text-slate-500">{t("not attempted", "لم تُجرَّب")}</span>
                    )}
                  </div>

                  <div className="mt-3 flex gap-2">
                    {staff ? (
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() =>
                          PREVIEW_ROOM_BY_CODE[scenario.code]
                            ? router.push(`/simulations/3d-preview?room=${PREVIEW_ROOM_BY_CODE[scenario.code]}`)
                            : void start(scenario, true)
                        }
                        disabled={busyId === scenario.id}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {t("Trainer preview", "معاينة كمدرب")}
                      </Button>
                    ) : scenario.openAttemptId ? (
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => router.push(`/simulations/run/${scenario.openAttemptId}`)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t("Resume", "استئناف")}
                      </Button>
                    ) : exhausted ? (
                      <Button size="sm" className="flex-1" variant="secondary" disabled>
                        {t("No attempts left", "لا محاولات متبقية")}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="flex-1"
                        loading={busyId === scenario.id}
                        onClick={() => start(scenario)}
                      >
                        <Play className="h-3.5 w-3.5" />
                        {scenario.attemptsUsed > 0
                          ? t("Retake", "إعادة المحاولة")
                          : t("Start simulation", "ابدأ المحاكاة")}
                      </Button>
                    )}
                  </div>

                  {scenario.criticalFailEnabled && (
                    <p className="mt-2 inline-flex items-center gap-1 text-[10px] text-rose/80">
                      <ShieldCheck className="h-3 w-3" />
                      {t(
                        "A critical safety error fails the attempt automatically",
                        "خطأ سلامة حرج يُرسب المحاولة تلقائياً",
                      )}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {staff && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel/60 px-4 py-3 text-xs">
          <span className="subtle">
            {t(
              "Trainer preview opens any room unlimited times — no attempt consumed, no result recorded.",
              "معاينة كمدرب تفتح أي غرفة بلا حد — لا تُستهلك محاولة ولا تُسجَّل نتيجة.",
            )}
          </span>
          <button
            onClick={() => router.push("/scenario-library")}
            className="inline-flex items-center gap-1 font-semibold text-ember hover:underline"
          >
            {t("Manage scenario library", "إدارة مكتبة السيناريوهات")}
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
}
