import Link from "next/link";
import { ArrowLeft, DoorOpen, ShieldCheck } from "lucide-react";
import { getServerLang, pick } from "@/lib/i18n/server";
import { LabLogo } from "@/components/brand/lab-logo";
import { Button } from "@/components/ui";

export default async function Home() {
  const lang = await getServerLang();
  const t = (en: string, ar: string) => pick(lang, en, ar);

  return (
    <main className="brand-hero relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      {/* Full-frame fire scene for the landing page — the dramatic opening
          view that was replaced by the smaller equipment-origin clip. */}
      <video
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
      >
        <source src="/media/source/flames-burst.mp4" type="video/mp4" />
      </video>
      <div className="pointer-events-none absolute inset-0 bg-black/25" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,107,44,0.16),transparent_45%),radial-gradient(circle_at_85%_80%,rgba(56,189,248,0.08),transparent_40%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/60 to-transparent" />

      <div className="relative w-full max-w-3xl text-center">
        <div className="mb-6 flex justify-center">
          <LabLogo imageClassName="h-20 sm:h-24" />
        </div>
        <h1 className="text-3xl font-black text-white drop-shadow sm:text-5xl">
          {t("Virtual Fire Training & Simulation Center", "مركز التدريب والمحاكاة الافتراضي للحرائق")}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-200 sm:text-base">
          {t(
            "Realistic fire rooms, scenario-based decisions and automatic assessment.",
            "غرف حريق واقعية، وقرارات مبنية على سيناريوهات، وتقييم تلقائي.",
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
              {t("Staff sign in", "دخول الموظفين")}
            </Button>
          </Link>
        </div>

      </div>
    </main>
  );
}
