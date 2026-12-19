import { redirect } from "next/navigation";
import { PublicShell } from "@/components/public-shell";
import { ResultArticle } from "@/components/report/result-article";
import { PrintButton } from "@/components/print-button";
import { Badge } from "@/components/ui";
import { getServerLang, pick } from "@/lib/i18n/server";
import { getPublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, getResult, ServiceError } from "@/lib/simulations/service";

export default async function PublicRoomResultPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getPublicSession();
  if (!session) redirect("/simulate");

  const { id } = await params;
  try {
    await authorizePublicAttempt(id, session);
  } catch (error) {
    if (error instanceof ServiceError) redirect("/simulate/rooms");
    throw error;
  }

  const data = await getResult(id);
  if (!data.result) redirect(`/simulate/run/${id}`);

  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);
  const passed = Boolean(data.attempt.passed);
  const training = data.gradingMode === "training";

  return (
    <PublicShell
      badge={
        training
          ? { en: "Training complete", ar: "اكتمل التدريب" }
          : { en: "Assessment complete", ar: "اكتمل التقييم" }
      }
      notice={{
        en: "Keep this page or save it as a PDF for your training record.",
        ar: "احتفظ بهذه الصفحة أو احفظها PDF لسجلك التدريبي.",
      }}
    >
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-ember">
            {training ? t("Training complete", "اكتمل التدريب") : t("Assessment complete", "اكتمل التقييم")}
          </p>
          <h1 className="mt-0.5 text-lg font-bold text-white">
            {training
              ? t("Training complete — no grade. Review your feedback below.", "اكتمل التدريب — بدون درجة. راجع ملاحظاتك بالأسفل.")
              : data.attempt.withdrawn
                ? t("Result: Withdrawn", "النتيجة: منسحب")
                : passed
                  ? t("Congratulations — you passed", "مبروك — لقد اجتزت التقييم")
                  : t("Result: not passed", "النتيجة: لم تجتز التقييم")}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.attempt.criticalFail && (
            <Badge tone="rose">{t("Critical safety error", "خطأ سلامة حرج")}</Badge>
          )}
          <PrintButton />
        </div>
      </div>

      <ResultArticle data={data} />

      <div className="no-print mt-4 text-center">
        <a href="/simulate/rooms" className="text-sm font-semibold text-sky hover:underline">
          {training
            ? t("Back to open rooms — train again any time", "العودة إلى الغرف المفتوحة — تدرّب مرة أخرى في أي وقت")
            : t("Back to open rooms", "العودة إلى الغرف المفتوحة")}
        </a>
      </div>
    </PublicShell>
  );
}
