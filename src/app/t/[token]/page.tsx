import { notFound, redirect } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Clock,
  Fingerprint,
  Flame,
  ShieldCheck,
  Target,
  UserRound,
} from "lucide-react";
import { getPublicLinkView } from "@/lib/simulations/links";
import { getServerLang, pick } from "@/lib/i18n/server";
import { PublicShell } from "@/components/public-shell";
import { SceneStage } from "@/components/scene/scene-stage";
import { Badge } from "@/components/ui";
import { StartTestButton } from "./start-test-button";
import { getSim3dRoom } from "@/components/sim3d/room-config";
import { SIM3D_PASS_SCORE } from "@/lib/simulations/sim3d-scoring";

const DIFFICULTY: Record<string, { en: string; ar: string }> = {
  EASY: { en: "Easy", ar: "سهل" },
  MEDIUM: { en: "Medium", ar: "متوسط" },
  HARD: { en: "Hard", ar: "صعب" },
};

export default async function PublicTestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let link: Awaited<ReturnType<typeof getPublicLinkView>>;
  try {
    link = await getPublicLinkView(token);
  } catch {
    notFound();
  }

  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);
  const scenario = link.scenario;

  const sim3dRoomForMode = getSim3dRoom(link.scenario.code);
  const trainingMode =
    link.gradingMode === "training" && Boolean(sim3dRoomForMode?.implemented);
  if (link.status === "COMPLETED" && link.attempt && !trainingMode) {
    redirect(`/t/${token}/result`);
  }

  if (link.status === "REVOKED" || link.status === "EXPIRED") {
    return (
      <PublicShell>
        <div className="panel mx-auto max-w-xl p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose/15 text-rose">
            <AlertTriangle className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-xl font-bold text-white">
            {link.status === "REVOKED"
              ? t("This test link has been revoked", "تم إلغاء رابط الاختبار")
              : t("This test link has expired", "انتهت صلاحية رابط الاختبار")}
          </h1>
          <p className="mt-2 text-sm leading-6 subtle">
            {t(
              "Contact the training coordinator to issue a new link.",
              "تواصل مع منسق التدريب لإصدار رابط جديد.",
            )}
          </p>
          <p className="mt-4 font-mono text-xs text-slate-500">{link.refNumber}</p>
        </div>
      </PublicShell>
    );
  }

  // Implemented 3D rooms run a fixed-length scenario with the simulator
  // rubric; show those rules, not the legacy question-flow values.
  const sim3dRoom = sim3dRoomForMode;
  const isSim3d = Boolean(sim3dRoom?.implemented);
  const displayMinutes = isSim3d
    ? Math.round((sim3dRoom?.scenarioSeconds ?? 180) / 60)
    : scenario.durationMinutes;
  const displayPassScore = isSim3d ? SIM3D_PASS_SCORE : scenario.passScore;

  const resumable = link.status === "STARTED" && link.attempt?.status === "IN_PROGRESS";
  const difficulty = DIFFICULTY[scenario.difficulty] ?? { en: scenario.difficulty, ar: scenario.difficulty };

  return (
    <PublicShell>
      <div className="mb-6 text-center">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-ember">
          {t("Practical fire-safety assessment", "تقييم عملي للسلامة من الحرائق")}
        </p>
        <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">
          {t("Welcome", "أهلاً بك")}{lang === "ar" ? "، " : ", "}{link.traineeName}
        </h1>
        <p className="mt-2 text-sm subtle">
          {t(
            "Review your details, then start the scenario prepared for you.",
            "راجع بياناتك، ثم ابدأ السيناريو المُعد لك.",
          )}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Scenario preview */}
        <section className="panel overflow-hidden p-0 lg:col-span-3">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#080d17]">
            <SceneStage
              scene={scenario.scene ?? null}
              atmosphere={scenario.code === "DEFENSIVE_DRIVING" ? "NONE" : "SMOKE_AND_FLAME"}
              intensity={0.55}
              image={scenario.coverImageUrl}
              video={scenario.sceneVideoUrl}
              alt={t(scenario.title, scenario.titleAr)}
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="ember">
                  <Flame className="h-3 w-3" /> {scenario.fireClass ?? "—"}
                </Badge>
                <Badge tone="slate">{t(difficulty.en, difficulty.ar)}</Badge>
              </div>
              <h2 className="mt-2 text-lg font-bold text-white sm:text-xl">
                {t(scenario.title, scenario.titleAr)}
              </h2>
            </div>
          </div>

          <div className="px-5 py-4">
            <p className="text-[13px] leading-6 text-slate-300">
              {t(scenario.description ?? "", scenario.descriptionAr ?? "")}
            </p>
            <div className="mt-4 grid gap-2 text-xs text-slate-400 sm:grid-cols-3">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line-soft px-2.5 py-2">
                <Clock className="h-3.5 w-3.5 text-ember" />
                {displayMinutes} {t("minutes", "دقيقة")}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line-soft px-2.5 py-2">
                <Target className="h-3.5 w-3.5 text-ember" />
                {trainingMode
                  ? t("Training — no grade, retry open", "تدريب — بدون درجة، والإعادة مفتوحة")
                  : `${t("Pass", "النجاح")} ${displayPassScore}%`}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line-soft px-2.5 py-2">
                <ShieldCheck className="h-3.5 w-3.5 text-ember" />
                {t("Scenario", "السيناريو")} {scenario.refNumber}
              </span>
            </div>
          </div>
        </section>

        {/* Confirmation + start */}
        <section className="panel flex flex-col p-5 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <UserRound className="h-4 w-4 text-sky" />
            {t("Confirm your details", "تأكيد بياناتك")}
          </h2>
          <p className="mt-1 text-[11px] leading-5 subtle">
            {t(
              "These details are fixed by the training coordinator and will appear on your report.",
              "هذه البيانات معتمدة من منسق التدريب وستظهر في تقريرك.",
            )}
          </p>

          <dl className="mt-4 space-y-2.5 text-sm">
            {[
              [t("Name", "الاسم"), link.traineeName, UserRound],
              [t("National ID / Iqama", "رقم الهوية / الإقامة"), link.nationalId ? `••••${link.nationalId.slice(-4)}` : "—", Fingerprint],
              [t("Company", "الشركة"), link.companyName ?? "—", Building2],
              [t("Course", "الدورة"), link.courseName ?? "—", BookOpen],
            ].map(([label, value, Icon]) => {
              const RowIcon = Icon as React.ElementType;
              return (
                <div
                  key={String(label)}
                  className="flex items-start justify-between gap-3 border-b border-dashed border-line-soft/70 pb-2 last:border-0"
                >
                  <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <RowIcon className="h-3.5 w-3.5" />
                    {label as string}
                  </dt>
                  <dd className="text-end text-[13px] font-semibold text-slate-100" dir="auto">
                    {value as string}
                  </dd>
                </div>
              );
            })}
          </dl>

          <div className="mt-auto pt-5">
            {trainingMode && link.status === "COMPLETED" && (
              <p className="mb-2 rounded-lg border border-sky/30 bg-sky/10 px-3 py-2 text-[11px] text-sky">
                {t(
                  "Your previous training run is complete. You can train again — training has no grade and can be repeated.",
                  "اكتملت جولة التدريب السابقة. يمكنك التدرب مرة أخرى — التدريب بدون درجة وقابل للتكرار.",
                )}
              </p>
            )}
            {link.attempt?.status === "IN_PROGRESS" && (
              <p className="mb-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[11px] text-amber">
                {t(
                  `Attempt ${link.attempt.refNumber} is in progress. The clock is still running.`,
                  `المحاولة ${link.attempt.refNumber} قيد التنفيذ، والمؤقت يعمل.`,
                )}
              </p>
            )}
            <StartTestButton token={token} resume={resumable} />
            <p className="mt-3 text-center text-[10px] leading-4 subtle">
              {trainingMode
                ? t(
                    "Training only — no final grade and no pass/fail. You can repeat the training afterwards.",
                    "تدريب فقط — بدون درجة نهائية وبدون نجاح/رسوب. يمكنك تكرار التدريب بعدها.",
                  )
                : t(
                    "Once started, the timer cannot be paused. Critical safety errors deduct 20; pass is the final combined score (70+).",
                    "بعد البدء لا يمكن إيقاف المؤقت. أخطاء السلامة الحرجة خصمها 20، والنجاح بالدرجة النهائية المجموعة 70 فأعلى.",
                  )}
            </p>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
