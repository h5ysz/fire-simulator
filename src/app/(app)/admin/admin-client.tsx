"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  ImagePlus,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
  UserCog,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  SectionTitle,
  Select,
  Stat,
  Textarea,
} from "@/components/ui";
import { Modal } from "@/components/bits";
import { api, ApiError } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";
import type { SimulatorDefaults } from "@/lib/simulations/settings";
import {
  cloneSim3dQuestions,
  sim3dBankTotalPoints,
  SIM3D_OPTIONS_MAX,
  SIM3D_OPTIONS_MIN,
  SIM3D_QUESTIONS,
  SIM3D_QUESTIONS_MIN,
  validateSim3dQuestionBank,
  type Sim3dQuestion,
} from "@/lib/simulations/sim3d-questions";
import { compressQuestionImage } from "@/lib/client/question-image";
import { FIRE_BOOK_QUESTIONS, FIRE_ROOM_CODES } from "@/lib/simulations/fire-book-questions";
import { DRIVING_SAF18_QUESTIONS } from "@/lib/simulations/driving-questions";
import { cn } from "@/lib/utils";

interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  locale: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface CompanyRow {
  id: string;
  refNumber: string;
  name: string;
  nameAr: string | null;
  contact: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  _count: { trainees: number; assignments: number };
}

interface TraineeRow {
  id: string;
  employeeId: string;
  fullName: string;
  fullNameAr: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  company: { id: string; name: string; nameAr: string | null } | null;
}

interface AuditRow {
  id: string;
  userName: string | null;
  action: string;
  entity: string;
  entityRef: string | null;
  description: string;
  reason: string | null;
  createdAt: string;
}

type Tab = "users" | "trainees" | "companies" | "defaults" | "audit";

const ROLE_LABEL: Record<string, { en: string; ar: string }> = {
  ADMIN: { en: "Administrator", ar: "مسؤول النظام" },
  TRAINER: { en: "Trainer", ar: "مدرب" },
  REVIEWER: { en: "Reviewer", ar: "مراجع فني" },
  TRAINEE: { en: "Trainee", ar: "متدرب" },
};

const ROLE_TONE: Record<string, "ember" | "sky" | "violet" | "slate"> = {
  ADMIN: "ember",
  TRAINER: "sky",
  REVIEWER: "violet",
  TRAINEE: "slate",
};

