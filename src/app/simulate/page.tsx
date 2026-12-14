import { PublicShell } from "@/components/public-shell";
import { RegisterForm } from "./register-form";

export default function SimulatePage() {
  return (
    <PublicShell
      badge={{ en: "Open simulation entry", ar: "مدخل المحاكاة العام" }}
      notice={{
        en: "Your session is stored in a secure cookie. No trainee account is created.",
        ar: "تُحفظ جلستك في ملف تعريف ارتباط آمن. لا يتم إنشاء حساب متدرب.",
      }}
    >
      <RegisterForm />
    </PublicShell>
  );
}
