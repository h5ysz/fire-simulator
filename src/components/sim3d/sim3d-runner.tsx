"use client";

// Trainee-side wrapper around the 3D simulator. One attempt, strictly:
// the ENTRY CARD mounts first and claims nothing — reading the guide,
// listening to the welcome voice, exiting or refreshing before Start
// burns no attempt (mount only peeks at server state). Pressing
// «بدء الاختبار / Start test» claims the start server-side exactly
// once (POST sim3d-start; fire via onBeforeStart, driving via a
// postMessage handshake) and the mission deadline runs from that
// press. A refresh AFTER Start, reopen or second tab finds the start
// already claimed and gets a final screen with only an
// «إنهاء الاختبار / End test» action — never a fresh scene. If the
// claim request itself fails (network), the run does not start until
// the claim succeeds, so a failed claim cannot be bypassed. On finish
// only the event log + endedBy are posted; the server re-scores it.
// Staff preview attempts peek only (welcome-voice toggle included),
// may restart, record nothing.
//
// Questions transition: when post-simulator questions are enabled the
// simulator result is NOT the end of the test. The runner keeps the
// result screen mounted and overlays a prominent
// «متابعة إلى الأسئلة / Continue to questions» step; the simulator's
// Exit routes to the questions too — it can never bypass unanswered
// questions or lose the attempt (a refresh returns to the questions,
// server-side pending state). Only answering ALL questions and
// pressing «إرسال الإجابات / Submit answers» finalizes the attempt.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { Simulator3DLoader, type Simulator3DFinishPayload } from "./simulator-loader";

type Phase = "checking" | "entry" | "claim_failed" | "already_started" | "playing" | "questions";
type SubmitState = "playing" | "submitting" | "failed" | "done" | "questions_ready";

interface PublicQuestion {
  id: string;
  textEn: string;
  textAr: string;
  options: Array<{ id: string; en: string; ar: string }>;
  points?: number;
  imageUrl?: string | null;
}

type GradingMode = "graded" | "training";

interface StartClaimResponse {
  claimed: boolean;
  /** Peek result: still at the free entry card, nothing claimed. */
  entry?: boolean;
  alreadyStarted?: boolean;
  alreadyFinished?: boolean;
  preview?: boolean;
  questionsPending?: boolean;
  /** Questions will follow the simulator (toggle/weight at claim). */
  questionsExpected?: boolean;
  questions?: PublicQuestion[];
  gradingMode?: GradingMode;
  simulatorWeightPercent?: number;
  welcomeVoiceEnabled?: boolean;
}

interface SubmitResponse {
  questionsRequired?: boolean;
  questions?: PublicQuestion[];
  gradingMode?: GradingMode;
  simulatorWeightPercent?: number;
}

