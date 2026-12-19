import { describe, expect, it } from "vitest";
import {
  FIRE_BOOK_QUESTIONS,
  FIRE_ROOM_CODES,
  fireBookQuestionsFor,
} from "@/lib/simulations/fire-book-questions";
import { FIRE_BOOK_IMAGES } from "@/lib/simulations/fire-book-images";
import {
  getSim3dQuestions,
  validateSim3dQuestionBank,
  validateSim3dQuestionImage,
} from "@/lib/simulations/sim3d-questions";
import { normalizeSimulatorDefaults } from "@/lib/simulations/settings-defaults";

describe("SAF02 fire-book question bank", () => {
  it("has 38 unique bilingual questions, 5 points, 4 options, source pages", () => {
    expect(FIRE_BOOK_QUESTIONS).toHaveLength(38);
    expect(new Set(FIRE_BOOK_QUESTIONS.map((q) => q.id)).size).toBe(38);
    for (const question of FIRE_BOOK_QUESTIONS) {
      expect(question.points).toBe(5);
      expect(question.options).toHaveLength(4);
      expect(question.textAr.length).toBeGreaterThan(0);
      expect(question.textEn.length).toBeGreaterThan(0);
      expect(question.options.some((o) => o.id === question.correctId)).toBe(true);
      expect(question.sourcePage).toBeGreaterThanOrEqual(14);
      expect(question.sourcePage).toBeLessThanOrEqual(74);
      expect(question.rooms.length).toBeGreaterThan(0);
      for (const room of question.rooms) expect(FIRE_ROOM_CODES).toContain(room);
    }
  });

  it("every question image is bundled and validates", () => {
    for (const question of FIRE_BOOK_QUESTIONS) {
      expect(question.imageUrl).toMatch(/^\/fire-book\/page-\d+-\d+\.jpg$/);
      expect(validateSim3dQuestionImage(question.imageUrl).ok).toBe(true);
      expect(FIRE_BOOK_IMAGES[question.imageUrl!.split("/").pop()!]).toBeTruthy();
    }
  });

  it("maps questions to rooms; general questions reach every fire room, never driving", () => {
    for (const room of FIRE_ROOM_CODES) {
      const mapped = fireBookQuestionsFor(room);
      expect(mapped.length).toBeGreaterThanOrEqual(10);
      const bank = getSim3dQuestions(room);
      for (const question of mapped) {
        expect(bank.filter((q) => q.id === question.id)).toHaveLength(1);
      }
    }
    expect(fireBookQuestionsFor("DEFENSIVE_DRIVING")).toHaveLength(0);
    expect(getSim3dQuestions("DEFENSIVE_DRIVING").some((q) => q.id.startsWith("fire-book-"))).toBe(false);
    // Room-specific mapping spot checks from the approved review doc.
    expect(fireBookQuestionsFor("KITCHEN_OIL_FIRE").map((q) => q.id)).toContain("fire-book-11");
    expect(fireBookQuestionsFor("GASOLINE_FIRE").map((q) => q.id)).toContain("fire-book-18");
    expect(fireBookQuestionsFor("ELECTRICAL_TRANSFORMER_FIRE").map((q) => q.id)).toContain("fire-book-38");
  });

  it("kitchen factory bank includes book questions and validates as a bank", () => {
    const defaults = normalizeSimulatorDefaults({});
    const bookIds = defaults.sim3dQuestions.filter((q) => q.id.startsWith("fire-book-"));
    expect(bookIds).toHaveLength(fireBookQuestionsFor("KITCHEN_OIL_FIRE").length);
    expect(validateSim3dQuestionBank(defaults.sim3dQuestions).ok).toBe(true);
    // Import marker survives normalisation so deletions stick.
    expect(normalizeSimulatorDefaults({ fireBookQuestionsImported: true }).fireBookQuestionsImported).toBe(true);
  });
});
