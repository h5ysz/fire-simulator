// Trainer error analytics: pure aggregation over submitted attempts.
// Simulator deductions come from answers.sim3d.deductions; question
// weakness from answers.sim3dQuestions.detail + the frozen bank's
// group/topic. No trainee identity is included in the output.
import { FIRE_BOOK_QUESTIONS } from "./fire-book-questions";
import { DRIVING_SAF18_QUESTIONS } from "./driving-questions";

export interface AnalyticsAttempt {
  scenarioCode: string;
  scenarioTitle: string;
  scenarioTitleAr: string;
  trainerId: string | null;
  trainerName: string;
  scorePercent: number | null;
  passed: boolean | null;
  withdrawn: boolean;
  grade: string | null;
  answers: string | null;
}

interface Deduction { code?: unknown; points?: unknown; reasonAr?: unknown; reasonEn?: unknown }
interface QuestionDetail { id?: unknown; correct?: unknown }
interface BankQuestion { id?: unknown; group?: unknown }

const fireTopic = (page: number) =>
  page <= 34
    ? { ar: "الحرائق وأسبابها", en: "Fires and their causes" }
    : page <= 52
      ? { ar: "عوامل التحكم في الإطفاء", en: "Extinguishing control factors" }
      : { ar: "أنظمة إطفاء الحرائق", en: "Fire extinguishing systems" };

const topicByQuestionId = new Map<string, { ar: string; en: string }>();
for (const q of FIRE_BOOK_QUESTIONS) topicByQuestionId.set(q.id, fireTopic(q.sourcePage));
for (const q of DRIVING_SAF18_QUESTIONS) topicByQuestionId.set(q.id, { ar: q.topicAr, en: q.topicEn });

function topicFor(id: string, group: string | undefined, scenarioCode: string) {
  const known = topicByQuestionId.get(id);
  if (known) return known;
  if (group?.startsWith("driving:")) {
    const en = group.slice("driving:".length);
    return { ar: en, en };
  }
  if (group === "fire-general") return { ar: "أساسيات الحريق العامة", en: "General fire basics" };
  if (group?.endsWith(":causes")) return fireTopic(20);
  if (group?.endsWith(":control")) return fireTopic(45);
  if (group?.endsWith(":systems")) return fireTopic(60);
  return scenarioCode === "DEFENSIVE_DRIVING"
    ? { ar: "القيادة الوقائية العامة", en: "General defensive driving" }
    : { ar: "أسئلة الغرفة", en: "Room questions" };
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export function buildTrainerAnalytics(attempts: AnalyticsAttempt[]) {
  const graded = attempts.filter((a) => a.grade !== "TRAINING");
  const passed = graded.filter((a) => a.passed && !a.withdrawn).length;
  const withdrawn = graded.filter((a) => a.withdrawn).length;
  const scored = graded.filter((a) => a.scorePercent != null);

  const deductionMap = new Map<string, {
    code: string; reasonAr: string; reasonEn: string;
    occurrences: number; attemptsAffected: Set<number>; totalPoints: number;
  }>();
  const topicMap = new Map<string, { topicAr: string; topicEn: string; correct: number; total: number }>();

  graded.forEach((attempt, attemptIndex) => {
    let parsed: { sim3d?: { deductions?: Deduction[] }; sim3dQuestions?: { detail?: QuestionDetail[]; bank?: BankQuestion[] } } = {};
    try { parsed = JSON.parse(attempt.answers ?? "{}"); } catch { parsed = {}; }
    for (const d of parsed.sim3d?.deductions ?? []) {
      const code = typeof d.code === "string" ? d.code : "UNKNOWN";
      const row = deductionMap.get(code) ?? {
        code,
        reasonAr: typeof d.reasonAr === "string" ? d.reasonAr : code,
        reasonEn: typeof d.reasonEn === "string" ? d.reasonEn : code,
        occurrences: 0, attemptsAffected: new Set<number>(), totalPoints: 0,
      };
      row.occurrences += 1;
      row.attemptsAffected.add(attemptIndex);
      row.totalPoints += typeof d.points === "number" ? d.points : 0;
      deductionMap.set(code, row);
    }
    const groupById = new Map((parsed.sim3dQuestions?.bank ?? []).map((q) => [String(q.id), typeof q.group === "string" ? q.group : undefined]));
    for (const detail of parsed.sim3dQuestions?.detail ?? []) {
      const id = String(detail.id ?? "");
      if (!id) continue;
      const topic = topicFor(id, groupById.get(id), attempt.scenarioCode);
      const key = `${topic.en}|${topic.ar}`;
      const row = topicMap.get(key) ?? { topicAr: topic.ar, topicEn: topic.en, correct: 0, total: 0 };
      row.total += 1;
      if (detail.correct === true) row.correct += 1;
      topicMap.set(key, row);
    }
  });

  const byRoomMap = new Map<string, AnalyticsAttempt[]>();
  for (const a of graded) {
    const list = byRoomMap.get(a.scenarioCode) ?? [];
    list.push(a);
    byRoomMap.set(a.scenarioCode, list);
  }
  const byRoom = [...byRoomMap.entries()].map(([code, rows]) => {
    const g = rows.filter((a) => a.grade !== "TRAINING");
    const p = g.filter((a) => a.passed && !a.withdrawn).length;
    const w = g.filter((a) => a.withdrawn).length;
    const s = g.filter((a) => a.scorePercent != null);
    return {
      code,
      title: rows[0].scenarioTitle,
      titleAr: rows[0].scenarioTitleAr,
      course: code === "DEFENSIVE_DRIVING" ? "DRIVING" : "FIRE",
      attempts: rows.length,
      passRate: pct(p, g.length),
      withdrawnRate: pct(w, g.length),
      averageScore: s.length ? Math.round(s.reduce((sum, a) => sum + (a.scorePercent ?? 0), 0) / s.length) : null,
    };
  }).sort((a, b) => b.attempts - a.attempts);

  const trainers = [...new Map(attempts.map((a) => [a.trainerId ?? "ADMINISTRATION", {
    id: a.trainerId ?? "ADMINISTRATION", name: a.trainerName,
  }])).values()].sort((a, b) => a.name.localeCompare(b.name));

  return {
    summary: {
      // Reconciled counts: attempts = graded attempts (the same set
      // byRoom/passRate use); training runs are reported separately
      // instead of inflating the headline total.
      attempts: graded.length,
      gradedAttempts: graded.length,
      trainingAttempts: attempts.length - graded.length,
      passRate: pct(passed, graded.length),
      withdrawnRate: pct(withdrawn, graded.length),
      averageScore: scored.length ? Math.round(scored.reduce((sum, a) => sum + (a.scorePercent ?? 0), 0) / scored.length) : null,
    },
    deductions: [...deductionMap.values()]
      .map((d) => ({
        code: d.code, reasonAr: d.reasonAr, reasonEn: d.reasonEn,
        occurrences: d.occurrences,
        attemptsAffected: d.attemptsAffected.size,
        affectedPercent: pct(d.attemptsAffected.size, graded.length),
        averagePoints: d.occurrences ? Math.round(Math.abs(d.totalPoints / d.occurrences) * 10) / 10 : 0,
      }))
      .sort((a, b) => b.attemptsAffected - a.attemptsAffected || b.occurrences - a.occurrences)
      .slice(0, 15),
    weakestTopics: [...topicMap.values()]
      .map((t) => ({ ...t, wrong: t.total - t.correct, correctPercent: pct(t.correct, t.total) }))
      .sort((a, b) => a.correctPercent - b.correctPercent || b.total - a.total)
      .slice(0, 15),
    byRoom,
    trainers,
  };
}
