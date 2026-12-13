import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import { authorizeAttempt, getResult } from "@/lib/simulations/service";
import { getServerLang, pick } from "@/lib/i18n/server";
import { ResultArticle } from "@/components/report/result-article";
import { PrintButton } from "@/components/print-button";

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { id } = await params;

  try {
    await authorizeAttempt(id, user);
  } catch {
    notFound();
  }

  const data = await getResult(id);
  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);

  if (!data.result) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="panel p-8 text-center">
          <p className="text-sm font-semibold text-white">
            {t("This attempt has not been submitted yet.", "لم تُسلَّم هذه المحاولة بعد.")}
          </p>
          <Link
            href={`/simulations/run/${id}`}
            className="mt-4 inline-flex rounded-xl bg-ember px-4 py-2 text-sm font-semibold text-white"
          >
            {t("Continue the simulation", "متابعة المحاكاة")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/results" className="text-xs font-semibold text-slate-400 hover:text-white">
          ← {t("Back to results", "عودة إلى النتائج")}
        </Link>
        <div className="flex items-center gap-2">
          {user.role !== "TRAINEE" && (
            <Link
              href={`/simulations/run/${id}`}
              className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-slate-300 hover:border-ember/40"
            >
              {t("Open the run view", "فتح عرض الجلسة")}
            </Link>
          )}
          <PrintButton label={t("Print / save as PDF", "طباعة / حفظ PDF")} />
        </div>
      </div>

      <ResultArticle data={data} />
    </div>
  );
}
