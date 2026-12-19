import { describe, expect, it } from "vitest";
import {
  buildCompanyExportRows,
  buildCompanyWorkbook,
  companyQuestionsFromAnswers,
  COMPANY_IDENTITY_HEADERS,
} from "@/lib/simulations/company-export";

const answers = JSON.stringify({
  sim3dQuestions: {
    bank: [
      {
        id: "q1",
        textEn: "Goal?",
        textAr: "الهدف؟",
        options: [
          { id: "a", en: "Save lives", ar: "إنقاذ الأرواح" },
          { id: "b", en: "Run", ar: "الهرب" },
        ],
        correctId: "a",
        points: 5,
      },
      {
        id: "q2",
        textEn: "PASS P?",
        textAr: "حرف P؟",
        options: [{ id: "a", en: "Pull", ar: "اسحب" }],
        correctId: "a",
        points: 5,
      },
    ],
    detail: [
      { id: "q1", selectedId: "a", earnedPoints: 5 },
      { id: "q2", selectedId: "a", earnedPoints: 5 },
    ],
  },
});

describe("company Excel export", () => {
  it("keeps the company identity columns first and in order", () => {
    const rows = buildCompanyExportRows([]);
    expect(rows[0].slice(0, 20)).toEqual([...COMPANY_IDENTITY_HEADERS]);
    expect(rows[0][8]).toContain("Name");
    expect(rows[0][17]).toContain("City");
  });

  it("maps identity, dates, total and answer/feedback/points triplets", () => {
    const startedAt = new Date("2026-12-19T16:00:45Z");
    const submittedAt = new Date("2026-12-19T16:25:45Z");
    const rows = buildCompanyExportRows([
      {
        startedAt,
        submittedAt,
        email: null,
        totalPoints: 90,
        traineeName: "Dummy Trainee",
        nationalId: "1000000000",
        companyName: "Dummy Co",
        city: "Dammam الدمام",
        questions: companyQuestionsFromAnswers(answers),
      },
      {
        startedAt,
        submittedAt,
        email: "dummy@example.com",
        totalPoints: 70,
        traineeName: "Second Dummy",
        nationalId: "1000000001",
        companyName: "Dummy Co",
        city: "Riyadh الرياض",
        questions: companyQuestionsFromAnswers(answers).slice(0, 1),
      },
    ]);
    expect(rows[0]).toHaveLength(26);
    expect(rows[0][20]).toBe("Goal?\nالهدف؟");
    expect(rows[0][21]).toBe("Feedback - Goal?\nالهدف؟");
    expect(rows[0][22]).toBe("Points - Goal?\nالهدف؟");
    expect(rows[1].slice(0, 20)).toEqual([
      1, startedAt, submittedAt, "anonymous", null, 90, null, null,
      "Dummy Trainee", null, null, "1000000000", null, null,
      "Dummy Co", null, null, "Dammam الدمام", null, null,
    ]);
    expect(rows[1].slice(20)).toEqual([
      "Save lives / إنقاذ الأرواح", null, 5,
      "Pull / اسحب", null, 5,
    ]);
    // A question not drawn for this trainee stays blank, not zero.
    expect(rows[2].slice(23)).toEqual([null, null, null]);
  });

  it("writes a real xlsx package with Sheet1 and typed date/number cells", () => {
    const workbook = buildCompanyWorkbook([
      {
        startedAt: new Date("2026-12-19T16:00:45Z"),
        submittedAt: new Date("2026-12-19T16:25:45Z"),
        email: null,
        totalPoints: 90,
        traineeName: "Dummy Trainee",
        nationalId: "1000000000",
        companyName: "Dummy Co",
        city: "Dammam الدمام",
        questions: companyQuestionsFromAnswers(answers),
      },
    ]);
    expect(workbook.subarray(0, 2).toString()).toBe("PK");
    const text = workbook.toString("utf8");
    expect(text).toContain('name="Sheet1"');
    expect(text).toContain("xl/worksheets/sheet1.xml");
    expect(text).toContain('<c r="B2" s="1"><v>');
    expect(text).toContain('<c r="F2"><v>90</v></c>');
    expect(text).toContain("Dummy Trainee");
  });
});
