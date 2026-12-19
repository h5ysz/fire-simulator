import { PublicShell } from "@/components/public-shell";
import { resolveTrainerEntryCode } from "@/lib/simulations/trainer-entry";
import { RegisterForm } from "./register-form";

export default async function SimulatePage({
  searchParams,
}: {
  searchParams: Promise<{ trainer?: string; course?: string }>;
}) {
  const { trainer: code, course: courseParam } = await searchParams;
  const course = courseParam === "driving" ? "DRIVING" : courseParam === "fire" ? "FIRE" : null;
  const trainer = code ? await resolveTrainerEntryCode(code) : null;
  return (
    <PublicShell
      badge={{ en: "Open simulation entry", ar: "مدخل المحاكاة العام" }}
      notice={{
        en: "Your session is stored in a secure cookie. No trainee account is created.",
        ar: "تُحفظ جلستك في ملف تعريف ارتباط آمن. لا يتم إنشاء حساب متدرب.",
      }}
    >
      <RegisterForm
        trainerCode={trainer ? code! : null}
        trainerName={trainer?.fullName ?? null}
        invalidTrainerCode={Boolean(code && !trainer)}
        course={course}
      />
    </PublicShell>
  );
}
