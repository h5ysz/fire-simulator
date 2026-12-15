"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Flame,
  Info,
  ShieldAlert,
  SkipForward,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { ProgressBar } from "@/components/bits";
import { SceneStage } from "@/components/scene/scene-stage";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

// ── Types (mirror the server payloads; no correctness flags reach this file
//    before the attempt is finished) ────────────────────────────────────────

interface AnswerOption {
  id: string;
  text: string;
  textAr: string;
  order: number;
}

interface Question {
  id: string;
  type: string;
  text: string;
  textAr: string;
  points: number;
  answers: AnswerOption[];
}

interface MediaRef { url: string; type: string; alt: string | null; altAr: string | null; }

interface Stage {
  key: string;
  title: string;
  titleAr: string;
  narrative: string;
  narrativeAr: string;
  isDecision: boolean;
  atmosphere: string | null;
  media: MediaRef | null;
  audio?: MediaRef | null;
  questions: Question[];
}

export interface RunnerState {
  attempt: {
    id: string;
    refNumber: string;
    status: string;
    mode: "TRAINING" | "ASSESSMENT";
    attemptNumber: number;
    maxAttempts: number;
    secondsRemaining: number | null;
    deadline: string | null;
    preview: boolean;
    timedOut: boolean;
    scorePercent: number | null;
    passed: boolean | null;
    criticalFail: boolean;
  };
  scenario: {
    title: string;
    titleAr: string;
    refNumber: string;
    code: string;
    passScore: number;
    durationMinutes: number;
    stageCount: number;
    coverImageUrl?: string | null;
    sceneVideoUrl?: string | null;
    scene?: string | null;
  };
  stage: Stage | null;
  stageIndex: number;
  progress: { current: number; total: number; visited: number; percent: number };
  path: string[];
  finished: boolean;
}

interface Feedback {
  correct?: boolean;
  critical?: boolean;
  isCritical?: boolean;
  unsafe?: boolean;
  score?: number;
  maxPoints?: number;
  outcomeMediaUrl?: string | null;
  consequence: string | null;
  consequenceAr: string | null;
  explanation?: string | null;
  explanationAr?: string | null;
  nextStageKey: string | null;
  advanced?: boolean;
}

interface AnswerResponse {
  completed: boolean;
  feedback: Feedback | null;
  resultId: string | null;
  state: RunnerState;
}

// ── Runner ────────────────────────────────────────────────────────────────