export function Sim3dRunner({
  scenarioCode,
  attemptApi,
  resultPath,
  exitPath = "/simulations",
  preview,
}: {
  scenarioCode: string;
  /** e.g. /api/public/t/<token> — start/submit go to `${attemptApi}/sim3d-*`. */
  attemptApi: string;
  resultPath: string;
  /** Where Exit goes before the attempt finishes (intro screen). */
  exitPath?: string;
  /** Staff preview attempt: restart allowed in-simulator, nothing recorded. */
  preview: boolean;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [submitState, setSubmitState] = useState<SubmitState>("playing");
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [questionsBusy, setQuestionsBusy] = useState(false);
  const [gradingMode, setGradingMode] = useState<GradingMode>("graded");
  const [simulatorWeight, setSimulatorWeight] = useState(70);
  const [questionsExpected, setQuestionsExpected] = useState(false);
  const [welcomeVoiceEnabled, setWelcomeVoiceEnabled] = useState(true);
  const [questionsReady, setQuestionsReady] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set());
  const payloadRef = useRef<Pick<Simulator3DFinishPayload, "events" | "endedBy"> | null>(null);
  const inFlightRef = useRef(false);
  // Exit pressed while the result is still saving: remember it, so the
  // save completing moves straight on (questions or report) instead
  // of leaving the trainee pressing a dead Exit on the result screen.
  const exitRequestedRef = useRef(false);
  const claimStartedRef = useRef(false);
  const claimedRef = useRef(false);
  const claimInFlightRef = useRef(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const applyStartResponse = useCallback((result: StartClaimResponse) => {
    if (result.gradingMode) setGradingMode(result.gradingMode);
    if (typeof result.simulatorWeightPercent === "number") {
      setSimulatorWeight(result.simulatorWeightPercent);
    }
    if (typeof result.welcomeVoiceEnabled === "boolean") {
      setWelcomeVoiceEnabled(result.welcomeVoiceEnabled);
    }
    if (typeof result.questionsExpected === "boolean") {
      setQuestionsExpected(result.questionsExpected);
    }
  }, []);

  // Entry-card mount: peek only — writes nothing, burns nothing.
  const peek = useCallback(async () => {
    setPhase("checking");
    setError(null);
    try {
      const result = await api.post<StartClaimResponse>(`${attemptApi}/sim3d-start`, { peek: true });
      applyStartResponse(result);
      if (result.questionsPending && result.questions) {
        // Refresh during questions: back to questions, never the scene.
        setQuestions(result.questions);
        setPhase("questions");
      } else if (result.entry || result.preview) {
        setPhase("entry");
      } else if (result.alreadyFinished) {
        setSubmitState("done");
        router.push(resultPath);
        router.refresh();
      } else {
        setPhase("already_started");
      }
    } catch (cause) {
      // Could not even check state: show retry. The attempt has NOT
      // started and nothing was claimed.
      setPhase("claim_failed");
      setError(cause instanceof Error ? cause.message : null);
    }
  }, [attemptApi, resultPath, router, applyStartResponse]);

  // The Start press: claim exactly once. Returns true only when the
  // run may begin (already claimed by this mount counts). On failure
  // the entry card stays up with a bilingual retry note — pressing
  // Start again retries the claim, still before any scene starts.
  const claim = useCallback(async (): Promise<boolean> => {
    if (preview || claimedRef.current) return true;
    if (claimInFlightRef.current) return false;
    claimInFlightRef.current = true;
    setClaimError(null);
    try {
      const result = await api.post<StartClaimResponse>(`${attemptApi}/sim3d-start`, {});
      applyStartResponse(result);
      if (result.claimed) {
        claimedRef.current = true;
        setPhase("playing");
        return true;
      }
      if (result.questionsPending && result.questions) {
        setQuestions(result.questions);
        setPhase("questions");
      } else if (result.alreadyFinished) {
        setSubmitState("done");
        router.push(resultPath);
        router.refresh();
      } else {
        setPhase("already_started");
      }
      return false;
    } catch (cause) {
      setClaimError(cause instanceof Error ? cause.message : null);
      return false;
    } finally {
      claimInFlightRef.current = false;
    }
  }, [attemptApi, preview, resultPath, router, applyStartResponse]);

  useEffect(() => {
    if (claimStartedRef.current) return;
    claimStartedRef.current = true;
    void peek();
  }, [peek]);

  const submit = useCallback(async (fromSimulator = false) => {
    const payload = payloadRef.current;
    if (!payload || inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitState("submitting");
    setError(null);
    try {
      const result = await api.post<SubmitResponse>(`${attemptApi}/sim3d-submit`, {
        events: payload.events,
        endedBy: payload.endedBy,
      });
      if (result.questionsRequired && result.questions) {
        if (result.gradingMode) setGradingMode(result.gradingMode);
        if (typeof result.simulatorWeightPercent === "number") {
          setSimulatorWeight(result.simulatorWeightPercent);
        }
        setQuestions(result.questions);
        setQuestionsExpected(true);
        if (fromSimulator && exitRequestedRef.current) {
          // Exit was already pressed while saving: honour it now by
          // going straight to the questions — never past them.
          exitRequestedRef.current = false;
          setQuestionsReady(false);
          setSubmitState("playing");
          setPhase("questions");
        } else if (fromSimulator) {
          // Keep the simulator result screen mounted and overlay the
          // clear next step (see below) — never yank the trainee
          // straight into questions, and never let Exit end the test
          // before they are answered and submitted.
          setQuestionsReady(true);
          setSubmitState("questions_ready");
        } else {
          setSubmitState("playing");
          setPhase("questions");
        }
        return;
      }
      setSubmitState("done");
      router.push(resultPath);
      router.refresh();
    } catch (cause) {
      // A 409 here means the result is already stored (e.g. an earlier
      // submit actually landed) — go to the report, do not re-test.
      if (cause instanceof ApiError && cause.status === 409) {
        setSubmitState("done");
        router.push(resultPath);
        router.refresh();
        return;
      }
      setSubmitState("failed");
      setError(cause instanceof Error ? cause.message : null);
    } finally {
      inFlightRef.current = false;
    }
  }, [attemptApi, resultPath, router]);

  // Result-screen Exit, shared by the fire rooms and the driving
  // iframe. Exit must always visibly leave the result: before
  // finishing (intro screen) there is no result to submit — go
  // straight to the exit destination. After finishing, exit never
  // loses the result and never bypasses unanswered questions: it
  // routes to the questions step, or (re)sends the result whose
  // success navigates to the report. Pressed while the save is in
  // flight, it is remembered and honoured the moment saving ends.
  const handleExitRequest = useCallback(() => {
    if (questionsReady) {
      setQuestionsReady(false);
      setSubmitState("playing");
      setPhase("questions");
    } else if (!payloadRef.current) {
      router.push(exitPath);
      router.refresh();
    } else if (submitState === "done") {
      router.push(resultPath);
      router.refresh();
    } else if (inFlightRef.current) {
      exitRequestedRef.current = true;
    } else {
      exitRequestedRef.current = true;
      void submit(true);
    }
  }, [questionsReady, submitState, submit, router, exitPath, resultPath]);

  // Defensive Driving: exact port of the approved in-chat simulator
  // (public/driving-simulator.html) in an iframe; it posts its
  // deduction log back and the server re-scores it like every room.
  const isDriving = scenarioCode === "DEFENSIVE_DRIVING";
  useEffect(() => {
    if (!isDriving) return;
    const handler = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        kind?: string;
        elapsed?: number;
        deductions?: Array<{ pts: number; ar: string; en: string }>;
        evidence?: { movedOff?: boolean; distance?: number; parkedSecure?: boolean };
      } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "gcc-driving-exit") {
        handleExitRequest();
        return;
      }
      if (data.type === "gcc-driving-start-request") {
        // Driving Start press: claim first, then let the iframe begin.
        void claim().then((granted) => {
          iframeRef.current?.contentWindow?.postMessage(
            { type: granted ? "gcc-driving-start-granted" : "gcc-driving-start-denied" },
            window.location.origin,
          );
        });
        return;
      }
      if (data.type !== "gcc-driving-finish" || preview) return;
      if (payloadRef.current) return;
      const elapsed = Math.min(420, Math.max(0, Math.round(data.elapsed ?? 0)));
      const endedBy =
        data.kind === "arrived"
          ? "mission_complete"
          : data.kind === "withdrawn"
            ? "withdrawn"
            : data.kind === "timeout"
              ? "timeout"
              : "critical";
      const events = (data.deductions ?? []).map((d, i, all) => ({
        type: "driving_deduction" as const,
        atSeconds: Math.min(elapsed, Math.round(((i + 1) / (all.length + 1)) * elapsed)),
        detail: `${Math.round(d.pts)}|${d.ar}|${d.en}`.slice(0, 500),
      }));
      const evidence = data.evidence ?? {};
      const checkpoint = (detail: string) => ({
        type: "driving_checkpoint" as const,
        atSeconds: elapsed,
        detail,
      });
      if (evidence.movedOff) events.push(checkpoint("moved_off") as never);
      if (Number.isFinite(evidence.distance)) {
        events.push(checkpoint(`distance:${Math.max(0, Math.round(evidence.distance ?? 0))}`) as never);
      }
      if (evidence.parkedSecure) events.push(checkpoint("parked_secure") as never);
      events.push({ type: endedBy as never, atSeconds: elapsed, detail: undefined as never });
      payloadRef.current = { events: events as never, endedBy: endedBy as never };
      void submit(true);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [isDriving, preview, handleExitRequest, submit, claim]);

  const onFinish = useCallback(
    (payload: Simulator3DFinishPayload) => {
      if (preview) return; // staff preview: result shown in-simulator only
      if (payloadRef.current) return; // one submission per mount
      payloadRef.current = payload;
      void submit(true);
    },
    [preview, submit],
  );

  // The already-started attempt closes through the normal submit path
  // with a minimal ended_early log: fire not out, result recorded,
  // link completed. There is no other action on that screen.
  const endAlreadyStarted = useCallback(() => {
    if (payloadRef.current) return;
    payloadRef.current = {
      endedBy: "ended_early",
      events: [{ type: "ended_early", atSeconds: 0 }],
    };
    void submit();
  }, [submit]);

  const submitQuestions = useCallback(async () => {
    if (questionsBusy) return;
    setQuestionsBusy(true);
    setError(null);
    try {
      await api.post(`${attemptApi}/sim3d-questions`, { answers });
      router.push(resultPath);
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        router.push(resultPath);
        router.refresh();
        return;
      }
      setError(cause instanceof Error ? cause.message : null);
      setQuestionsBusy(false);
    }
  }, [answers, attemptApi, questionsBusy, resultPath, router]);

  if (phase === "questions") {
    const answeredCount = questions.filter((q) => answers[q.id]).length;
    const allAnswered = answeredCount === questions.length;
    return (
      // dark-scene-ui: this panel is intentionally near-black, so its
      // text-white must stay white — the light brand theme otherwise
      // remaps text-white to burgundy-deep (unreadable on black).
      <div className="dark-scene-ui flex justify-center p-4">
        <div className="w-full max-w-2xl border border-white/[.28] bg-[rgba(12,11,13,.94)] px-6 py-6 text-white shadow-[0_24px_70px_rgba(0,0,0,.7)]">
          <p className="text-center text-[13px] font-black tracking-wide text-[#ffd9a0]">
            {t("Step 2 of 2 — after the simulator", "الخطوة 2 من 2 — بعد المحاكي")}
          </p>
          <h2 className="text-center text-[clamp(24px,5.5vw,32px)] font-black">
            {t("Knowledge questions", "الأسئلة المعرفية")}
          </h2>
          <p className="mx-auto mb-5 mt-1 max-w-[52ch] text-center text-[15px] leading-[1.8] text-[#d8d3cc]">
            {gradingMode === "training"
              ? t(
                  "Training review — answer all questions, then submit. This does not affect any grade; you can train again afterwards.",
                  "مراجعة تدريبية — أجب عن كل الأسئلة ثم سلّم. لا يؤثر هذا على أي درجة، ويمكنك التدرب مرة أخرى بعدها.",
                )
              : simulatorWeight === 0
                ? t(
                    "Answer all questions, then submit once. Your final score comes from these questions only — pass/fail is the final combined score (70+).",
                    "أجب عن كل الأسئلة ثم سلّم مرة واحدة. نتيجتك النهائية من هذه الأسئلة فقط — والنجاح/الرسوب بالدرجة النهائية المجموعة (70 فأعلى).",
                  )
                : t(
                    `Answer all questions, then submit once. Final score = ${simulatorWeight}% simulator + ${100 - simulatorWeight}% questions.`,
                    `أجب عن كل الأسئلة ثم سلّم مرة واحدة. النتيجة النهائية = ${simulatorWeight}% محاكي + ${100 - simulatorWeight}% أسئلة.`,
                  )}
          </p>
          <div className="sticky top-2 z-10 mb-4 flex items-center justify-between gap-3 border border-white/[.2] bg-[rgba(12,11,13,.97)] px-3 py-2 text-sm font-extrabold text-[#ffd9a0]">
            <span>{t(`Answered ${answeredCount} of ${questions.length}`, `أجبت عن ${answeredCount} من ${questions.length}`)}</span>
            <span dir="ltr">{answeredCount}/{questions.length}</span>
          </div>
          <div className="space-y-5">
            {questions.map((q, qi) => (
              <fieldset key={q.id} className="border border-white/[.14] bg-white/[.055] p-4">
                <legend className="px-1 text-[15px] font-extrabold leading-[1.7]">
                  {qi + 1}. {t(q.textEn, q.textAr)}
                  {typeof q.points === "number" && (
                    <span className="ms-2 inline-block border border-white/[.25] bg-white/[.06] px-1.5 py-0.5 align-middle text-[11px] font-bold text-[#ffd9a0]">
                      {q.points} {t(q.points === 1 ? "point" : "points", "نقطة")}
                    </span>
                  )}
                </legend>
                {q.imageUrl && (brokenImages.has(q.id) ? (
                  <div className="mt-2 border border-dashed border-white/[.25] bg-white/[.04] px-3 py-4 text-center text-sm font-bold text-[#ffd9a0]" role="img" aria-label={t(`Image for question ${qi + 1} could not load`, `تعذر تحميل صورة السؤال ${qi + 1}`)}>
                    {t("Question image could not load — answer from the question text.", "تعذر تحميل صورة السؤال — أجب من نص السؤال.")}
                  </div>
                ) : (
                  // Question image (https link or uploaded data URL),
                  // above the options, responsive on mobile/desktop.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={q.imageUrl}
                    alt={t(`Image for question ${qi + 1}`, `صورة السؤال ${qi + 1}`)}
                    className="mt-2 max-h-[320px] w-full border border-white/[.14] object-contain"
                    loading="lazy"
                    onError={() => setBrokenImages((prev) => new Set(prev).add(q.id))}
                  />
                ))}
                <div className="mt-2 space-y-2">
                  {q.options.map((option) => (
                    <label
                      key={option.id}
                      className={
                        "flex cursor-pointer items-center gap-2.5 border px-3 py-2.5 text-sm font-bold leading-[1.7] " +
                        (answers[q.id] === option.id
                          ? "border-[#ffb03a] bg-[rgba(255,176,58,.12)] text-[#ffe9c9]"
                          : "border-white/[.2] bg-white/[.04] text-white")
                      }
                    >
                      <input
                        type="radio"
                        name={q.id}
                        value={option.id}
                        checked={answers[q.id] === option.id}
                        onChange={() => setAnswers((a) => ({ ...a, [q.id]: option.id }))}
                        className="accent-[#e63b2e]"
                      />
                      {t(option.en, option.ar)}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <p className="mt-4 text-center text-sm font-extrabold text-[#ffd9a0]" aria-live="polite">
            {t(
              `Answered ${answeredCount} of ${questions.length}`,
              `أجبت عن ${answeredCount} من ${questions.length}`,
            )}
            {!allAnswered &&
              t(
                " — answer every question to enable submit. There is no exit before submitting; refreshing returns you to these questions and your attempt is not lost.",
                " — أجب عن كل الأسئلة لتفعيل الإرسال. لا يوجد خروج قبل الإرسال؛ تحديث الصفحة يعيدك لهذه الأسئلة ولا تضيع محاولتك.",
              )}
          </p>
          {error && <p className="mt-3 text-center text-sm font-bold text-[#ff8a70]">{error}</p>}
          <button
            type="button"
            disabled={!allAnswered || questionsBusy}
            onClick={() => void submitQuestions()}
            className="mt-5 min-h-[58px] w-full bg-[linear-gradient(180deg,#e63b2e,#b3120f)] text-[19px] font-black text-white shadow-[0_12px_28px_rgba(200,30,20,.4)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {questionsBusy
              ? t("Submitting…", "جارٍ الإرسال…")
              : t("Submit answers and finish", "إرسال الإجابات والانتهاء")}
          </button>
        </div>
      </div>
    );
  }

  if (phase !== "playing" && phase !== "entry") {
    return (
      <div className="flex justify-center p-4">
        <div className="panel flex w-full max-w-md flex-col items-center gap-3 px-6 py-8 text-center">
          {phase === "checking" && (
            <>
              <Loader2 className="h-6 w-6 animate-spin text-ember" />
              <p className="text-slate-200">
                {t("Loading the simulator entry…", "جارٍ تحميل مدخل المحاكي…")}
              </p>
            </>
          )}
          {phase === "claim_failed" && (
            <>
              <AlertTriangle className="h-6 w-6 text-rose" />
              <p className="text-slate-200">
                {t(
                  "Could not connect to start the test. Check your connection and try again — the test has not started yet.",
                  "تعذّر الاتصال لبدء الاختبار. تحقق من اتصالك وحاول مرة أخرى — لم يبدأ الاختبار بعد.",
                )}
              </p>
              {error && <p className="text-xs subtle">{error}</p>}
              <Button onClick={() => void peek()}>
                {t("Retry connection", "إعادة المحاولة")}
              </Button>
            </>
          )}
          {phase === "already_started" && (
            <>
              <AlertTriangle className="h-6 w-6 text-rose" />
              <p className="text-slate-200">
                {gradingMode === "training"
                  ? t(
                      "This training run was already started. End it, then start a new training run — training can be repeated.",
                      "بدأت جولة التدريب هذه من قبل. أنهِها ثم ابدأ جولة تدريب جديدة — التدريب قابل للتكرار.",
                    )
                  : t(
                      "This attempt was already started and cannot be restarted.",
                      "بدأت هذه المحاولة من قبل ولا يمكن إعادتها.",
                    )}
              </p>
              {submitState === "failed" && (
                <>
                  <p className="text-sm text-slate-200">
                    {t(
                      "Your result could not be submitted. Resend the result to complete it.",
                      "تعذّر إرسال نتيجتك. أعد إرسال النتيجة لإكمالها.",
                    )}
                  </p>
                  {error && <p className="text-xs subtle">{error}</p>}
                  <Button onClick={() => void submit()}>
                    {t("Resend result", "إعادة إرسال النتيجة")}
                  </Button>
                </>
              )}
              {submitState !== "failed" && (
                <Button
                  onClick={endAlreadyStarted}
                  loading={submitState === "submitting" || submitState === "done"}
                >
                  {gradingMode === "training"
                    ? t("End training run", "إنهاء جولة التدريب")
                    : t("End test", "إنهاء الاختبار")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {claimError && phase === "entry" && (
        <div className="dark-scene-ui fixed inset-x-0 top-0 z-[95] flex justify-center p-3">
          <div className="max-w-xl border border-[#ff7a5c] bg-[rgba(120,12,4,.95)] px-4 py-3 text-center text-sm font-extrabold text-white shadow-xl">
            {t(
              "Could not connect to start the test — it has not started yet and your attempt is safe. Check your connection and press Start test again.",
              "تعذّر الاتصال لبدء الاختبار — لم يبدأ بعد ومحاولتك محفوظة. تحقق من اتصالك واضغط «بدء الاختبار» مرة أخرى.",
            )}
          </div>
        </div>
      )}
      {isDriving ? (
        <iframe
          ref={iframeRef}
          title="Defensive Driving Simulator — محاكي القيادة الوقائية"
          src={`/driving-simulator.html?mode=${preview ? "preview" : "assessment"}&lang=${lang}&weight=${simulatorWeight}${gradingMode === "training" ? "&training=1" : ""}${welcomeVoiceEnabled ? "" : "&welcome=0"}`}
          className="fixed inset-0 z-[60] h-[100dvh] w-full border-0 bg-[#0a1220]"
          allow="fullscreen"
        />
      ) : (
      <Simulator3DLoader
        scenarioCode={scenarioCode}
        mode={preview ? "preview" : "assessment"}
        welcomeVoiceEnabled={welcomeVoiceEnabled}
        onBeforeStart={preview ? undefined : claim}
        onFinish={onFinish}
        onExit={
          preview
            ? undefined // simulator default: back to /simulations
            : handleExitRequest
        }
      />
      )}

      {submitState === "questions_ready" && questionsReady ? (
        // Above the simulator result card (z-40): the test is not over
        // yet — one clear, prominent next step, and no way out past it.
        <div className="dark-scene-ui fixed inset-x-0 bottom-0 z-[90] flex justify-center p-3 sm:p-4">
          <div className="w-full max-w-xl border border-[rgba(255,176,58,.65)] bg-[rgba(12,11,13,.97)] px-5 py-4 text-center text-white shadow-[0_24px_70px_rgba(0,0,0,.8)]">
            <p className="text-[17px] font-black leading-[1.6]">
              {gradingMode === "training"
                ? t(
                    "Simulator finished — one step left: the knowledge review questions.",
                    "انتهى المحاكي — بقيت خطوة واحدة: أسئلة المراجعة المعرفية.",
                  )
                : t(
                    "Simulator finished — the test is not over yet. Next: the knowledge questions.",
                    "انتهى المحاكي — لم ينتهِ الاختبار بعد. الخطوة التالية: الأسئلة المعرفية.",
                  )}
            </p>
            <p className="mt-1 text-[13.5px] font-bold leading-[1.7] text-[#d8d3cc]">
              {gradingMode === "training"
                ? t(
                    "Answer all questions, then submit. Training review — no grade.",
                    "أجب عن كل الأسئلة ثم أرسل. مراجعة تدريبية — بدون درجة.",
                  )
                : t(
                    `Answer all questions, then submit once. Final score = ${simulatorWeight}% simulator + ${100 - simulatorWeight}% questions. Exit will not end the test before you answer and submit.`,
                    `أجب عن كل الأسئلة ثم أرسل مرة واحدة. النتيجة النهائية = ${simulatorWeight}% محاكي + ${100 - simulatorWeight}% أسئلة. زر «خروج» لن ينهي الاختبار قبل الإجابة والإرسال.`,
                  )}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuestionsReady(false);
                setSubmitState("playing");
                setPhase("questions");
              }}
              className="mt-3 min-h-[58px] w-full bg-[linear-gradient(180deg,#e63b2e,#b3120f)] text-[19px] font-black text-white shadow-[0_12px_28px_rgba(200,30,20,.4)] active:scale-[.985]"
            >
              {t("Continue to questions", "متابعة إلى الأسئلة")}
            </button>
          </div>
        </div>
      ) : submitState !== "playing" && (
        <div className="absolute inset-x-0 bottom-0 z-[90] flex justify-center p-4">
          <div className="panel flex max-w-md items-center gap-3 px-4 py-3 text-sm">
            {submitState === "submitting" || submitState === "done" ? (
              <>
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-ember" />
                <p className="text-slate-200">
                  {questionsExpected
                    ? t(
                        "Saving your simulator result… the questions come next — do not close this page or press Exit.",
                        "جارٍ حفظ نتيجة المحاكي… بعدها تأتي الأسئلة — لا تغلق هذه الصفحة ولا تضغط «خروج».",
                      )
                    : t(
                        "Submitting your result… do not close this page.",
                        "جارٍ إرسال نتيجتك… لا تغلق هذه الصفحة.",
                      )}
                </p>
              </>
            ) : (
              <>
                <AlertTriangle className="h-5 w-5 shrink-0 text-rose" />
                <div>
                  <p className="text-slate-200">
                    {t(
                      "Your result could not be submitted. Your attempt is finished — resend the result to complete it.",
                      "تعذّر إرسال نتيجتك. محاولتك منتهية — أعد إرسال النتيجة لإكمالها.",
                    )}
                  </p>
                  {error && <p className="mt-0.5 text-xs subtle">{error}</p>}
                  <Button className="mt-2" onClick={() => void submit(true)}>
                    {t("Resend result", "إعادة إرسال النتيجة")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
