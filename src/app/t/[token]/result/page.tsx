import { notFound, redirect } from "next/navigation";
import { ServiceError, getResult } from "@/lib/simulations/service";
import { authorizePublicLink } from "@/lib/simulations/links";
import { getServerLang, pick } from "@/lib/i18n/server";
import { PublicShell } from "@/components/public-shell";
import { ResultArticle } from "@/components/report/result-article";
import { PrintButton } from "@/components/print-button";
import { Badge } from "@/components/ui";

export default async function PublicResultPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let link: Awaited<ReturnType<typeof authorizePublicLink>>;
  try {
    link = await authorizePublicLink(token);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "INVALID_LINK") notFound();
    redirect(`/t/${token}`);
  }

  if (!link.attemptId) redirect(`/t/${token}`);

  const data = await getResult(link.attemptId);
  if (!data.result) redirect(`/t/${token}`);

  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);
  const passed = Boolean(data.attempt.passed);

  return (
    <PublicShell>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-ember">
            {t("Assessment complete", "اكتمل التقييم")}
          </p>
          <h1 className="mt-0.5 text-lg font-bold text-white">
            {passed ? t("Congratulations — you passed", "مبروك — لقد اجتزت التقييم") : t("Result: not passed", "النتيجة: لم تجتز التقييم")}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {data.attempt.criticalFail && (
            <Badge tone="rose">{t("Critical safety error", "خطأ سلامة حرج")}</Badge>
          )}
          <PrintButton />
        </div>
      </div>

      <ResultArticle data={data} />

      <p className="no-print mt-4 text-center text-[11px] subtle">
        {t(
          "Keep this page or save it as a PDF for your training record.",
          "احتفظ بهذه الصفحة أو احفظها PDF لسجلك التدريبي.",
        )}
      </p>
    </PublicShell>
  );
}
