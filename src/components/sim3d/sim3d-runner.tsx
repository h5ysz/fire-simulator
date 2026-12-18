"use client";

// Trainee-side wrapper around the 3D simulator. One attempt, strictly:
// before the scene mounts, the start is claimed server-side exactly
// once (POST sim3d-start). A refresh, reopen or second tab finds the
// start already claimed and gets a final screen with only an
// «إنهاء الاختبار / End test» action — never a fresh scene. If the
// claim request itself fails (network), the scene does not start until
// the claim succeeds, so a failed claim cannot be bypassed. On finish
// only the event log + endedBy are posted; the server re-scores it.
// Staff preview attempts mount immediately, may restart, record nothing.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import { Simulator3DLoader, type Simulator3DFinishPayload } from "./simulator-loader";

type Phase = "claiming" | "claim_failed" | "already_started" | "playing";
type SubmitState = "playing" | "submitting" | "failed" | "done";

interface StartClaimResponse {
  claimed: boolean;
  alreadyStarted?: boolean;
  alreadyFinished?: boolean;
  preview?: boolean;
}

export function Sim3dRunner({
  scenarioCode,
  attemptApi,
  resultPath,
  preview,
}: {
  scenarioCode: string;
  /** e.g. /api/public/t/<token> — start/submit go to `${attemptApi}/sim3d-*`. */
  attemptApi: string;
  resultPath: string;
  /** Staff preview attempt: restart allowed in-simulator, nothing recorded. */
  preview: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(preview ? "playing" : "claiming");
  const [submitState, setSubmitState] = useState<SubmitState>("playing");
  const [error, setError] = useState<string | null>(null);
  const payloadRef = useRef<Pick<Simulator3DFinishPayload, "events" | "endedBy"> | null>(null);
  const inFlightRef = useRef(false);
  const claimStartedRef = useRef(false);

  const claim = useCallback(async () => {
    setPhase("claiming");
    setError(null);
    try {
      const result = await api.post<StartClaimResponse>(`${attemptApi}/sim3d-start`);
      if (result.claimed) {
        setPhase("playing");
      } else if (result.alreadyFinished) {
        setSubmitState("done");
        router.push(resultPath);
        router.refresh();
      } else {
        setPhase("already_started");
      }
    } catch (cause) {
      // No scene until the claim succeeds: a connection failure must
      // not become a way to start unclaimed.
      setPhase("claim_failed");
      setError(cause instanceof Error ? cause.message : null);
    }
  }, [attemptApi, resultPath, router]);

  useEffect(() => {
    if (preview || claimStartedRef.current) return;
    claimStartedRef.current = true;
    void claim();
  }, [preview, claim]);

  const submit = useCallback(async () => {
    const payload = payloadRef.current;
    if (!payload || inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitState("submitting");
    setError(null);
    try {
      await api.post(`${attemptApi}/sim3d-submit`, {
        events: payload.events,
        endedBy: payload.endedBy,
      });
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

  const onFinish = useCallback(
    (payload: Simulator3DFinishPayload) => {
      if (preview) return; // staff preview: result shown in-simulator only
      if (payloadRef.current) return; // one submission per mount
      payloadRef.current = payload;
      void submit();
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

  if (phase !== "playing") {
    return (
      <div className="flex justify-center p-4">
        <div className="panel flex w-full max-w-md flex-col items-center gap-3 px-6 py-8 text-center">
          {phase === "claiming" && (
            <>
              <Loader2 className="h-6 w-6 animate-spin text-ember" />
              <p className="text-slate-200">
                {t("Starting your test…", "جارٍ بدء الاختبار…")}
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
              <Button onClick={() => void claim()}>
                {t("Retry connection", "إعادة المحاولة")}
              </Button>
            </>
          )}
          {phase === "already_started" && (
            <>
              <AlertTriangle className="h-6 w-6 text-rose" />
              <p className="text-slate-200">
                {t(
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
                  {t("End test", "إنهاء الاختبار")}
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
      <Simulator3DLoader
        scenarioCode={scenarioCode}
        mode={preview ? "preview" : "assessment"}
        onFinish={onFinish}
        onExit={
          preview
            ? undefined // simulator default: back to /simulations
            : () => {
                // Exit never loses the result and never retries: if the
                // submit is still pending/failed, (re)send it — success
                // navigates to the report; if already stored, go now.
                if (submitState === "done") {
                  router.push(resultPath);
                  router.refresh();
                } else {
                  void submit();
                }
              }
        }
      />

      {submitState !== "playing" && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center p-4">
          <div className="panel flex max-w-md items-center gap-3 px-4 py-3 text-sm">
            {submitState === "submitting" || submitState === "done" ? (
              <>
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-ember" />
                <p className="text-slate-200">
                  {t(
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
                  <Button className="mt-2" onClick={() => void submit()}>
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
