import type { Metadata } from "next";
import { cookies } from "next/headers";
import { I18nProvider, type Lang } from "@/lib/i18n/context";
import "./globals.css";

export const metadata: Metadata = {
  title: "GCC LAB — Fire Safety Simulator",
  description:
    "Interactive fire-safety practical simulations and assessments for GCC LAB. محاكي السلامة من الحرائق التفاعلي.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const lang: Lang = store.get("fs_lang")?.value === "en" ? "en" : "ar";
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} suppressHydrationWarning>
      <body>
        <I18nProvider initialLang={lang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
