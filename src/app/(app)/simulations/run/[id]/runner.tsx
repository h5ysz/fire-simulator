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
  Glasses,
  Info,
  Minimize2,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { ProgressBar } from "@/components/bits";
import { SceneStage } from "@/components/scene/scene-stage";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { getSim3dRoom } from "@/components/sim3d/room-config";
import { Sim3dRunner } from "@/components/sim3d/sim3d-runner";

// ── Types (mirror the server payloads). isCorrect is sent only for staff
//    previews and finished attempts; real trainees never receive it. ────────

interface AnswerOption {
  id: string;
  text: string;
  textAr: string;
  order: number;
  isCorrect?: boolean;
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
  /** Live room-wide sound policy controlled from administration. */
  roomSoundEnabled?: boolean;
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
  outcomeMediaType?: string | null;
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

interface RunnerProps {
  attemptId: string;
  initial: RunnerState;
  publicToken?: string;
  /** Overrides for the fixed public /simulate route (no token in the URL). */
  apiBase?: string;
  resultHref?: string;
  exitHref?: string;
}

/**
 * Implemented 3D rooms (kitchen first) run the interactive simulator in
 * assessment mode; every other scenario keeps the legacy stage/question
 * flow exactly as before.
 */
export function Runner(props: RunnerProps) {
  const room = getSim3dRoom(props.initial.scenario.code);
  if (room?.implemented) {
    const attemptApi =
      props.apiBase ??
      (props.publicToken
        ? `/api/public/t/${props.publicToken}`
        : `/api/simulations/attempts/${props.attemptId}`);
    const resultPath =
      props.resultHref ??
      (props.publicToken
        ? `/t/${props.publicToken}/result`
        : `/simulations/results/${props.attemptId}`);
    return (
      <Sim3dRunner
        scenarioCode={props.initial.scenario.code}
        attemptApi={attemptApi}
        resultPath={resultPath}
        exitPath={
          props.exitHref ?? (props.publicToken ? `/t/${props.publicToken}` : "/simulations")
        }
        preview={props.initial.attempt.preview}
      />
    );
  }
  return <LegacyRunner {...props} />;
}

function LegacyRunner({
  attemptId,
  initial,
  publicToken,
  apiBase,
  resultHref,
  exitHref,
}: RunnerProps) {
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
  const [feedbackScene, setFeedbackScene] = useState<Stage | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Do not initialise this from Date.now(): SSR and the browser may render one
  // second apart and cause a hydration mismatch in the live countdown.
  const [now, setNow] = useState<number | null>(null);
  // The trainee must deliberately trigger the alarm from the scene.
  const [personalMuted, setPersonalMuted] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const orientationOrigin = useRef<{ gamma: number; beta: number } | null>(null);

  const submittedRef = useRef(false);
  const busyRef = useRef(false);
  const stage = state.stage;
  const roomSoundEnabled = state.roomSoundEnabled !== false;
  const sceneAudioEnabled = roomSoundEnabled && !personalMuted;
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

  // Poll only the live mute policy, so an admin can mute an active room without
  // replacing the trainee's current stage or answer selection.
  useEffect(() => {
    let active = true;
    const refreshRoomAudio = async () => {
      try {
        const live = await api.get<RunnerState>(`${attemptApi}/state`);
        if (!active || live.roomSoundEnabled === undefined) return;
        setState((current) => current.roomSoundEnabled === live.roomSoundEnabled
          ? current
          : { ...current, roomSoundEnabled: live.roomSoundEnabled });
      } catch {
        // A transient refresh failure must not interrupt the active attempt.
      }
    };
    const timer = window.setInterval(() => void refreshRoomAudio(), 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [attemptApi]);

  useEffect(() => {
    if (!roomSoundEnabled) setPersonalMuted(true);
  }, [roomSoundEnabled]);

  // Mobile browsers often block autoplay until a tap. If that happens, switch
  // the visible control to “Enable audio” so one tap starts it reliably.
  useEffect(() => {
    const audio = document.querySelector<HTMLAudioElement>("[data-simulation-audio]");
    if (!audio) return;
    if (!roomSoundEnabled || personalMuted) {
      audio.muted = true;
      audio.pause();
      audio.currentTime = 0;
      return;
    }
    audio.muted = false;
    // Start every scene quietly, then ease the ambience up over time. This avoids
    // startling trainees on phones when a clip or a new stage begins.
    const fadeDurationMs = 5_000;
    const targetVolume = 0.42;
    const startedAt = performance.now();
    audio.volume = 0.035;
    let frame = 0;
    const rampVolume = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / fadeDurationMs);
      // Ease-in: a slow opening followed by a gentle rise to a comfortable level.
      const eased = progress * progress * (3 - 2 * progress);
      audio.volume = 0.035 + (targetVolume - 0.035) * eased;
      if (progress < 1) frame = window.requestAnimationFrame(rampVolume);
    };
    frame = window.requestAnimationFrame(rampVolume);
    void audio.play().catch(() => {
      window.cancelAnimationFrame(frame);
      audio.muted = true;
      setPersonalMuted(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [personalMuted, roomSoundEnabled, stage?.audio?.url, immersive]);

  useEffect(() => {
    if (!immersive) {
      orientationOrigin.current = null;
      setLook({ x: 0, y: 0 });
      return;
    }
    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma === null || event.beta === null) return;
      if (!orientationOrigin.current) {
        orientationOrigin.current = { gamma: event.gamma, beta: event.beta };
        return;
      }
      const origin = orientationOrigin.current;
      setLook({
        x: Math.max(-20, Math.min(20, (event.gamma - origin.gamma) * 0.85)),
        y: Math.max(-14, Math.min(14, (event.beta - origin.beta) * 0.72)),
      });
    };
    window.addEventListener("deviceorientation", onOrientation);
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setImmersive(false);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.body.style.overflow = priorOverflow;
    };
  }, [immersive]);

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
      if (stage.isDecision) {
        setFeedback(response.feedback);
        setFeedbackScene(stage);
      } else {
        setFeedbackScene(null);
      }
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
    setFeedbackScene(null);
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

  function toggleSceneAudio() {
    if (!roomSoundEnabled) return;
    const audio = document.querySelector<HTMLAudioElement>("[data-simulation-audio]");
    const nextMuted = !personalMuted;
    if (audio) {
      audio.muted = nextMuted;
      if (!nextMuted) {
        audio.currentTime = 0;
        void audio.play().catch(() => setError(t(
          "Tap again to enable sound on this device.",
          "اضغط مرة أخرى لتفعيل الصوت على هذا الجهاز.",
        )));
      }
    }
    setPersonalMuted(nextMuted);
  }

  async function toggleImmersive() {
    if (immersive) {
      setImmersive(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      return;
    }
    // iOS requires sensor permission to be requested directly from a tap.
    const orientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (orientation.requestPermission) {
      try {
        await orientation.requestPermission();
      } catch {
        // Full-screen scene movement still works with pointer look if sensor access is denied.
      }
    }
    setImmersive(true);
    void document.documentElement.requestFullscreen?.().catch(() => {});
  }

  const visualStage = feedbackScene ?? stage;
  const incidentSlug: Record<string, string> = {
    WAREHOUSE_FIRE: "warehouse",
    KITCHEN_OIL_FIRE: "kitchen",
    GASOLINE_FIRE: "gas-station",
    WOODEN_ROOM_FIRE: "wooden-room",
    ELECTRICAL_TRANSFORMER_FIRE: "transformer",
    ELECTRICAL_PANEL_FIRE: "electrical-panel",
    INDUSTRIAL_EQUIPMENT_FIRE: "industrial",
  };
  const riskRoute = state.path.some((key) => key === "RISK_PATH" || key === "RISK_END");
  const incidentPhase = !visualStage?.key
    ? null
    : ["SAFE_END", "DEBRIEF"].includes(visualStage.key)
      ? "controlled"
      : ["RISK_PATH", "RISK_END"].includes(visualStage.key) || ((visualStage.key === "ACTION_2" || visualStage.key === "EXTINGUISHER") && riskRoute)
        ? "escalate"
        : visualStage.key === "FINAL_CHECK" && riskRoute
          ? "escalate"
          : "observe";
  const slug = incidentSlug[state.scenario.code];
  const stageMedia = visualStage?.media?.url.includes("/media/incident-scenes/") && slug && incidentPhase
    ? { ...visualStage.media, url: `/media/incident-scenes/${slug}-${incidentPhase}.mp4` }
    : visualStage?.media;
  // The two boxes below are questions, not answers/hints, so every trainee
  // sees them — including public /simulate assessment runs, not only staff
  // previews and training mode. No correct answer is shipped to the browser.
  // Hide extinguisher answer only during the extinguisher question (so the trainee is tested).
  // Before seeding/adopting the new EXTINGUISHER stage, behavior stays as before.
  const hasExtinguisherQuestion = stage?.key === "EXTINGUISHER";
  const atmosphere = visualStage?.atmosphere ?? "NONE";
  // While answer feedback is open, show the chosen answer's consequence media.
  // After the trainee continues, the next authored stage media takes over.
  const outcomeMediaUrl = feedback?.outcomeMediaUrl ?? null;
  const outcomeIsVideo = feedback?.outcomeMediaType === "VIDEO";
  const sceneImage = outcomeMediaUrl && !outcomeIsVideo
    ? outcomeMediaUrl
    : stageMedia?.type !== "VIDEO"
      ? stageMedia?.url ?? state.scenario.coverImageUrl ?? null
      : state.scenario.coverImageUrl ?? null;
  const sceneVideo = outcomeMediaUrl
    ? outcomeIsVideo ? outcomeMediaUrl : null
    : stageMedia
      ? stageMedia.type === "VIDEO" ? stageMedia.url : null
      : state.scenario.sceneVideoUrl ?? null;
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
  const visualStageTitle = visualStage ? t(visualStage.title, visualStage.titleAr) : "";
  const narrative = stage ? t(stage.narrative, stage.narrativeAr) : "";

  return (
    <>
    <div className={cn("mx-auto max-w-6xl", immersive && "hidden")}>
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
          <button type="button" onClick={() => void toggleImmersive()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-ember/45 bg-ember/10 px-3 text-xs font-bold text-amber transition hover:bg-ember/20">
            <Glasses className="h-4 w-4" />{t("Immersive view", "عرض غامر")}
          </button>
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
          audio={!immersive && stage?.audio?.type === "AUDIO" ? stage.audio.url : null}
          audioEnabled={sceneAudioEnabled}
          alt={t(stage?.media?.alt ?? "", stage?.media?.altAr ?? "") || stageTitle}
        />
        {stage?.audio?.type === "AUDIO" && (
          <button
            type="button"
            onClick={toggleSceneAudio}
            disabled={!roomSoundEnabled}
            aria-pressed={!sceneAudioEnabled}
            aria-label={!roomSoundEnabled
              ? t("Audio muted by the administrator", "الصوت مكتوم من الإدارة")
              : sceneAudioEnabled ? t("Stop the alarm", "إيقاف جرس الإنذار") : t("Activate the alarm", "تشغيل جرس الإنذار")}
            className="dark-scene-ui absolute end-3 top-3 z-20 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-black/70 px-3 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:border-ember/60 hover:bg-black/85 disabled:cursor-not-allowed disabled:opacity-85 sm:end-4 sm:top-4 sm:min-h-10"
          >
            {sceneAudioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-amber" />}
            <span>{!roomSoundEnabled
              ? t("Muted by admin", "مكتوم من الإدارة")
              : sceneAudioEnabled ? t("Stop alarm", "إيقاف الإنذار") : t("Activate alarm", "تشغيل الإنذار")}</span>
          </button>
        )}
        {feedback?.unsafe && (
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-rose/20 mix-blend-screen animate-pulse" />
        )}

        <div className="dark-scene-ui absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-4 sm:p-5">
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

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-ember/25 bg-ember/5 p-3.5">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ember">{t("Required procedure", "الإجراء المتبع")}</p>
              <p className="text-xs leading-5 text-slate-200">{t("What is the correct procedure in this situation? Select your answer from the scenario question.", "ما هو الإجراء المتبع في هذا الموقف؟ اختر إجابتك من سؤال السيناريو.")}</p>
            </div>
            <div className="rounded-xl border border-sky/25 bg-sky/5 p-3.5">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-sky">{t("Extinguisher / response", "الطفاية / الاستجابة")}</p>
              <p className="text-xs leading-5 text-slate-200">{t("Which extinguisher should be used here?", "ما نوع الطفاية المستخدمة هنا؟")}</p>
            </div>
          </div>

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
                  const showKey = Boolean(state.attempt.preview && answer.isCorrect);
                  return (
                    <button
                      key={answer.id}
                      type="button"
                      onClick={() => toggleAnswer(answer.id)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-start text-[13px] leading-5 transition-colors",
                        showKey
                          ? "border-mint/70 bg-mint/10 text-white"
                          : active
                            ? "border-ember/70 bg-ember/12 text-white"
                            : "border-line bg-black/20 text-slate-300 hover:border-ember/40 hover:text-white",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-4 w-4 shrink-0 place-items-center border",
                          multi ? "rounded" : "rounded-full",
                          showKey
                            ? "border-mint bg-mint text-[#04140d]"
                            : active
                              ? "border-ember bg-ember text-white"
                              : "border-slate-600",
                        )}
                      >
                        {(showKey || active) && <CheckCircle2 className="h-3 w-3" />}
                      </span>
                      <span className="flex-1">{t(answer.text, answer.textAr)}</span>
                      {showKey && (
                        <span className="shrink-0 rounded-full border border-mint/40 bg-mint/10 px-2 py-0.5 text-[10px] font-bold text-mint">
                          {t("Correct answer", "الإجابة الصحيحة")}
                        </span>
                      )}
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
    {immersive && stage && (
      <SceneStage
        scene={state.scenario.scene ?? null}
        atmosphere={atmosphere}
        intensity={sceneIntensity}
        image={sceneImage}
        video={sceneVideo}
        audio={stage.audio?.type === "AUDIO" ? stage.audio.url : null}
        audioEnabled={sceneAudioEnabled}
        immersive
        lookX={look.x}
        lookY={look.y}
        onLookChange={setLook}
        alt={stageTitle}
      >
        <div className="dark-scene-ui absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/75 to-transparent p-4 sm:p-6">
          <div className="flex items-center gap-2 text-white">
            <span className="rounded-full border border-rose/50 bg-rose/15 px-2 py-1 text-[10px] font-black tracking-widest text-rose">LIVE</span>
            <span className="text-sm font-bold sm:text-base">{visualStageTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            {stage.audio?.type === "AUDIO" && (
              <button type="button" onClick={toggleSceneAudio} disabled={!roomSoundEnabled} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/20 bg-black/60 px-3 text-xs font-bold text-white backdrop-blur">
                {sceneAudioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                {sceneAudioEnabled ? t("Stop alarm", "إيقاف الإنذار") : t("Activate alarm", "تشغيل الإنذار")}
              </button>
            )}
            <button type="button" onClick={() => void toggleImmersive()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/20 bg-black/60 px-3 text-xs font-bold text-white backdrop-blur">
              <Minimize2 className="h-4 w-4" />{t("Exit immersive view", "إنهاء العرض الغامر")}
            </button>
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-12 sm:p-8 sm:pt-16">
          <div className="dark-scene-ui max-h-[38dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-[#080c13]/70 p-4 text-white shadow-2xl backdrop-blur-lg sm:p-6">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-amber">{t("On-scene action", "إجراء في موقع الحريق")}</p>
            <p className="mb-4 text-sm leading-6 text-slate-200 sm:text-base">{narrative}</p>
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-amber/25 bg-amber/5 p-3">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-amber">{t("Required procedure", "الإجراء المتبع")}</p>
                <p className="text-xs leading-5 text-slate-200">{t("What is the correct procedure in this situation? Select your answer from the scenario question.", "ما هو الإجراء المتبع في هذا الموقف؟ اختر إجابتك من سؤال السيناريو.")}</p>
              </div>
              <div className="rounded-xl border border-sky/25 bg-sky/5 p-3">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-sky">{t("Extinguisher / response", "الطفاية / الاستجابة")}</p>
                <p className="text-xs leading-5 text-slate-200">{t("Which extinguisher should be used here?", "ما نوع الطفاية المستخدمة هنا؟")}</p>
              </div>
            </div>
            {feedback ? (
              <FeedbackPanel feedback={feedback} mode={state.attempt.mode} onContinue={continueToNextStage} />
            ) : stage.isDecision ? (
              <div className="space-y-3">
                <p className="text-sm font-bold sm:text-base">{question ? t(question.text, question.textAr) : ""}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {question?.answers.map((answer) => {
                    const active = selected.includes(answer.id);
                    const showKey = Boolean(state.attempt.preview && answer.isCorrect);
                    return (
                      <button
                        key={answer.id}
                        type="button"
                        onClick={() => toggleAnswer(answer.id)}
                        className={cn(
                          "rounded-xl border p-3 text-start text-sm leading-5 transition",
                          showKey
                            ? "border-mint/70 bg-mint/10 text-white"
                            : active
                              ? "border-amber bg-amber/15 text-white"
                              : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          {showKey && <CheckCircle2 className="h-4 w-4 shrink-0 text-mint" />}
                          <span>{t(answer.text, answer.textAr)}</span>
                        </span>
                        {showKey && (
                          <span className="mt-1 block text-[10px] font-bold text-mint">{t("Correct answer", "الإجابة الصحيحة")}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {error && <p role="alert" className="text-xs text-rose">{error}</p>}
                <Button className="w-full" onClick={advance} loading={busy} disabled={selected.length === 0}>{t("Confirm decision", "تأكيد القرار")}<ArrowRight className="h-4 w-4 rtl:rotate-180" /></Button>
              </div>
            ) : (
              <Button className="w-full" onClick={advance} loading={busy}>{t("Continue", "متابعة")}<ArrowRight className="h-4 w-4 rtl:rotate-180" /></Button>
            )}
          </div>
        </div>
      </SceneStage>
    )}
    </>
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