function fmtDate(value: string | null, lang: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function AdminClient({
  defaults: initialDefaults,
  currentUserId,
  currentUserName,
}: {
  defaults: SimulatorDefaults;
  currentUserId: string;
  currentUserName: string;
}) {
  const { t, isAr } = useI18n();
  const lang = isAr ? "ar" : "en";

  const [tab, setTab] = useState<Tab>("users");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [trainees, setTrainees] = useState<TraineeRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [defaults, setDefaults] = useState<SimulatorDefaults>(initialDefaults);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // ── Dialogs ───────────────────────────────────────────────────────────────
  const [userDialog, setUserDialog] = useState<AdminUser | "new" | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: "",
    email: "",
    role: "TRAINER",
    password: "",
    locale: "ar",
    isActive: true,
  });
  const [traineeDialog, setTraineeDialog] = useState(false);
  const [traineeForm, setTraineeForm] = useState({
    employeeId: "",
    fullName: "",
    fullNameAr: "",
    email: "",
    phone: "",
    companyId: "",
  });
  const [companyDialog, setCompanyDialog] = useState(false);
  const [companyForm, setCompanyForm] = useState({
    name: "",
    nameAr: "",
    contact: "",
    email: "",
    phone: "",
  });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [passwordResetDialog, setPasswordResetDialog] = useState<AdminUser | null>(null);
  const [passwordResetValue, setPasswordResetValue] = useState("");
  const [passwordResetConfirm, setPasswordResetConfirm] = useState("");
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [userRows, companyRows, traineeRows, auditRows] = await Promise.all([
        api.get<AdminUser[]>("/api/admin/users"),
        api.get<CompanyRow[]>("/api/admin/companies"),
        api.get<TraineeRow[]>("/api/admin/trainees"),
        api.get<AuditRow[]>("/api/admin/audit?limit=150"),
      ]);
      setUsers(userRows);
      setCompanies(companyRows);
      setTrainees(traineeRows);
      setAudit(auditRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load administration data.", "تعذر تحميل بيانات الإدارة."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(
    () => ({
      activeUsers: users.filter((user) => user.isActive).length,
      trainers: users.filter((user) => user.role === "TRAINER" && user.isActive).length,
      reviewers: users.filter((user) => user.role === "REVIEWER" && user.isActive).length,
      trainees: trainees.filter((trainee) => trainee.isActive).length,
    }),
    [users, trainees],
  );

  const needle = query.trim().toLowerCase();
  const filteredUsers = useMemo(
    () =>
      users.filter(
        (user) =>
          !needle ||
          user.fullName.toLowerCase().includes(needle) ||
          user.email.toLowerCase().includes(needle),
      ),
    [users, needle],
  );
  const filteredTrainees = useMemo(
    () =>
      trainees.filter(
        (trainee) =>
          !needle ||
          trainee.fullName.toLowerCase().includes(needle) ||
          trainee.employeeId.toLowerCase().includes(needle) ||
          (trainee.email ?? "").toLowerCase().includes(needle),
      ),
    [trainees, needle],
  );

  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3500);
  }

  function openNewUser() {
    setUserForm({ fullName: "", email: "", role: "TRAINER", password: "", locale: "ar", isActive: true });
    setShowUserPassword(false);
    setDialogError(null);
    setUserDialog("new");
  }

  function openPasswordReset(user: AdminUser) {
    setPasswordResetDialog(user);
    setPasswordResetValue("");
    setPasswordResetConfirm("");
    setShowResetPassword(false);
    setShowResetConfirm(false);
    setDialogError(null);
  }

  function openEditUser(user: AdminUser) {
    setUserForm({
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      password: "",
      locale: user.locale,
      isActive: user.isActive,
    });
    setShowUserPassword(false);
    setDialogError(null);
    setUserDialog(user);
  }

  async function resetUserPassword() {
    if (!passwordResetDialog) return;
    if (passwordResetValue.length < 8) {
      setDialogError(t("Password must be at least 8 characters.", "يجب ألا تقل كلمة المرور عن 8 أحرف."));
      return;
    }
    if (passwordResetValue !== passwordResetConfirm) {
      setDialogError(t("Passwords do not match.", "كلمتا المرور غير متطابقتين."));
      return;
    }
    setDialogBusy(true);
    setDialogError(null);
    try {
      await api.patch(`/api/admin/users/${passwordResetDialog.id}`, { password: passwordResetValue });
      flash(t("Password reset successfully.", "تمت إعادة تعيين كلمة المرور بنجاح."));
      setPasswordResetDialog(null);
      setPasswordResetValue("");
      setPasswordResetConfirm("");
      await load();
    } catch (cause) {
      setDialogError(cause instanceof ApiError ? cause.message : t("Could not reset the password.", "تعذر إعادة تعيين كلمة المرور."));
    } finally {
      setDialogBusy(false);
    }
  }

  async function saveUser() {
    setDialogBusy(true);
    setDialogError(null);
    try {
      if (userDialog === "new") {
        await api.post("/api/admin/users", {
          fullName: userForm.fullName,
          email: userForm.email,
          role: userForm.role,
          password: userForm.password,
          locale: userForm.locale,
        });
        flash(t("Account created.", "أُنشئ الحساب."));
      } else if (userDialog) {
        await api.patch(`/api/admin/users/${userDialog.id}`, {
          email: userForm.email,
          fullName: userForm.fullName,
          role: userForm.role,
          locale: userForm.locale,
          isActive: userForm.isActive,
          ...(userForm.password ? { password: userForm.password } : {}),
        });
        flash(t("Account updated.", "تم تحديث الحساب."));
      }
      setUserDialog(null);
      await load();
    } catch (cause) {
      setDialogError(cause instanceof ApiError ? cause.message : t("Could not save the account.", "تعذر حفظ الحساب."));
    } finally {
      setDialogBusy(false);
    }
  }

  async function toggleUser(user: AdminUser) {
    setError(null);
    try {
      await api.patch(`/api/admin/users/${user.id}`, { isActive: !user.isActive });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("Could not update the account.", "تعذر تحديث الحساب."));
    }
  }

  async function deleteUser(user: AdminUser) {
    if (
      !window.confirm(
        t(
          `Delete the account ${user.email}? This cannot be undone.`,
          `حذف حساب ${user.email}؟ لا يمكن التراجع عن الحذف.`,
        ),
      )
    ) {
      return;
    }
    setError(null);
    try {
      await api.delete(`/api/admin/users/${user.id}`);
      flash(t("Account deleted.", "تم حذف الحساب."));
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("Could not delete the account.", "تعذر حذف الحساب."));
    }
  }

  async function saveTrainee() {
    setDialogBusy(true);
    setDialogError(null);
    try {
      await api.post("/api/admin/trainees", traineeForm);
      setTraineeDialog(false);
      setTraineeForm({ employeeId: "", fullName: "", fullNameAr: "", email: "", phone: "", companyId: "" });
      flash(t("Trainee added.", "أُضيف المتدرب."));
      await load();
    } catch (cause) {
      setDialogError(cause instanceof ApiError ? cause.message : t("Could not save the trainee.", "تعذر حفظ المتدرب."));
    } finally {
      setDialogBusy(false);
    }
  }

  async function toggleTrainee(trainee: TraineeRow) {
    setError(null);
    try {
      await api.patch(`/api/admin/trainees/${trainee.id}`, { isActive: !trainee.isActive });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("Could not update the trainee.", "تعذر تحديث المتدرب."));
    }
  }

  async function deleteTrainee(trainee: TraineeRow) {
    if (
      !window.confirm(
        t(
          `Delete the trainee ${trainee.fullName} (${trainee.employeeId})? This cannot be undone.`,
          `حذف المتدرب ${trainee.fullName} (${trainee.employeeId})؟ لا يمكن التراجع عن الحذف.`,
        ),
      )
    ) {
      return;
    }
    setError(null);
    try {
      await api.delete(`/api/admin/trainees/${trainee.id}`);
      flash(t("Trainee deleted.", "تم حذف المتدرب."));
      await load();
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.code === "HAS_ATTEMPTS"
          ? t(
              "This trainee still has test records. Delete them from Results first.",
              "هذا المتدرب لديه سجلات اختبار. احذف السجلات من صفحة النتائج أولاً.",
            )
          : cause instanceof ApiError
            ? cause.message
            : t("Could not delete the trainee.", "تعذر حذف المتدرب."),
      );
    }
  }

  async function saveCompany() {
    setDialogBusy(true);
    setDialogError(null);
    try {
      await api.post("/api/admin/companies", companyForm);
      setCompanyDialog(false);
      setCompanyForm({ name: "", nameAr: "", contact: "", email: "", phone: "" });
      flash(t("Company added.", "أُضيفت الشركة."));
      await load();
    } catch (cause) {
      setDialogError(cause instanceof ApiError ? cause.message : t("Could not save the company.", "تعذر حفظ الشركة."));
    } finally {
      setDialogBusy(false);
    }
  }

  async function saveDefaults() {
    const bank = validateSim3dQuestionBank(defaults.sim3dQuestions);
    if (!bank.ok) {
      setDialogError(bank.errors.map((e) => t(e.en, e.ar)).join(" "));
      return;
    }
    setDialogBusy(true);
    setDialogError(null);
    try {
      const response = await api.put<{ defaults: SimulatorDefaults }>("/api/admin/settings", { ...defaults, sim3dQuestions: bank.questions });
      setDefaults(response.defaults);
      flash(t("Defaults saved. New scenarios will use them.", "حُفظت الافتراضيات. ستُستخدم في السيناريوهات الجديدة."));
      await load();
    } catch (cause) {
      setDialogError(cause instanceof ApiError ? cause.message : t("Could not save the defaults.", "تعذر حفظ الافتراضيات."));
    } finally {
      setDialogBusy(false);
    }
  }


  // ── Post-simulator question bank editor ───────────────────────────────
  function setQuestions(next: Sim3dQuestion[]) {
    setDefaults((current) => ({ ...current, sim3dQuestions: next }));
  }
  function patchQuestion(index: number, patch: Partial<Sim3dQuestion>) {
    setQuestions(defaults.sim3dQuestions.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  }
  function patchOption(qIndex: number, oIndex: number, patch: Partial<Sim3dQuestion["options"][number]>) {
    const question = defaults.sim3dQuestions[qIndex];
    patchQuestion(qIndex, {
      options: question.options.map((o, i) => (i === oIndex ? { ...o, ...patch } : o)),
    });
  }
  function addQuestion() {
    // No question-count cap: add as many as needed.
    setQuestions([
      ...defaults.sim3dQuestions,
      {
        id: `q-${Date.now().toString(36)}`,
        textAr: "",
        textEn: "",
        options: [
          { id: "a", ar: "", en: "" },
          { id: "b", ar: "", en: "" },
          { id: "c", ar: "", en: "" },
        ],
        correctId: "a",
        points: 1,
        imageUrl: null,
      },
    ]);
  }

  const [imageBusyIndex, setImageBusyIndex] = useState<number | null>(null);
  async function uploadQuestionImage(index: number, file: File | undefined) {
    if (!file) return;
    setImageBusyIndex(index);
    setDialogError(null);
    try {
      // Downscaled/compressed in this browser (~1280px, ~300KB) and
      // stored with the settings; no server file upload is involved.
      const dataUrl = await compressQuestionImage(file);
      patchQuestion(index, { imageUrl: dataUrl });
    } catch (cause) {
      setDialogError(
        cause instanceof Error && cause.message === "IMAGE_TYPE"
          ? t("Choose a JPG, PNG or WebP image.", "اختر صورة بصيغة JPG أو PNG أو WebP.")
          : t(
              "That image could not be compressed enough. Try a smaller image.",
              "تعذّر ضغط هذه الصورة بما يكفي. جرّب صورة أصغر.",
            ),
      );
    } finally {
      setImageBusyIndex(null);
    }
  }
  function removeQuestion(index: number) {
    if (defaults.sim3dQuestions.length <= SIM3D_QUESTIONS_MIN) return;
    setQuestions(defaults.sim3dQuestions.filter((_, i) => i !== index));
  }
  function addOption(qIndex: number) {
    const question = defaults.sim3dQuestions[qIndex];
    if (question.options.length >= SIM3D_OPTIONS_MAX) return;
    const used = new Set(question.options.map((o) => o.id));
    const id = ["a", "b", "c", "d", "e", "f"].find((letter) => !used.has(letter)) ?? "f";
    patchQuestion(qIndex, { options: [...question.options, { id, ar: "", en: "" }] });
  }
  function removeOption(qIndex: number, oIndex: number) {
    const question = defaults.sim3dQuestions[qIndex];
    if (question.options.length <= SIM3D_OPTIONS_MIN) return;
    const options = question.options.filter((_, i) => i !== oIndex);
    patchQuestion(qIndex, {
      options,
      correctId: options.some((o) => o.id === question.correctId) ? question.correctId : options[0].id,
    });
  }

  const tabs: Array<{ key: Tab; en: string; ar: string; icon: React.ElementType }> = [
    { key: "users", en: "Accounts", ar: "الحسابات", icon: UserCog },
    { key: "trainees", en: "Trainees", ar: "المتدربون", icon: Users },
    { key: "companies", en: "Companies", ar: "الشركات", icon: Building2 },
    { key: "defaults", en: "Defaults", ar: "الافتراضيات", icon: Settings2 },
    { key: "audit", en: "Audit trail", ar: "سجل التدقيق", icon: History },
  ];

  return (
    <div>
      <SectionTitle
        title={t("Administration", "الإدارة")}
        subtitle={t(
          `Signed in as ${currentUserName}. Manage accounts, trainee records, contractor companies and simulator defaults.`,
          `مسجّل الدخول باسم ${currentUserName}. إدارة الحسابات وسجلات المتدربين وشركات المقاولات وافتراضيات المحاكي.`,
        )}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("Active accounts", "الحسابات النشطة")} value={stats.activeUsers} hint={`${users.length} ${t("total", "إجمالاً")}`} />
        <Stat label={t("Trainers", "المدربون")} value={stats.trainers} hint={t("Authoring scenarios", "إعداد السيناريوهات")} />
        <Stat label={t("Reviewers", "المراجعون")} value={stats.reviewers} hint={t("Technical approval", "الاعتماد الفني")} />
        <Stat label={t("Active trainees", "المتدربون النشطون")} value={stats.trainees} hint={`${companies.length} ${t("companies", "شركة")}`} />
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose/35 bg-rose/10 px-4 py-3 text-sm text-rose">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-xs font-bold underline">
            {t("Dismiss", "إغلاق")}
          </button>
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-mint/35 bg-mint/10 px-4 py-3 text-sm text-mint">
          <CheckCircle2 className="h-4 w-4" />
          {notice}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-xl border border-line p-1">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold",
                  tab === item.key ? "bg-ember/15 text-ember" : "text-slate-400 hover:text-white",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t(item.en, item.ar)}
              </button>
            );
          })}
        </div>

        {(tab === "users" || tab === "trainees") && (
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Search name, email or ID…", "ابحث بالاسم أو البريد أو الرقم…")}
              className="h-10 ps-9"
            />
          </div>
        )}

        <div className="ms-auto">
          {tab === "users" && (
            <Button size="sm" onClick={openNewUser}>
              <Plus className="h-3.5 w-3.5" />
              {t("New account", "حساب جديد")}
            </Button>
          )}
          {tab === "trainees" && (
            <Button size="sm" onClick={() => setTraineeDialog(true)}>
              <Plus className="h-3.5 w-3.5" />
              {t("New trainee", "متدرب جديد")}
            </Button>
          )}
          {tab === "companies" && (
            <Button size="sm" onClick={() => setCompanyDialog(true)}>
              <Plus className="h-3.5 w-3.5" />
              {t("New company", "شركة جديدة")}
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="panel p-10 text-center text-sm subtle">{t("Loading administration data…", "جارٍ تحميل بيانات الإدارة…")}</div>
      ) : (
        <>
          {tab === "users" && (
            <div className="panel overflow-hidden p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3 text-start font-semibold">{t("Account", "الحساب")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Role", "الدور")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Language", "اللغة")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Status", "الحالة")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Last sign-in", "آخر دخول")}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((user) => (
                      <tr key={user.id} className="border-b border-line-soft/70 last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-100">
                            {user.fullName}
                            {user.id === currentUserId && (
                              <span className="ms-2 rounded bg-ember/15 px-1.5 py-0.5 text-[9px] font-bold text-ember">
                                {t("YOU", "أنت")}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500">{user.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={ROLE_TONE[user.role] ?? "slate"}>
                            {t(ROLE_LABEL[user.role]?.en ?? user.role, ROLE_LABEL[user.role]?.ar ?? user.role)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          {user.locale === "en" ? t("English", "الإنجليزية") : t("Arabic", "العربية")}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => toggleUser(user)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                              user.isActive
                                ? "border-mint/35 bg-mint/10 text-mint"
                                : "border-rose/35 bg-rose/10 text-rose",
                            )}
                          >
                            {user.isActive ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                            {user.isActive ? t("Active", "نشط") : t("Disabled", "معطّل")}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">{fmtDate(user.lastLoginAt, lang)}</td>
                        <td className="px-4 py-3 text-end">
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="ghost" onClick={() => openPasswordReset(user)}>
                              <KeyRound className="h-3.5 w-3.5" />
                              {t("Reset password", "إعادة تعيين")}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => openEditUser(user)}>
                              <Pencil className="h-3.5 w-3.5" />
                              {t("Edit", "تعديل")}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => deleteUser(user)}
                              disabled={user.id === currentUserId}
                              title={
                                user.id === currentUserId
                                  ? t("You cannot delete your own account", "لا يمكنك حذف حسابك الحالي")
                                  : undefined
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {t("Delete", "حذف")}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredUsers.length === 0 && (
                <div className="p-6">
                  <EmptyState icon={<Users className="h-7 w-7" />} title={t("No accounts match", "لا توجد حسابات مطابقة")} />
                </div>
              )}
            </div>
          )}

          {tab === "trainees" && (
            <div className="panel overflow-hidden p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3 text-start font-semibold">{t("Employee ID", "الرقم الوظيفي")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Name", "الاسم")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Company", "الشركة")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Contact", "التواصل")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Status", "الحالة")}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTrainees.map((trainee) => (
                      <tr key={trainee.id} className="border-b border-line-soft/70 last:border-0">
                        <td className="px-4 py-3 font-mono text-xs text-slate-300">{trainee.employeeId}</td>
                        <td className="px-4 py-3">
                          <p className="text-[13px] font-semibold text-slate-100">{trainee.fullName}</p>
                          {trainee.fullNameAr && <p className="text-[11px] text-slate-500" dir="rtl">{trainee.fullNameAr}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          {trainee.company ? t(trainee.company.name, trainee.company.nameAr ?? trainee.company.name) : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          <p>{trainee.email ?? "—"}</p>
                          {trainee.phone && <p className="text-slate-500">{trainee.phone}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => toggleTrainee(trainee)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                              trainee.isActive
                                ? "border-mint/35 bg-mint/10 text-mint"
                                : "border-rose/35 bg-rose/10 text-rose",
                            )}
                          >
                            {trainee.isActive ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                            {trainee.isActive ? t("Active", "نشط") : t("Disabled", "معطّل")}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <Button size="sm" variant="danger" onClick={() => deleteTrainee(trainee)}>
                            <Trash2 className="h-3.5 w-3.5" />
                            {t("Delete", "حذف")}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredTrainees.length === 0 && (
                <div className="p-6">
                  <EmptyState icon={<Users className="h-7 w-7" />} title={t("No trainees match", "لا يوجد متدربون مطابقون")} />
                </div>
              )}
            </div>
          )}

          {tab === "companies" && (
            <div className="panel overflow-hidden p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3 text-start font-semibold">{t("Reference", "المرجع")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Company", "الشركة")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Contact", "التواصل")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Trainees", "المتدربون")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Assignments", "التكليفات")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {companies.map((company) => (
                      <tr key={company.id} className="border-b border-line-soft/70 last:border-0">
                        <td className="px-4 py-3 font-mono text-xs text-slate-300">{company.refNumber}</td>
                        <td className="px-4 py-3">
                          <p className="text-[13px] font-semibold text-slate-100">{company.name}</p>
                          {company.nameAr && <p className="text-[11px] text-slate-500" dir="rtl">{company.nameAr}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          <p>{company.contact ?? "—"}</p>
                          <p className="text-slate-500">{company.email ?? company.phone ?? ""}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-bold tabular-nums text-slate-200">{company._count.trainees}</td>
                        <td className="px-4 py-3 text-xs font-bold tabular-nums text-slate-200">{company._count.assignments}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {companies.length === 0 && (
                <div className="p-6">
                  <EmptyState icon={<Building2 className="h-7 w-7" />} title={t("No companies yet", "لا توجد شركات بعد")} />
                </div>
              )}
            </div>
          )}

          {tab === "defaults" && (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="panel space-y-3 p-5 lg:col-span-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Settings2 className="h-4 w-4 text-ember" />
                  {t("Simulator defaults", "افتراضيات المحاكي")}
                </div>
                <p className="text-xs leading-5 subtle">
                  {t(
                    "These values pre-fill every new scenario. Trainers can still override them per scenario before submitting for review.",
                    "تُستخدم هذه القيم مبدئياً في كل سيناريو جديد. يمكن للمدرب تجاوزها لكل سيناريو قبل الإرسال للمراجعة.",
                  )}
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>{t("Default duration (minutes)", "المدة الافتراضية (دقائق)")}</Label>
                    <Input
                      type="number"
                      min={1}
                      max={240}
                      value={defaults.durationMinutes}
                      onChange={(event) => setDefaults((current) => ({ ...current, durationMinutes: Number(event.target.value) }))}
                    />
                  </div>
                  <div>
                    <Label>{t("Default pass score (%)", "درجة النجاح الافتراضية (%)")}</Label>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={defaults.passScore}
                      onChange={(event) => setDefaults((current) => ({ ...current, passScore: Number(event.target.value) }))}
                    />
                  </div>
                  <div>
                    <Label>{t("Default attempts", "المحاولات الافتراضية")}</Label>
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={defaults.maxAttempts}
                      onChange={(event) => setDefaults((current) => ({ ...current, maxAttempts: Number(event.target.value) }))}
                    />
                  </div>
                  <div>
                    <Label>{t("Default retake cooldown (hours)", "فترة الانتظار الافتراضية (ساعات)")}</Label>
                    <Input
                      type="number"
                      min={0}
                      max={720}
                      value={defaults.retakeCooldownHours}
                      onChange={(event) =>
                        setDefaults((current) => ({ ...current, retakeCooldownHours: Number(event.target.value) }))
                      }
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 rounded-lg border border-line-soft px-3 py-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={defaults.criticalFailEnabled}
                    onChange={(event) =>
                      setDefaults((current) => ({ ...current, criticalFailEnabled: event.target.checked }))
                    }
                    className="accent-[#ff6b2c]"
                  />
                  {t(
                    "Flag critical safety errors by default",
                    "تمييز أخطاء السلامة الحرجة افتراضيًا",
                  )}
                </label>

                {/* Global grading mode: one switch for everyone. */}
                <div className="space-y-2 rounded-lg border border-line-soft px-3 py-2.5">
                  <p className="text-xs font-bold text-white">
                    {t("Grading mode (applies to everyone)", "وضع التصحيح (يطبّق على الجميع)")}
                  </p>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("Grading mode", "وضع التصحيح")}>
                    {(
                      [
                        {
                          value: "graded",
                          en: "Graded test",
                          ar: "اختبار بدرجة",
                          hintEn: "One attempt, final grade and pass/fail.",
                          hintAr: "محاولة واحدة، درجة نهائية ونجاح/رسوب.",
                        },
                        {
                          value: "training",
                          en: "Training only — no grade",
                          ar: "تدريب فقط — بدون درجة",
                          hintEn: "Feedback only, no pass/fail, retry open.",
                          hintAr: "ملاحظات فقط، بدون نجاح/رسوب، والإعادة مفتوحة.",
                        },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={defaults.gradingMode === option.value}
                        onClick={() =>
                          setDefaults((current) => ({ ...current, gradingMode: option.value }))
                        }
                        className={cn(
                          "rounded-lg border px-3 py-2 text-start",
                          defaults.gradingMode === option.value
                            ? "border-ember bg-ember/15 text-white"
                            : "border-line-soft text-slate-400 hover:text-white",
                        )}
                      >
                        <span className="block text-xs font-bold">{t(option.en, option.ar)}</span>
                        <span className="mt-0.5 block text-[11px] leading-4 subtle">
                          {t(option.hintEn, option.hintAr)}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] leading-5 subtle">
                    {defaults.gradingMode === "training"
                      ? t(
                          "Trainees see their feedback, strengths and areas to improve, with «Training» instead of a grade. Questions below appear as a review with no grade effect.",
                          "يرى المتدرب ملاحظاته ونقاط القوة ومجالات التحسين، مع «تدريب» بدل الدرجة. وتظهر الأسئلة بالأسفل كمراجعة بدون أثر على أي درجة.",
                        )
                      : t(
                          "The final grade combines the simulator and the questions using the weight below.",
                          "تُحسب الدرجة النهائية من المحاكي والأسئلة حسب النسبة بالأسفل.",
                        )}
                  </p>
                </div>

                {/* Simulator weight vs questions (graded mode). */}
                <div
                  className={cn(
                    "space-y-2 rounded-lg border border-line-soft px-3 py-2.5",
                    defaults.gradingMode === "training" && "opacity-50",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-white">
                      {t("Simulator weight in the final grade", "نسبة المحاكي من الدرجة النهائية")}
                    </p>
                    <p className="text-xs font-bold tabular-nums text-slate-200">
                      {t("Simulator", "المحاكي")} {defaults.simulatorWeightPercent}% ·{" "}
                      {t("Questions", "الأسئلة")} {100 - defaults.simulatorWeightPercent}%
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={defaults.simulatorWeightPercent}
                      disabled={defaults.gradingMode === "training"}
                      onChange={(event) =>
                        setDefaults((current) => ({
                          ...current,
                          simulatorWeightPercent: Number(event.target.value),
                        }))
                      }
                      className="min-w-0 flex-1 accent-[#ff6b2c]"
                      aria-label={t("Simulator weight percent", "نسبة المحاكي بالمئة")}
                    />
                    <div className="flex shrink-0 items-center gap-1">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={defaults.simulatorWeightPercent}
                        disabled={defaults.gradingMode === "training"}
                        onChange={(event) =>
                          setDefaults((current) => ({
                            ...current,
                            simulatorWeightPercent: Math.min(
                              100,
                              Math.max(0, Number(event.target.value) || 0),
                            ),
                          }))
                        }
                        className="w-20"
                        aria-label={t("Simulator weight percent", "نسبة المحاكي بالمئة")}
                      />
                      <span className="text-xs font-bold text-slate-400">%</span>
                    </div>
                  </div>
                  <p className="text-[11px] leading-5 subtle">
                    {defaults.gradingMode === "training"
                      ? t(
                          "Not used in training mode — there is no final grade.",
                          "لا تُستخدم في وضع التدريب — لا توجد درجة نهائية.",
                        )
                      : defaults.simulatorWeightPercent === 100
                        ? t(
                            "At 100% the questions are not shown at all, even when enabled below.",
                            "عند 100% لا تظهر الأسئلة إطلاقًا، حتى لو كانت مفعّلة بالأسفل.",
                          )
                        : defaults.simulatorWeightPercent === 0
                          ? t(
                              "At 0% the final grade comes from the questions only — pass/fail is the final combined score (70+).",
                              "عند 0% تأتي الدرجة النهائية من الأسئلة فقط — والنجاح/الرسوب بالدرجة النهائية المجموعة (70 فأعلى).",
                            )
                          : t(
                              "Applies when the questions below are enabled. Runs already submitted keep the weight they started with.",
                              "تُطبّق عند تفعيل الأسئلة بالأسفل. والمحاولات المُرسلة تحتفظ بالنسب التي بدأت بها.",
                            )}
                  </p>
                </div>

                <label className="flex items-center gap-2 rounded-lg border border-line-soft px-3 py-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={defaults.questionsEnabled}
                    onChange={(event) =>
                      setDefaults((current) => ({ ...current, questionsEnabled: event.target.checked }))
                    }
                    className="accent-[#ff6b2c]"
                  />
                  {defaults.gradingMode === "training"
                    ? t(
                        "Show knowledge questions after the 3D simulator as a training review (no grade effect).",
                        "إظهار أسئلة معرفية بعد المحاكي ثلاثي الأبعاد كمراجعة تدريبية (بدون أثر على أي درجة).",
                      )
                    : t(
                        `Show knowledge questions after the 3D simulator (final = ${defaults.simulatorWeightPercent}% simulator + ${100 - defaults.simulatorWeightPercent}% questions). Off = simulator score only.`,
                        `إظهار أسئلة معرفية بعد المحاكي ثلاثي الأبعاد (النتيجة = ${defaults.simulatorWeightPercent}% محاكي + ${100 - defaults.simulatorWeightPercent}% أسئلة). الإيقاف = درجة المحاكي فقط.`,
                      )}
                </label>

                <label className="flex items-start gap-2 rounded-lg border border-line-soft px-3 py-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={defaults.welcomeVoiceEnabled}
                    onChange={(event) =>
                      setDefaults((current) => ({ ...current, welcomeVoiceEnabled: event.target.checked }))
                    }
                    className="mt-0.5 accent-[#ff6b2c]"
                  />
                  <span>
                    <span className="block font-bold text-white">
                      {t("Welcome voice before the test", "صوت الترحيب قبل الاختبار")}
                    </span>
                    <span className="mt-0.5 block leading-5 subtle">
                      {t(
                        "On by default. Trainees see a play/stop button in the simulator entry menu (Arabic or English, following their language) and can stop it themselves. Switch it off here to hide it for everyone in all fire rooms and Defensive Driving — other simulator sounds are not affected.",
                        "مفعّل افتراضيًا. يرى المتدرب زر تشغيل/إيقاف في قائمة دخول المحاكي (عربي أو إنجليزي حسب لغته) ويقدر يوقفه بنفسه. أوقفه من هنا ليختفي عن الجميع في كل غرف الحريق والقيادة الوقائية — ولا تتأثر أصوات المحاكي الأخرى.",
                      )}
                    </span>
                  </span>
                </label>

                <div className="rounded-lg border border-line-soft px-3 py-2.5">
                  <label className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                    <span className="font-bold text-white">
                      {t("Random questions per attempt", "عدد الأسئلة العشوائية لكل محاولة")}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      step={1}
                      value={defaults.questionsPerAttempt}
                      onChange={(event) =>
                        setDefaults((current) => ({
                          ...current,
                          questionsPerAttempt: Math.min(200, Math.max(0, Number(event.target.value) || 0)),
                        }))
                      }
                      className="w-24 rounded-md border border-line-soft bg-transparent px-2 py-1.5 text-center text-sm text-white"
                    />
                    <span className="flex gap-1.5">
                      {[10, 20, 30, 0].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setDefaults((current) => ({ ...current, questionsPerAttempt: count }))}
                          className={`rounded-md border px-2.5 py-1.5 text-xs ${defaults.questionsPerAttempt === count ? "border-[#ff6b2c] text-white" : "border-line-soft text-slate-300"}`}
                        >
                          {count === 0 ? t("All", "الكل") : count}
                        </button>
                      ))}
                    </span>
                  </label>
                  <p className="mt-1.5 text-[11px] leading-5 subtle">
                    {t(
                      "Each trainee is drawn a different balanced set from the bank (fire and Defensive Driving). 0 = all questions. The set is fixed for the attempt, so refreshing never changes it. Default 20.",
                      "يُسحب لكل متدرب مجموعة مختلفة ومتوازنة من البنك (الحريق والقيادة الوقائية). 0 = كل الأسئلة. المجموعة ثابتة للمحاولة فلا تتغير بالتحديث. الافتراضي 20.",
                    )}
                  </p>
                </div>

                <div className="space-y-3 rounded-xl border border-line-soft p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-white">
                        {t("Post-simulator questions", "أسئلة ما بعد المحاكي")}
                        {` (${defaults.sim3dQuestions.length}) · `}
                        {t(
                          `Total ${sim3dBankTotalPoints(defaults.sim3dQuestions)} points`,
                          `المجموع ${sim3dBankTotalPoints(defaults.sim3dQuestions)} نقطة`,
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-5 subtle">
                        {t(
                          "Edit the questions trainees answer after the simulator — as many as you need, each with its own points and optional image. Mark the correct answer with the circle. Saved with Save defaults below; attempts already answering keep the questions they started with.",
                          "عدّل الأسئلة التي يجيب عنها المتدرب بعد المحاكي — بالعدد الذي تحتاجه، ولكل سؤال درجته وصورة اختيارية. حدّد الإجابة الصحيحة بالدائرة. تُحفظ مع «حفظ الافتراضيات» بالأسفل، والمحاولات الجارية تحتفظ بأسئلتها كما بدأت.",
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setQuestions(cloneSim3dQuestions(SIM3D_QUESTIONS))}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t("Reset to default questions", "استعادة الأسئلة الافتراضية")}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={addQuestion}>
                        <Plus className="h-3.5 w-3.5" />
                        {t("Add question", "إضافة سؤال")}
                      </Button>
                    </div>
                  </div>

                  {defaults.sim3dQuestions.map((question, qIndex) => (
                    <div key={question.id} className="space-y-2 rounded-lg border border-line-soft/70 bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-200">
                          {t(`Question ${qIndex + 1}`, `السؤال ${qIndex + 1}`)}
                        </p>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeQuestion(qIndex)}
                          disabled={defaults.sim3dQuestions.length <= SIM3D_QUESTIONS_MIN}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t("Delete question", "حذف السؤال")}
                        </Button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <Label>{t("Question (Arabic)", "السؤال (عربي)")}</Label>
                          <Textarea
                            dir="rtl"
                            className="min-h-14"
                            value={question.textAr}
                            onChange={(event) => patchQuestion(qIndex, { textAr: event.target.value })}
                          />
                        </div>
                        <div>
                          <Label>{t("Question (English)", "السؤال (إنجليزي)")}</Label>
                          <Textarea
                            dir="ltr"
                            className="min-h-14"
                            value={question.textEn}
                            onChange={(event) => patchQuestion(qIndex, { textEn: event.target.value })}
                          />
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                        <div>
                          <Label>{t("Points for this question", "درجة هذا السؤال")}</Label>
                          <Input
                            type="number"
                            min={0.5}
                            step="any"
                            value={question.points ?? 1}
                            onChange={(event) =>
                              patchQuestion(qIndex, { points: Number(event.target.value) })
                            }
                          />
                        </div>
                        <div>
                          <Label>{t("Question image (optional)", "صورة السؤال (اختيارية)")}</Label>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white">
                              <ImagePlus className="h-3.5 w-3.5" />
                              {imageBusyIndex === qIndex
                                ? t("Compressing…", "جارٍ الضغط…")
                                : t("Upload from device", "رفع من الجهاز")}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                disabled={imageBusyIndex === qIndex}
                                onChange={(event) => {
                                  void uploadQuestionImage(qIndex, event.target.files?.[0]);
                                  event.target.value = "";
                                }}
                              />
                            </label>
                            <Input
                              dir="ltr"
                              placeholder={t("…or paste an https image link", "…أو الصق رابط صورة https")}
                              value={
                                question.imageUrl && !question.imageUrl.startsWith("data:")
                                  ? question.imageUrl
                                  : ""
                              }
                              onChange={(event) =>
                                patchQuestion(qIndex, {
                                  imageUrl: event.target.value.trim() || null,
                                })
                              }
                              className="min-w-40 flex-1"
                            />
                            {question.imageUrl && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => patchQuestion(qIndex, { imageUrl: null })}
                              >
                                <X className="h-3.5 w-3.5" />
                                {t("Remove image", "حذف الصورة")}
                              </Button>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-4 subtle">
                            {question.imageUrl?.startsWith("data:")
                              ? t(
                                  "Uploaded image — compressed in your browser and saved with the settings.",
                                  "صورة مرفوعة — ضُغطت في متصفحك وتُحفظ مع الإعدادات.",
                                )
                              : t(
                                  "Uploads are compressed automatically (~1280px, ~300KB). Links must start with https://",
                                  "تُضغط الصور المرفوعة تلقائيًا (~1280px و~300KB). ويجب أن تبدأ الروابط بـ https://",
                                )}
                          </p>
                          {question.imageUrl && (
                            // Admin preview of the exact image trainees see.
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={question.imageUrl}
                              alt={t(`Image for question ${qIndex + 1}`, `صورة السؤال ${qIndex + 1}`)}
                              className="mt-2 max-h-48 w-full rounded-lg border border-line-soft object-contain"
                              loading="lazy"
                            />
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-400">
                        {t("Options — select the correct answer", "الخيارات — حدّد الإجابة الصحيحة")}
                      </p>
                      {question.options.map((option, oIndex) => (
                        <div key={option.id} className="flex items-start gap-2">
                          <input
                            type="radio"
                            name={`correct-${question.id}`}
                            checked={question.correctId === option.id}
                            onChange={() => patchQuestion(qIndex, { correctId: option.id })}
                            className="mt-2.5 shrink-0 accent-[#2fbf71]"
                            aria-label={t(
                              `Mark option ${oIndex + 1} correct`,
                              `تحديد الخيار ${oIndex + 1} كإجابة صحيحة`,
                            )}
                          />
                          <div className="grid flex-1 gap-2 sm:grid-cols-2">
                            <Input
                              dir="rtl"
                              placeholder={t("Option in Arabic", "الخيار بالعربي")}
                              value={option.ar}
                              onChange={(event) => patchOption(qIndex, oIndex, { ar: event.target.value })}
                            />
                            <Input
                              dir="ltr"
                              placeholder={t("Option in English", "الخيار بالإنجليزي")}
                              value={option.en}
                              onChange={(event) => patchOption(qIndex, oIndex, { en: event.target.value })}
                            />
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeOption(qIndex, oIndex)}
                            disabled={question.options.length <= SIM3D_OPTIONS_MIN}
                            aria-label={t(`Delete option ${oIndex + 1}`, `حذف الخيار ${oIndex + 1}`)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => addOption(qIndex)}
                        disabled={question.options.length >= SIM3D_OPTIONS_MAX}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t("Add option", "إضافة خيار")}
                      </Button>
                    </div>
                  ))}
                </div>

                <details className="space-y-2 rounded-xl border border-line-soft p-3">
                  <summary className="cursor-pointer text-xs font-bold text-white">
                    {t(
                      `Fire-book questions (SAF02) — ${FIRE_BOOK_QUESTIONS.length} questions, 5 points each, mapped to rooms`,
                      `أسئلة كتاب الحريق (SAF02) — ${FIRE_BOOK_QUESTIONS.length} سؤالًا، 5 نقاط لكل سؤال، موزعة على الغرف`,
                    )}
                  </summary>
                  <p className="text-[11px] leading-5 subtle">
                    {t(
                      "Approved from the course book. Kitchen-mapped questions are in the editable bank above; every fire room also receives its mapped questions after the simulator. General questions go to all fire rooms.",
                      "معتمدة من كتاب الدورة. أسئلة المطبخ موجودة في البنك القابل للتحرير أعلاه، وكل غرفة حريق تستقبل أسئلتها الموزعة بعد المحاكي، والأسئلة العامة لكل غرف الحريق.",
                    )}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {FIRE_BOOK_QUESTIONS.map((question) => (
                      <div key={question.id} className="flex gap-2 rounded-lg border border-line-soft/70 bg-black/20 p-2">
                        {question.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={question.imageUrl} alt="" className="h-16 w-12 shrink-0 rounded object-cover" loading="lazy" />
                        )}
                        <div className="min-w-0 text-[11px] leading-5">
                          <p className="font-semibold text-slate-200">{question.textAr}</p>
                          <p className="subtle">
                            {question.rooms.length >= FIRE_ROOM_CODES.length
                              ? t("All fire rooms", "كل غرف الحريق")
                              : question.rooms.join(", ")}
                            {` · ${t("Book page", "صفحة الكتاب")} ${question.sourcePage} · 5 ${t("points", "نقاط")}`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>

                <details className="space-y-2 rounded-xl border border-line-soft p-3">
                  <summary className="cursor-pointer text-xs font-bold text-white">
                    {t(
                      `Defensive Driving questions (SAF18) — ${DRIVING_SAF18_QUESTIONS.length + 10} questions total (10 original + ${DRIVING_SAF18_QUESTIONS.length} new, 5 points each)`,
                      `أسئلة القيادة الوقائية (SAF18) — ${DRIVING_SAF18_QUESTIONS.length + 10} سؤالًا إجمالًا (10 أصلية + ${DRIVING_SAF18_QUESTIONS.length} جديدة، 5 نقاط لكل سؤال جديد)`,
                    )}
                  </summary>
                  <p className="text-[11px] leading-5 subtle">
                    {t(
                      "Approved from the SAF18 course material. Shown only after the Defensive Driving simulator; fire rooms are unaffected.",
                      "معتمدة من مادة SAF18. تظهر بعد محاكي القيادة الوقائية فقط، ولا تصل لغرف الحريق.",
                    )}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {DRIVING_SAF18_QUESTIONS.map((question) => (
                      <div key={question.id} className="flex gap-2 rounded-lg border border-line-soft/70 bg-black/20 p-2">
                        {question.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={question.imageUrl} alt="" className="h-16 w-12 shrink-0 rounded object-cover" loading="lazy" />
                        )}
                        <div className="min-w-0 text-[11px] leading-5">
                          <p className="font-semibold text-slate-200">{question.textAr}</p>
                          <p className="subtle">
                            {t(question.topicEn, question.topicAr)}
                            {` · ${t("Slide", "شريحة")} ${question.sourceSlide} · 5 ${t("points", "نقاط")}`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>

                {dialogError && (
                  <div className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">{dialogError}</div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <Button variant="ghost" onClick={() => setDefaults(initialDefaults)}>
                    {t("Reset form", "إعادة تعيين النموذج")}
                  </Button>
                  <Button onClick={saveDefaults} loading={dialogBusy}>
                    <Save className="h-4 w-4" />
                    {t("Save defaults", "حفظ الافتراضيات")}
                  </Button>
                </div>
              </div>

              <div className="panel p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <ShieldCheck className="h-4 w-4 text-mint" />
                  {t("Publishing rules", "قواعد النشر")}
                </div>
                <ul className="mt-3 space-y-2 text-[11px] leading-5 subtle">
                  <li>• {t("Trainers create and edit drafts, then submit them for review.", "المدربون ينشئون المسودات ويعدّلونها ثم يرسلونها للمراجعة.")}</li>
                  <li>• {t("Reviewers approve or return with written notes.", "المراجعون يعتمدون أو يعيدون مع ملاحظات مكتوبة.")}</li>
                  <li>• {t("Only the administrator can publish, and only from an approved state.", "مسؤول النظام وحده ينشر، وفقط من حالة معتمدة.")}</li>
                  <li>• {t("Publishing a revision archives the previous live version.", "نشر نسخة جديدة يؤرشف النسخة المنشورة السابقة.")}</li>
                  <li>• {t("Correct answers never reach the trainee browser before submission.", "الإجابات الصحيحة لا تصل إلى متصفح المتدرب قبل التسليم.")}</li>
                </ul>
              </div>
            </div>
          )}

          {tab === "audit" && (
            <div className="panel overflow-hidden p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3 text-start font-semibold">{t("When", "الوقت")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Actor", "المستخدم")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Action", "الإجراء")}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t("Description", "الوصف")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.map((row) => (
                      <tr key={row.id} className="border-b border-line-soft/70 last:border-0">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">{fmtDate(row.createdAt, lang)}</td>
                        <td className="px-4 py-3 text-xs text-slate-300">{row.userName ?? "—"}</td>
                        <td className="px-4 py-3">
                          <Badge tone="slate">{row.action}</Badge>
                          <span className="ms-1.5 text-[10px] text-slate-500">{row.entity}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          <p>{row.description}</p>
                          {row.reason && <p className="mt-0.5 text-[11px] text-amber">{row.reason}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {audit.length === 0 && (
                <div className="p-6">
                  <EmptyState icon={<History className="h-7 w-7" />} title={t("No audit entries yet", "لا توجد سجلات تدقيق بعد")} />
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ── User dialog ───────────────────────────────────────────────────── */}
      <Modal
        open={Boolean(userDialog)}
        onClose={() => setUserDialog(null)}
        title={userDialog === "new" ? t("New account", "حساب جديد") : t("Edit account", "تعديل الحساب")}
      >
        <div className="space-y-3">
          <div>
            <Label>{t("Full name", "الاسم الكامل")}</Label>
            <Input
              value={userForm.fullName}
              onChange={(event) => setUserForm((current) => ({ ...current, fullName: event.target.value }))}
            />
          </div>
          <div>
            <Label>{t("Email", "البريد الإلكتروني")}</Label>
            <Input
              type="email"
              dir="ltr"
              value={userForm.email}
              onChange={(event) => setUserForm((current) => ({ ...current, email: event.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("Role", "الدور")}</Label>
              <Select
                value={userForm.role}
                onChange={(event) => setUserForm((current) => ({ ...current, role: event.target.value }))}
              >
                <option value="TRAINER">{t("Trainer", "مدرب")}</option>
                <option value="REVIEWER">{t("Reviewer", "مراجع فني")}</option>
                <option value="ADMIN">{t("Administrator", "مسؤول النظام")}</option>
              </Select>
            </div>
            <div>
              <Label>{t("Interface language", "لغة الواجهة")}</Label>
              <Select
                value={userForm.locale}
                onChange={(event) => setUserForm((current) => ({ ...current, locale: event.target.value }))}
              >
                <option value="ar">{t("Arabic", "العربية")}</option>
                <option value="en">{t("English", "الإنجليزية")}</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>
              {userDialog === "new"
                ? t("Password (min 8 characters)", "كلمة المرور (8 أحرف على الأقل)")
                : t("New password (leave empty to keep)", "كلمة مرور جديدة (اتركها فارغة للإبقاء)")}
            </Label>
            <div className="relative">
              <Input
                type={showUserPassword ? "text" : "password"}
                dir="ltr"
                value={userForm.password}
                onChange={(event) => setUserForm((current) => ({ ...current, password: event.target.value }))}
                placeholder="••••••••"
                className="px-9"
              />
              <button
                type="button"
                onClick={() => setShowUserPassword((visible) => !visible)}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-burgundy"
                aria-label={showUserPassword ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}
              >
                {showUserPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {userDialog !== "new" && (
            <label className="flex items-center gap-2 rounded-lg border border-line-soft px-3 py-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={userForm.isActive}
                onChange={(event) => setUserForm((current) => ({ ...current, isActive: event.target.checked }))}
                className="accent-[#34d399]"
              />
              {t("Account is active", "الحساب نشط")}
            </label>
          )}
          {dialogError && <div className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">{dialogError}</div>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setUserDialog(null)}>
              {t("Cancel", "إلغاء")}
            </Button>
            <Button onClick={saveUser} loading={dialogBusy}>
              <KeyRound className="h-4 w-4" />
              {userDialog === "new" ? t("Create account", "إنشاء الحساب") : t("Save changes", "حفظ التغييرات")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Administrator password reset dialog ───────────────────────────── */}
      <Modal
        open={Boolean(passwordResetDialog)}
        onClose={() => setPasswordResetDialog(null)}
        title={t("Reset staff password", "إعادة تعيين كلمة مرور الموظف")}
      >
        {passwordResetDialog && (
          <div className="space-y-3">
            <div className="rounded-xl border border-amber/30 bg-amber/10 p-3 text-xs text-amber">
              {t("This immediately replaces the password for", "سيستبدل هذا كلمة المرور فوراً للحساب")}{" "}
              <strong dir="ltr">{passwordResetDialog.email}</strong>
            </div>
            <div>
              <Label>{t("New password (min 8 characters)", "كلمة المرور الجديدة (8 أحرف على الأقل)")}</Label>
              <div className="relative">
                <Input type={showResetPassword ? "text" : "password"} dir="ltr" className="px-9" value={passwordResetValue} onChange={(event) => setPasswordResetValue(event.target.value)} />
                <button type="button" onClick={() => setShowResetPassword((visible) => !visible)} className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-burgundy" aria-label={showResetPassword ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}>{showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </div>
            <div>
              <Label>{t("Confirm password", "تأكيد كلمة المرور")}</Label>
              <div className="relative">
                <Input type={showResetConfirm ? "text" : "password"} dir="ltr" className="px-9" value={passwordResetConfirm} onChange={(event) => setPasswordResetConfirm(event.target.value)} />
                <button type="button" onClick={() => setShowResetConfirm((visible) => !visible)} className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-burgundy" aria-label={showResetConfirm ? t("Hide password", "إخفاء كلمة المرور") : t("Show password", "إظهار كلمة المرور")}>{showResetConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </div>
            {dialogError && <div className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">{dialogError}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPasswordResetDialog(null)}>{t("Cancel", "إلغاء")}</Button>
              <Button onClick={resetUserPassword} loading={dialogBusy}><KeyRound className="h-4 w-4" />{t("Reset password", "إعادة تعيين كلمة المرور")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Trainee dialog ────────────────────────────────────────────────── */}
      <Modal open={traineeDialog} onClose={() => setTraineeDialog(false)} title={t("New trainee", "متدرب جديد")}>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("Employee ID", "الرقم الوظيفي")}</Label>
              <Input
                value={traineeForm.employeeId}
                onChange={(event) => setTraineeForm((current) => ({ ...current, employeeId: event.target.value }))}
                placeholder="GCC-1043"
              />
            </div>
            <div>
              <Label>{t("Company", "الشركة")}</Label>
              <Select
                value={traineeForm.companyId}
                onChange={(event) => setTraineeForm((current) => ({ ...current, companyId: event.target.value }))}
              >
                <option value="">{t("No company", "بدون شركة")}</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {t(company.name, company.nameAr ?? company.name)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("Full name (English)", "الاسم الكامل (إنجليزي)")}</Label>
              <Input
                value={traineeForm.fullName}
                onChange={(event) => setTraineeForm((current) => ({ ...current, fullName: event.target.value }))}
              />
            </div>
            <div>
              <Label>{t("Full name (Arabic)", "الاسم الكامل (عربي)")}</Label>
              <Input
                dir="rtl"
                value={traineeForm.fullNameAr}
                onChange={(event) => setTraineeForm((current) => ({ ...current, fullNameAr: event.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("Email (optional)", "البريد الإلكتروني (اختياري)")}</Label>
              <Input
                type="email"
                dir="ltr"
                value={traineeForm.email}
                onChange={(event) => setTraineeForm((current) => ({ ...current, email: event.target.value }))}
              />
            </div>
            <div>
              <Label>{t("Phone (optional)", "الهاتف (اختياري)")}</Label>
              <Input
                dir="ltr"
                value={traineeForm.phone}
                onChange={(event) => setTraineeForm((current) => ({ ...current, phone: event.target.value }))}
              />
            </div>
          </div>
          {dialogError && <div className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">{dialogError}</div>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTraineeDialog(false)}>
              {t("Cancel", "إلغاء")}
            </Button>
            <Button onClick={saveTrainee} loading={dialogBusy}>
              <Plus className="h-4 w-4" />
              {t("Add trainee", "إضافة المتدرب")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Company dialog ────────────────────────────────────────────────── */}
      <Modal open={companyDialog} onClose={() => setCompanyDialog(false)} title={t("New company", "شركة جديدة")}>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("Company name (English)", "اسم الشركة (إنجليزي)")}</Label>
              <Input
                value={companyForm.name}
                onChange={(event) => setCompanyForm((current) => ({ ...current, name: event.target.value }))}
              />
            </div>
            <div>
              <Label>{t("Company name (Arabic)", "اسم الشركة (عربي)")}</Label>
              <Input
                dir="rtl"
                value={companyForm.nameAr}
                onChange={(event) => setCompanyForm((current) => ({ ...current, nameAr: event.target.value }))}
              />
            </div>
          </div>
          <div>
            <Label>{t("Contact person", "مسؤول التواصل")}</Label>
            <Input
              value={companyForm.contact}
              onChange={(event) => setCompanyForm((current) => ({ ...current, contact: event.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("Email", "البريد الإلكتروني")}</Label>
              <Input
                type="email"
                dir="ltr"
                value={companyForm.email}
                onChange={(event) => setCompanyForm((current) => ({ ...current, email: event.target.value }))}
              />
            </div>
            <div>
              <Label>{t("Phone", "الهاتف")}</Label>
              <Input
                dir="ltr"
                value={companyForm.phone}
                onChange={(event) => setCompanyForm((current) => ({ ...current, phone: event.target.value }))}
              />
            </div>
          </div>
          {dialogError && <div className="rounded-lg border border-rose/35 bg-rose/10 px-3 py-2 text-xs text-rose">{dialogError}</div>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCompanyDialog(false)}>
              {t("Cancel", "إلغاء")}
            </Button>
            <Button onClick={saveCompany} loading={dialogBusy}>
              <Building2 className="h-4 w-4" />
              {t("Add company", "إضافة الشركة")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