export function Runner({
  attemptId,
  initial,
  publicToken,
  apiBase,
  resultHref,
  exitHref,
}: {
  attemptId: string;
  initial: RunnerState;
  publicToken?: string;
  /** Overrides for the fixed public /simulate route (no token in the URL). */
  apiBase?: string;
  resultHref?: string;
  exitHref?: string;
}) {
  const { t, isAr } = useI18n();
  const router = useRouter();
  const attemptApi =
    apiBase ??
    (publicToken
      ? `/api/public/t/${publicToken}`
      : `/api/simulations/attempts/${attemptId}`);
  const resultPath =
    resultHref ?? (publicToken ? `/t/${publicToken}/result` : `/simulations/results/${attemptId}`);
  const exitPath = exitHref ?? (publicToken ? `/t/${publicToken}` : "/simulations");

  const [state, setState] = useState<RunnerState>(initial);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Do not initialise this from Date.now(): SSR and the browser may render one
  // second apart and cause a hydration mismatch in the live countdown.
  const [now, setNow] = useState<number | null>(null);

  const submittedRef = useRef(false);
  const busyRef = useRef(false);
  const stage = state.stage;
  const question = stage?.isDecision ? stage.questions[0] : null;
  const multi = question?.type === "MULTIPLE_CHOICE";

  // Reset the selection whenever the stage changes.
  useEffect(() => {
    setSelected([]);
  }, [state.stage?.key]);

  // Local clock for the countdown. Initialisation is deferred to the browser
  // mount, while the server always renders the stable placeholder "—".
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const secondsLeft = useMemo(() => {
    if (!state.attempt.deadline || now === null) return null;
    const deadline = new Date(state.attempt.deadline).getTime();
    return Math.max(0, Math.round((deadline - now) / 1000));
  }, [state.attempt.deadline, now]);

  const finish = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    try {
      await api.post(`${attemptApi}/submit`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status !== 409) setError(cause.message);
    } finally {
      router.push(resultPath);
      router.refresh();
    }
  }, [attemptApi, resultPath, router]);

  // Time limit reached: close the attempt server-side and show the report.
  useEffect(() => {
    if (secondsLeft === 0 && state.attempt.status === "IN_PROGRESS" && !submittedRef.current) {
      void finish();
    }
  }, [secondsLeft, state.attempt.status, finish]);

  async function advance() {
    if (!stage || busyRef.current) return;
    if (stage.isDecision && !question) {
      setError(t("This stage has no active question.", "لا يوجد سؤال نشط في هذه المرحلة."));
      return;
    }
    if (stage.isDecision && selected.length === 0) {
      setError(t("Choose an answer before continuing.", "اختر إجابة قبل المتابعة."));
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const response = await api.post<AnswerResponse>(`${attemptApi}/answer`, {
        questionId: question?.id,
        answerIds: selected,
        advance: !stage.isDecision,
      });

      if (response.completed) {
        router.push(resultPath);
        router.refresh();
        return;
      }
      // Narrative stages have no decision to review; move straight to the next
      // scene. Only a recorded decision (or its consequence) gets a feedback
      // panel.
      if (stage.isDecision) setFeedback(response.feedback);
      setState(response.state);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Something went wrong.", "حدث خطأ ما."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function continueToNextStage() {
    setFeedback(null);
    setSelected([]);
    setError(null);
  }

  function toggleAnswer(id: string) {
    setError(null);
    if (multi) {
      setSelected((current) =>
        current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
      );
    } else {
      setSelected([id]);
    }
  }

  const atmosphere = stage?.atmosphere ?? "NONE";
  const sceneImage = stage?.media?.url ?? state.scenario.coverImageUrl ?? null;
  const stageVideo = stage?.media?.type === "VIDEO" ? stage.media.url : null;
  const sceneVideo = stageVideo ?? state.scenario.sceneVideoUrl ?? null;
  const lowTime = secondsLeft !== null && secondsLeft <= 60;
  // Fire intensity rises with progress, wrong/unsafe decisions and time pressure,
  // so the scene visibly escalates stage by stage instead of looping one clip.
  const sceneIntensity = Math.min(
    1,
    0.32 +
      (state.progress.total ? state.progress.visited / state.progress.total : 0) * 0.42 +
      (feedback?.unsafe ? 0.3 : 0) +
      (lowTime ? 0.12 : 0),
  );
  const progressPercent = Math.min(
    100,
    Math.round(((state.progress.visited + (stage ? 1 : 0)) / Math.max(1, state.progress.total)) * 100),
  );

  const scenarioTitle = t(state.scenario.title, state.scenario.titleAr);
  const stageTitle = stage ? t(stage.title, stage.titleAr) : "";
  const narrative = stage ? t(stage.narrative, stage.narrativeAr) : "";

  return (
    <div className="mx-auto max-w-6xl">
      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button
          onClick={() => router.push(exitPath)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          {t("Exit simulation", "الخروج من المحاكاة")}
        </button>
        <span className="hidden text-xs text-slate-600 sm:inline">·</span>
        <span className="hidden text-xs subtle sm:inline">{scenarioTitle}</span>

        <div className="ms-auto flex items-center gap-2">
          <Badge tone={state.attempt.mode === "TRAINING" ? "sky" : "ember"}>
            {state.attempt.mode === "TRAINING"
              ? t("Training mode", "وضع التدريب")
              : t("Assessment", "تقييم")}
          </Badge>
          {state.attempt.preview && <Badge tone="violet">{t("Preview", "معاينة")}</Badge>}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold tabular-nums",
              lowTime
                ? "border-rose/50 bg-rose/10 text-rose"
                : "border-line bg-panel text-slate-200",
            )}
          >
            <Clock className={cn("h-3.5 w-3.5", lowTime && "animate-pulse")} />
            {secondsLeft === null
              ? "—"
              : `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`}
          </span>
        </div>
      </div>

      <div className="mb-3 flex items-center gap-3">
        <span className="text-[11px] font-bold text-ember">
          {t("STAGE", "المرحلة")} {state.progress.current}/{state.progress.total}
        </span>
        <div className="flex-1">
          <ProgressBar value={progressPercent} />
        </div>
        <span className="text-[11px] tabular-nums subtle">{progressPercent}%</span>
      </div>

      {/* ── Scene ───────────────────────────────────────────────────────── */}
      <div className="relative mb-4 aspect-[16/9] max-h-[38vh] w-full overflow-hidden rounded-2xl border border-line bg-[#080d17]">
        <SceneStage
          scene={state.scenario.scene ?? null}
          atmosphere={atmosphere}
          intensity={sceneIntensity}
          image={sceneImage}
          video={sceneVideo}
          audio={stage?.audio?.type === "AUDIO" ? stage.audio.url : null}
          alt={t(stage?.media?.alt ?? "", stage?.media?.altAr ?? "") || stageTitle}
        />
        {feedback?.unsafe && (
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-rose/20 mix-blend-screen animate-pulse" />
        )}

        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-4 sm:p-5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-ember/90">
              {t("Live scene", "المشهد المباشر")} · {stage?.key ?? "—"}
            </p>
            <h2 className="mt-1 text-lg font-bold text-white sm:text-2xl">{stageTitle}</h2>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-2.5 py-1 text-[10px] font-semibold text-slate-200 backdrop-blur">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose" />
            {atmosphere === "NONE" ? t("Scene stable", "المشهد مستقر") : t("Active hazard", "خطر نشط")}
          </span>
        </div>
      </div>

      {/* ── Narrative + decision ────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="panel p-5 lg:col-span-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <Info className="h-3.5 w-3.5 text-sky" />
            {t("What you see", "ما تراه")}
          </div>
          <p className="text-[15px] leading-7 text-slate-200">{narrative}</p>

          <div className="mt-5 rounded-xl border border-line-soft bg-black/20 p-3.5">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {t("Your route", "مسارك")}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {state.path.map((key, index) => (
                <span key={`${key}-${index}`} className="inline-flex items-center gap-1.5">
                  {index > 0 && <ChevronLeft className="h-3 w-3 text-slate-600 rtl:rotate-180" />}
                  <span
                    className={cn(
                      "rounded-md border px-2 py-1 text-[10px] font-bold",
                      key === stage?.key
                        ? "border-ember/50 bg-ember/15 text-ember"
                        : "border-line text-slate-400",
                    )}
                  >
                    {key}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="panel flex flex-col p-5 lg:col-span-2">
          {feedback ? (
            <FeedbackPanel
              feedback={feedback}
              mode={state.attempt.mode}
              onContinue={continueToNextStage}
            />
          ) : !stage ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <CheckCircle2 className="mb-2 h-8 w-8 text-mint" />
              <p className="text-sm font-semibold text-white">
                {t("Simulation complete", "اكتملت المحاكاة")}
              </p>
              <Button className="mt-4" onClick={() => router.push(resultPath)}>
                {t("View report", "عرض التقرير")}
              </Button>
            </div>
          ) : !stage.isDecision ? (
            <>
              <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <Flame className="h-3.5 w-3.5 text-ember" />
                {t("Next step", "الخطوة التالية")}
              </div>
              <p className="text-sm leading-6 subtle">
                {t(
                  "Read the scene, then continue when you are ready.",
                  "اقرأ المشهد، ثم تابع عندما تكون مستعداً.",
                )}
              </p>
              <Button className="mt-auto w-full" onClick={advance} loading={busy}>
                {t("Continue", "متابعة")}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Button>
            </>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <ShieldAlert className="h-3.5 w-3.5 text-ember" />
                  {t("Your decision", "قرارك")}
                </div>
                <Badge tone="slate">{question?.points ?? 0} {t("pts", "نقطة")}</Badge>
              </div>
              <p className="mb-3 text-sm font-semibold leading-6 text-white">
                {question ? t(question.text, question.textAr) : ""}
              </p>
              <div className="space-y-2">
                {question?.answers.map((answer) => {
                  const active = selected.includes(answer.id);
                  return (
                    <button
                      key={answer.id}
                      type="button"
                      onClick={() => toggleAnswer(answer.id)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-start text-[13px] leading-5 transition-colors",
                        active
                          ? "border-ember/70 bg-ember/12 text-white"
                          : "border-line bg-black/20 text-slate-300 hover:border-ember/40 hover:text-white",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-4 w-4 shrink-0 place-items-center border",
                          multi ? "rounded" : "rounded-full",
                          active ? "border-ember bg-ember text-white" : "border-slate-600",
                        )}
                      >
                        {active && <CheckCircle2 className="h-3 w-3" />}
                      </span>
                      <span>{t(answer.text, answer.textAr)}</span>
                    </button>
                  );
                })}
              </div>

              {error && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {error}
                </div>
              )}

              <Button className="mt-4 w-full" onClick={advance} loading={busy} disabled={selected.length === 0}>
                {t("Confirm decision", "تأكيد القرار")}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Button>
              <button
                onClick={() => void finish()}
                className="mt-2 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-300"
              >
                <SkipForward className="h-3 w-3" />
                {t("End attempt and see result", "إنهاء المحاولة وعرض النتيجة")}
              </button>
            </>
          )}
        </div>
      </div>

      {state.attempt.preview && (
        <div className="mt-4 rounded-xl border border-violet-400/30 bg-violet-400/10 px-4 py-3 text-xs text-violet-200">
          {t(
            "Preview mode: this run is not counted as a trainee attempt and is never shown in results.",
            "وضع المعاينة: هذه المحاولة لا تُحتسب للمتدرب ولا تظهر في النتائج.",
          )}
        </div>
      )}
    </div>
  );
}

// ── Feedback ──────────────────────────────────────────────────────────────

function FeedbackPanel({
  feedback,
  mode,
  onContinue,
}: {
  feedback: Feedback;
  mode: "TRAINING" | "ASSESSMENT";
  onContinue: () => void;
}) {
  const { t } = useI18n();
  const graded = mode === "TRAINING" && typeof feedback.correct === "boolean";
  const good = graded ? feedback.correct : !feedback.unsafe;
  const consequence = t(feedback.consequence ?? "", feedback.consequenceAr ?? "");
  const explanation = t(feedback.explanation ?? "", feedback.explanationAr ?? "");

  return (
    <div className="flex flex-1 flex-col enter">
      <div
        className={cn(
          "mb-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold",
          good
            ? "border-mint/40 bg-mint/10 text-mint"
            : "border-rose/40 bg-rose/10 text-rose",
        )}
      >
        {good ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
        {graded
          ? feedback.correct
            ? t("Correct decision", "قرار صحيح")
            : t("Incorrect decision", "قرار غير صحيح")
          : feedback.unsafe
            ? t("Unsafe decision", "قرار غير آمن")
            : t("Decision recorded", "تم تسجيل القرار")}
        {feedback.isCritical && (
          <span className="ms-auto rounded border border-rose/50 px-1.5 py-0.5 text-[9px] font-bold uppercase">
            {t("Critical", "حرج")}
          </span>
        )}
      </div>

      {consequence && (
        <p className="text-[13px] leading-6 text-slate-200">{consequence}</p>
      )}

      {explanation && (
        <div className="mt-3 rounded-xl border border-sky/25 bg-sky/8 px-3 py-2 text-xs leading-5 text-sky">
          {explanation}
        </div>
      )}

      {graded && (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-line-soft bg-black/20 px-3 py-2 text-xs">
          <span className="subtle">{t("Points", "النقاط")}</span>
          <span className="font-bold tabular-nums text-white">
            {feedback.score} / {feedback.maxPoints}
          </span>
        </div>
      )}

      {feedback.critical && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose/35 bg-rose/10 px-3 py-2 text-[11px] leading-5 text-rose">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t(
            "This is a critical safety error. It automatically fails the practical assessment.",
            "هذا خطأ سلامة حرج. يؤدي تلقائياً إلى الرسوب في التقييم العملي.",
          )}
        </div>
      )}

      {feedback.outcomeMediaUrl && (
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-black/30">
          <video
            src={feedback.outcomeMediaUrl}
            className="h-40 w-full object-cover"
            autoPlay
            muted
            loop
            playsInline
            controls
          />
          <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {t("Outcome scene", "مشهد النتيجة")}
          </p>
        </div>
      )}

      <Button className="mt-auto w-full" onClick={onContinue}>
        {t("Continue", "متابعة")}
        <ArrowRight className="h-4 w-4 rtl:rotate-180" />
      </Button>
    </div>
  );
}
