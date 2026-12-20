"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  DoorOpen,
  Flame,
  Home,
  Languages,
  LibraryBig,
  Link2,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { LabLogo } from "@/components/brand/lab-logo";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/context";

export interface ShellUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

const ROLE_LABEL: Record<string, { en: string; ar: string }> = {
  ADMIN: { en: "Administrator & trainer", ar: "مدير ومدرب" },
  TRAINER: { en: "Trainer", ar: "مدرب" },
  REVIEWER: { en: "Technical reviewer", ar: "مراجع فني" },
  TRAINEE: { en: "Trainee", ar: "متدرب" },
};

interface NavItem {
  href: string;
  label: [string, string];
  icon: React.ElementType;
  roles: string[];
}

const NAV: NavItem[] = [
  { href: "/dashboard", label: ["Dashboard", "لوحة التحكم"], icon: Home, roles: ["ADMIN", "TRAINER", "REVIEWER"] },
  { href: "/simulations", label: ["Practical Simulations", "المحاكاة العملية"], icon: Flame, roles: ["ADMIN", "TRAINER", "REVIEWER"] },
  { href: "/simulations/3d-preview", label: ["Trainer preview", "معاينة كمدرب"], icon: Flame, roles: ["ADMIN", "TRAINER"] },
  { href: "/scenario-library", label: ["Scenario Library", "مكتبة السيناريوهات"], icon: LibraryBig, roles: ["ADMIN", "TRAINER"] },
  { href: "/scenario-review", label: ["Scenario Review", "مراجعة السيناريوهات"], icon: ClipboardCheck, roles: ["ADMIN", "REVIEWER"] },
  { href: "/admin/rooms", label: ["Simulation Rooms", "غرف المحاكاة"], icon: DoorOpen, roles: ["ADMIN"] },
  { href: "/admin/tests", label: ["Optional Test Links", "روابط اختبار اختيارية"], icon: Link2, roles: ["ADMIN", "TRAINER"] },
  { href: "/results", label: ["Trainee Results", "نتائج المتدربين"], icon: BarChart3, roles: ["ADMIN", "TRAINER", "REVIEWER"] },
  { href: "/analytics", label: ["Error Analytics", "تحليل الأخطاء"], icon: BarChart3, roles: ["ADMIN", "TRAINER"] },
  { href: "/awareness", label: ["Extinguisher Awareness", "التوعية بالطفايات"], icon: BookOpenCheck, roles: ["ADMIN", "TRAINER", "REVIEWER"] },
  { href: "/change-password", label: ["Change password", "تغيير كلمة المرور"], icon: Settings2, roles: ["ADMIN", "TRAINER", "REVIEWER"] },
  { href: "/admin", label: ["Administration", "الإدارة"], icon: Settings2, roles: ["ADMIN"] },
];

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const { t, isAr, toggle } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const items = NAV.filter((item) => item.roles.includes(user.role));
  const roleLabel = ROLE_LABEL[user.role] ?? { en: user.role, ar: user.role };
  const initials = user.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("");

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-end px-4 lg:hidden">
        <button
          onClick={() => setMobileOpen(false)}
          className="text-slate-400 hover:text-white"
          aria-label={t("Close navigation", "إغلاق القائمة")}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-ember/12 text-white ring-1 ring-ember/30"
                  : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
              )}
            >
              <Icon className={cn("h-4.5 w-4.5 shrink-0", active ? "text-ember" : "text-slate-500")} />
              <span className="truncate">{t(item.label[0], item.label[1])}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-line-soft p-3">
        <div className="flex items-center gap-2.5 rounded-xl bg-panel-2/70 px-2.5 py-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sky/15 text-xs font-bold text-sky">
            {initials || "U"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-100">{user.fullName}</p>
            <p className="truncate text-[10px] text-slate-500">{t(roleLabel.en, roleLabel.ar)}</p>
          </div>
          <button onClick={logout} title={t("Sign out", "تسجيل الخروج")} className="text-slate-500 hover:text-rose">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 shrink-0 border-e border-line-soft bg-panel/60 lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 w-64 border-e border-line-soft bg-panel start-0">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line-soft bg-ink/85 px-4 backdrop-blur sm:px-6 no-print">
          <LabLogo imageClassName="h-11" />
          <button
            onClick={() => setMobileOpen(true)}
            className="text-slate-300 hover:text-white lg:hidden"
            aria-label={t("Open navigation", "فتح القائمة")}
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
            <ShieldCheck className="h-4 w-4 text-mint" />
            {t("Practical fire-safety environment", "بيئة تدريب عملية للسلامة من الحرائق")}
          </div>

          <div className="ms-auto flex items-center gap-2">
            <button
              onClick={toggle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-ember/50 hover:text-white"
            >
              <Languages className="h-3.5 w-3.5" />
              {isAr ? "English" : "العربية"}
            </button>
            <span className="hidden rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-slate-400 sm:inline">
              {t(roleLabel.en, roleLabel.ar)}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          <div className="mb-5 border-b border-line-soft pb-3 text-sm font-bold text-burgundy">
            {t("Fire Safety Simulator", "محاكي السلامة من الحرائق")}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
