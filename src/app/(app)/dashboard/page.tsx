import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  Clock,
  Flame,
  LibraryBig,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth/session";
import { getServerLang, pick } from "@/lib/i18n/server";
import { SectionTitle, Stat, Badge, EmptyState } from "@/components/ui";
import { ProgressBar } from "@/components/bits";
import { TrainerEntryQr } from "@/components/trainer-entry-qr";
import { attemptOwnerWhere } from "@/lib/simulations/ownership-scope";
import { passedForFinalScore, readWithdrawnStatus } from "@/lib/simulations/grading";

function gradeTone(grade: string | null | undefined) {
  if (!grade || grade === "FAIL") return "rose" as const;
  if (grade === "PASS" || grade === "GOOD") return "amber" as const;
  return "mint" as const;
}

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);

  const trainee = await db.trainee.findFirst({ where: { email: user.email }, select: { id: true, companyId: true } });

  const ownerWhere = user.role === "TRAINEE" ? {} : await attemptOwnerWhere(user);
  const attemptWhere = {
    isPreview: false,
    ...(user.role === "TRAINEE"
      ? trainee
        ? { traineeId: trainee.id }
        : { createdBy: user.id }
      : ownerWhere),
  };
  const [publishedCount, draftCount, pendingReview, attempts, allFinished, openAttemptRow] = await Promise.all([
    db.fireScenario.count({ where: { status: "PUBLISHED", isActive: true, deletedAt: null } }),
    db.fireScenario.count({ where: { status: "DRAFT", deletedAt: null } }),
    db.fireScenario.count({ where: { status: "PENDING_REVIEW", deletedAt: null } }),
    // Latest activity list only (8 rows) — stats below use allFinished.
    db.simulationAttempt.findMany({
      where: attemptWhere,
      include: {
        scenario: { select: { title: true, titleAr: true, refNumber: true, passScore: true } },
        result: { select: { grade: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    // Stats over ALL finished attempts in scope, not the latest 8.
    db.simulationAttempt.findMany({
      where: { ...attemptWhere, status: { in: ["SUBMITTED", "GRADED"] } },
      select: { scorePercent: true, passed: true, answers: true, result: { select: { grade: true } } },
    }),
    db.simulationAttempt.findFirst({
      where: { ...attemptWhere, status: "IN_PROGRESS" },
      include: { scenario: { select: { title: true, titleAr: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const finishedAll = allFinished.map((attempt) => ({ ...attempt, withdrawn: readWithdrawnStatus(attempt.answers), passed: passedForFinalScore(attempt.scorePercent, attempt.passed, attempt.result?.grade) }));
  // Pass rate counts graded, non-withdrawn outcomes only: training
  // runs (no grade) leave the denominator and a withdrawn attempt is
  // never a pass, whatever its stored score says.
  const finished = finishedAll.filter((attempt) => attempt.result?.grade !== "TRAINING");
  const passed = finished.filter((attempt) => attempt.passed && !attempt.withdrawn).length;
  const bestScore = finished.reduce<number | null>(
    (best, attempt) => (attempt.scorePercent == null ? best : Math.max(best ?? 0, attempt.scorePercent)),
    null,
  );
  const openAttempt = openAttemptRow;
  const openAssignments = trainee
    ? await db.simulationAssignment.count({
        where: { traineeId: trainee.id, status: { in: ["ASSIGNED", "IN_PROGRESS"] } },
      })
    : 0;

  const isTrainee = user.role === "TRAINEE";

  return (
    <div>
      <SectionTitle
        title={t(`Welcome, ${user.fullName}`, `أهلاً، ${user.fullName}`)}
        subtitle={t(
          "Interactive fire-safety practicals, scored and documented from start to finish.",
          "تدريبات عملية تفاعلية للسلامة من الحرائق، تُقيَّم وتُوثَّق من البداية إلى النهاية.",
        )}
        action={
          <div className="flex flex-wrap gap-2">
          {(user.role === "ADMIN" || user.role === "TRAINER") && (
            <Link
              href="/simulations/3d-preview"
              className="inline-flex items-center gap-2 rounded-xl border border-amber/50 bg-amber/10 px-4 py-2.5 text-sm font-semibold text-amber hover:bg-amber/20"
            >
              <Flame className="h-4 w-4" />
              {t("Trainer preview — unlimited, nothing recorded", "معاينة كمدرب — بلا حد ولا تسجيل نتيجة")}
            </Link>
          )}
          <Link
            href="/simulations"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-ember to-burgundy-deep px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(117,25,40,0.55)] hover:brightness-110"
          >
            <Flame className="h-4 w-4" />
            {t("Open simulations", "افتح المحاكاة")}
          </Link>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {isTrainee ? (
          <>
            <Stat label={t("Open assignments", "التكليفات المفتوحة")} value={openAssignments} hint={t("Assigned by your trainer", "معيَّنة من مدربك")} />
            <Stat label={t("Completed attempts", "المحاولات المكتملة")} value={finished.length} hint={t("Scored practicals", "تدريبات مُقيَّمة")} />
            <Stat
              label={t("Passed", "الناجحة")}
              value={`${passed}/${finished.length}`}
              tone={finished.length > 0 && passed === finished.length ? "text-mint" : undefined}
              hint={t("Across all scenarios", "عبر جميع السيناريوهات")}
            />
            <Stat label={t("Best score", "أفضل نتيجة")} value={bestScore == null ? "—" : `${bestScore}%`} hint={t("Personal record", "رقمك الشخصي")} />
          </>
        ) : (
          <>
            <Stat label={t("Published scenarios", "سيناريوهات منشورة")} value={publishedCount} hint={t("Available to trainees", "متاحة للمتدربين")} />
            <Stat label={t("Pending review", "بانتظار المراجعة")} value={pendingReview} tone={pendingReview > 0 ? "text-amber" : undefined} hint={t("Awaiting a reviewer", "بانتظار المراجع")} />
            <Stat label={t("Drafts", "المسودات")} value={draftCount} hint={t("In preparation", "قيد الإعداد")} />
            <Stat
              label={t("Pass rate", "نسبة النجاح")}
              value={finished.length ? `${Math.round((passed / finished.length) * 100)}%` : "—"}
              hint={`${passed}/${finished.length} ${t("attempts", "محاولة")}`}
            />
          </>
        )}
      </div>

      {(user.role === "TRAINER" || user.role === "ADMIN") && <TrainerEntryQr />}

      {openAttempt && (
        <Link
          href={`/simulations/run/${openAttempt.id}`}
          className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-ember/35 bg-ember/8 px-4 py-3 transition-colors hover:bg-ember/12"
        >
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ember/20 text-ember fx-alert">
            <Clock className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">
              {t("Simulation in progress", "محاكاة قيد التنفيذ")}
            </p>
            <p className="truncate text-xs subtle">
              {t(openAttempt.scenario.title, openAttempt.scenario.titleAr)} · {openAttempt.refNumber}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-ember">
            {t("Resume", "استئناف")}
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </span>
        </Link>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="panel p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              {isTrainee ? t("Recent attempts", "أحدث المحاولات") : t("Latest trainee activity", "أحدث نشاط للمتدربين")}
            </h2>
            {!isTrainee && (
              <Link href="/results" className="inline-flex items-center gap-1 text-xs font-semibold text-ember hover:underline">
                {t("All results", "كل النتائج")}
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
              </Link>
            )}
          </div>

          {attempts.length === 0 ? (
            <EmptyState
              icon={<Flame className="h-7 w-7" />}
              title={t("No attempts yet", "لا توجد محاولات بعد")}
              hint={t(
                "Start a simulation to see your progress here.",
                "ابدأ محاكاة لعرض تقدمك هنا.",
              )}
            />
          ) : (
            <div className="space-y-2">
              {attempts.map((rawAttempt) => { const attempt = { ...rawAttempt, passed: passedForFinalScore(rawAttempt.scorePercent, rawAttempt.passed, rawAttempt.result?.grade) };
                const done = attempt.status === "SUBMITTED" || attempt.status === "GRADED";
                return (
                  <Link
                    key={attempt.id}
                    href={done ? `/simulations/results/${attempt.id}` : `/simulations/run/${attempt.id}`}
                    className="flex items-center gap-3 rounded-xl border border-line-soft bg-black/15 px-3 py-2.5 hover:border-ember/40"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-100">
                        {t(attempt.scenario.title, attempt.scenario.titleAr)}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {attempt.traineeName ?? user.fullName} · {attempt.refNumber}
                      </span>
                    </span>
                    {done && attempt.result?.grade === "TRAINING" ? (
                      <Badge tone="sky">{t("TRAINING — no grade", "تدريب — بدون درجة")}</Badge>
                    ) : done ? (
                      <>
                        <span className="hidden w-24 sm:block">
                          <ProgressBar
                            value={attempt.scorePercent ?? 0}
                            tone={attempt.passed ? "bg-mint" : "bg-rose"}
                          />
                        </span>
                        <span className="text-xs font-bold tabular-nums text-white">
                          {attempt.scorePercent ?? 0}%
                        </span>
                        <Badge tone={readWithdrawnStatus(attempt.answers) ? "amber" : attempt.passed ? "mint" : "rose"}>
                          {readWithdrawnStatus(attempt.answers) ? t("WITHDRAWN", "منسحب") : attempt.passed ? t("PASS", "ناجح") : t("FAIL", "راسب")}
                        </Badge>
                      </>
                    ) : (
                      <Badge tone="amber">{t("In progress", "قيد التنفيذ")}</Badge>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="panel p-5">
            <h2 className="mb-3 text-sm font-bold text-white">{t("Quick actions", "إجراءات سريعة")}</h2>
            <div className="space-y-2">
              {[
                { href: "/simulations", icon: Flame, en: "Practical simulations", ar: "المحاكاة العملية" },
                ...(!isTrainee
                  ? [
                      { href: "/scenario-library", icon: LibraryBig, en: "Scenario library", ar: "مكتبة السيناريوهات" },
                      { href: "/results", icon: BarChart3, en: "Trainee results", ar: "نتائج المتدربين" },
                    ]
                  : []),
                ...(user.role === "ADMIN" || user.role === "REVIEWER"
                  ? [{ href: "/scenario-review", icon: ClipboardCheck, en: "Review queue", ar: "قائمة المراجعة" }]
                  : []),
                ...(user.role === "ADMIN"
                  ? [{ href: "/admin", icon: ShieldCheck, en: "Administration", ar: "الإدارة" }]
                  : []),
                { href: "/awareness", icon: BookOpenCheck, en: "Extinguisher awareness", ar: "التوعية بالطفايات" },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="flex items-center gap-2.5 rounded-lg border border-line-soft px-3 py-2 text-xs font-semibold text-slate-300 hover:border-ember/40 hover:text-white"
                  >
                    <Icon className="h-4 w-4 text-ember" />
                    {t(action.en, action.ar)}
                    <ArrowRight className="ms-auto h-3.5 w-3.5 text-slate-600 rtl:rotate-180" />
                  </Link>
                );
              })}
            </div>
          </div>

          {isTrainee && bestScore != null && (
            <div className="panel p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <Trophy className="h-4 w-4 text-amber" />
                {t("Personal best", "أفضل نتيجة شخصية")}
              </div>
              <p className="mt-2 text-3xl font-bold text-white">
                {bestScore}
                <span className="text-sm font-medium subtle"> %</span>
              </p>
              <div className="mt-2">
                <ProgressBar value={bestScore} tone={bestScore >= 80 ? "bg-mint" : "bg-amber"} />
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-[11px] subtle">
                <Target className="h-3.5 w-3.5 text-sky" />
                {t("Grading bands: 90+ excellent, 80+ very good, 70+ good.", "فئات التقييم: 90+ ممتاز، 80+ جيد جداً، 70+ جيد.")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
