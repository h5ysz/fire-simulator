import Link from "next/link";
import { ArrowLeft, DoorOpen, Flame, ShieldCheck } from "lucide-react";
import { getServerLang, pick } from "@/lib/i18n/server";
import { Button } from "@/components/ui";

export default async function Home() {
  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,107,44,0.16),transparent_45%),radial-gradient(circle_at_85%_80%,rgba(56,189,248,0.1),transparent_40%)]" />
      <div className="relative w-full max-w-3xl text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-ember/15 text-ember ring-1 ring-ember/40">
          <Flame className="h-7 w-7" />
        </span>
        <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.3em] text-ember">GCC LAB</p>
        <h1 className="mt-2 text-3xl font-black text-white sm:text-5xl">
          {t("Virtual Fire Training & Simulation Center", "مركز التدريب والمحاكاة الافتراضي على الحرائق")}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
          {t(
            "Realistic fire rooms, scenario-based decisions and automatic assessment — without trainee accounts.",
            "غرف حريق واقعية وقرارات مبنية على السيناريو وتقييم آلي — بلا حسابات للمتدربين.",
          )}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/simulate">
            <Button size="lg">
              <DoorOpen className="h-5 w-5" />
              {t("Start simulation", "ابدأ المحاكاة")}
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
            </Button>
          </Link>
          <Link href="/login">
            <Button size="lg" variant="secondary">
              <ShieldCheck className="h-5 w-5" />
              {t("Staff sign in", "دخول المسؤولين")}
            </Button>
          </Link>
        </div>

        <p className="mt-8 text-[11px] text-slate-500">
          {t(
            "Trainees register their own details and see only rooms opened by the coordinator.",
            "يسجّل المتدربون بياناتهم بأنفسهم ولا يرون إلا الغرف التي يفتحها المنسق.",
          )}
        </p>
      </div>
    </main>
  );
}
