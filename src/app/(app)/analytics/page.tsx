"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { EmptyState, Input, Label, SectionTitle, Select, Stat } from "@/components/ui";
import { ProgressBar } from "@/components/bits";
import { api } from "@/lib/client/api";
import { useI18n } from "@/lib/i18n/context";

interface Analytics {
  isAdmin: boolean;
  summary: { attempts: number; gradedAttempts: number; trainingAttempts?: number; passRate: number; withdrawnRate: number; averageScore: number | null };
  deductions: Array<{ code: string; reasonAr: string; reasonEn: string; occurrences: number; attemptsAffected: number; affectedPercent: number; averagePoints: number }>;
  weakestTopics: Array<{ topicAr: string; topicEn: string; correct: number; total: number; wrong: number; correctPercent: number }>;
  byRoom: Array<{ code: string; title: string; titleAr: string; course: string; attempts: number; passRate: number; withdrawnRate: number; averageScore: number | null }>;
  trainers: Array<{ id: string; name: string }>;
}

export default function AnalyticsPage() {
  const { t, isAr } = useI18n();
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [course, setCourse] = useState("ALL");
  const [trainer, setTrainer] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (course !== "ALL") params.set("course", course);
      if (trainer !== "ALL") params.set("trainerId", trainer);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      setData(await api.get<Analytics>(`/api/simulations/analytics?${params.toString()}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not load analytics.", "تعذر تحميل التحليل."));
    } finally {
      setLoading(false);
    }
  }, [course, trainer, from, to, t]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <SectionTitle
        title={t("Trainer error analytics", "تحليل أخطاء المتدربين")}
        subtitle={t(
          "Most common simulator errors and weakest question topics — focus your next explanation where trainees actually struggle.",
          "أكثر أخطاء المحاكي تكرارًا وأضعف مواضيع الأسئلة — ركّز شرحك القادم حيث يتعثر المتدربون فعلًا.",
        )}
      />

      <div className="panel-flat mb-5 grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
        <div>
          <Label>{t("Course", "الدورة")}</Label>
          <Select value={course} onChange={(e) => setCourse(e.target.value)} className="w-full">
            <option value="ALL">{t("All courses", "كل الدورات")}</option>
            <option value="FIRE">{t("Fire Safety", "سلامة الحرائق")}</option>
            <option value="DRIVING">{t("Defensive Driving", "القيادة الوقائية")}</option>
          </Select>
        </div>
        {data?.isAdmin && (
          <div>
            <Label>{t("Trainer", "المدرب")}</Label>
            <Select value={trainer} onChange={(e) => setTrainer(e.target.value)} className="w-full">
              <option value="ALL">{t("All trainers", "كل المدربين")}</option>
              {data.trainers.map((row) => (
                <option key={row.id} value={row.id}>{row.id === "ADMINISTRATION" ? t("Administration", "الإدارة") : row.name}</option>
              ))}
            </Select>
          </div>
        )}
        <div>
          <Label>{t("From", "من تاريخ")}</Label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full" />
        </div>
        <div>
          <Label>{t("To", "إلى تاريخ")}</Label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-full" />
        </div>
      </div>

      {error && <p className="mb-4 rounded-xl border border-rose/30 bg-rose/10 px-4 py-3 text-sm text-rose">{error}</p>}
      {loading && !data ? (
        <p className="py-12 text-center text-sm subtle">{t("Loading…", "جارٍ التحميل…")}</p>
      ) : !data || data.summary.attempts === 0 ? (
        <EmptyState icon={<BarChart3 size={28} />} title={t("No submitted attempts yet", "لا محاولات مُسلّمة بعد")} hint={t("Analytics appear after trainees finish tests.", "يظهر التحليل بعد إنهاء المتدربين اختباراتهم.")} />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t("Graded attempts", "محاولات مُقيّمة")} value={data.summary.attempts} hint={data.summary.trainingAttempts ? t(`+ ${data.summary.trainingAttempts} training (no grade)`, `+ ${data.summary.trainingAttempts} تدريب (بدون درجة)`) : undefined} />
            <Stat label={t("Pass rate", "نسبة النجاح")} value={`${data.summary.passRate}%`} />
            <Stat label={t("Withdrawn", "منسحب")} value={`${data.summary.withdrawnRate}%`} />
            <Stat label={t("Average score", "متوسط الدرجة")} value={data.summary.averageScore ?? "—"} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="panel-flat p-4">
              <h2 className="mb-1 font-bold text-white">{t("Most common simulator errors", "أكثر أخطاء المحاكي تكرارًا")}</h2>
              <p className="mb-4 text-xs subtle">{t("% of attempts affected by each deduction", "نسبة المحاولات المتأثرة بكل خصم")}</p>
              <div className="space-y-4">
                {data.deductions.length === 0 && <p className="text-sm subtle">{t("No deductions recorded.", "لا خصومات مسجلة.")}</p>}
                {data.deductions.map((d) => (
                  <div key={d.code}>
                    <div className="mb-1 flex items-start justify-between gap-3 text-sm">
                      <span className="text-slate-200">{isAr ? d.reasonAr : d.reasonEn}</span>
                      <span className="shrink-0 font-bold text-white">{d.affectedPercent}%</span>
                    </div>
                    <ProgressBar value={d.affectedPercent} tone="bg-rose" />
                    <p className="mt-1 text-[11px] subtle">
                      {t(`${d.attemptsAffected} attempts • ${d.occurrences} times • avg −${d.averagePoints}`, `${d.attemptsAffected} محاولة • ${d.occurrences} مرة • متوسط الخصم −${d.averagePoints}`)}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel-flat p-4">
              <h2 className="mb-1 font-bold text-white">{t("Weakest question topics", "أضعف مواضيع الأسئلة")}</h2>
              <p className="mb-4 text-xs subtle">{t("Lowest correct-answer rate first", "الأقل نسبة إجابات صحيحة أولًا")}</p>
              <div className="space-y-4">
                {data.weakestTopics.length === 0 && <p className="text-sm subtle">{t("No question answers yet.", "لا إجابات أسئلة بعد.")}</p>}
                {data.weakestTopics.map((topic) => (
                  <div key={`${topic.topicEn}-${topic.topicAr}`}>
                    <div className="mb-1 flex items-start justify-between gap-3 text-sm">
                      <span className="text-slate-200">{isAr ? topic.topicAr : topic.topicEn}</span>
                      <span className="shrink-0 font-bold text-white">{topic.correctPercent}%</span>
                    </div>
                    <ProgressBar value={topic.correctPercent} tone="bg-amber" />
                    <p className="mt-1 text-[11px] subtle">
                      {t(`${topic.correct}/${topic.total} correct • ${topic.wrong} wrong`, `${topic.correct}/${topic.total} صحيحة • ${topic.wrong} خاطئة`)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="panel-flat mt-5 overflow-x-auto p-4">
            <h2 className="mb-4 font-bold text-white">{t("By room / course", "حسب الغرفة / الدورة")}</h2>
            <table className="w-full min-w-[560px] text-start text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-slate-500">
                  <th className="py-2 text-start font-semibold">{t("Room", "الغرفة")}</th>
                  <th className="py-2 text-start font-semibold">{t("Attempts", "المحاولات")}</th>
                  <th className="py-2 text-start font-semibold">{t("Pass", "ناجح")}</th>
                  <th className="py-2 text-start font-semibold">{t("Withdrawn", "منسحب")}</th>
                  <th className="py-2 text-start font-semibold">{t("Average", "المتوسط")}</th>
                </tr>
              </thead>
              <tbody>
                {data.byRoom.map((room) => (
                  <tr key={room.code} className="border-b border-line-soft">
                    <td className="py-2.5 text-slate-200">{isAr ? room.titleAr : room.title}</td>
                    <td className="py-2.5">{room.attempts}</td>
                    <td className="py-2.5">{room.passRate}%</td>
                    <td className="py-2.5">{room.withdrawnRate}%</td>
                    <td className="py-2.5">{room.averageScore ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
