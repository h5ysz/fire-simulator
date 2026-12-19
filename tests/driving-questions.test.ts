import { describe, expect, it } from "vitest";
import { DRIVING_SAF18_QUESTIONS } from "@/lib/simulations/driving-questions";
import { DRIVING_QUESTION_IMAGES } from "@/lib/simulations/driving-question-images";
import {
  getSim3dQuestions,
  publicSim3dQuestions,
  validateSim3dQuestionBank,
  validateSim3dQuestionImage,
} from "@/lib/simulations/sim3d-questions";

describe("SAF18 defensive-driving question bank", () => {
  it("has 40 unique new bilingual questions, 5 points, topics and slides", () => {
    expect(DRIVING_SAF18_QUESTIONS).toHaveLength(40);
    expect(new Set(DRIVING_SAF18_QUESTIONS.map((q) => q.id)).size).toBe(40);
    for (const question of DRIVING_SAF18_QUESTIONS) {
      expect(question.points).toBe(5);
      expect(question.options).toHaveLength(4);
      expect(question.textAr.length).toBeGreaterThan(0);
      expect(question.textEn.length).toBeGreaterThan(0);
      expect(question.topicAr.length).toBeGreaterThan(0);
      expect(question.topicEn.length).toBeGreaterThan(0);
      expect(question.sourceSlide).toBeGreaterThanOrEqual(9);
      expect(question.sourceSlide).toBeLessThanOrEqual(129);
      expect(question.options.some((o) => o.id === question.correctId)).toBe(true);
      for (const option of question.options) {
        expect(option.ar.length).toBeGreaterThan(0);
        expect(option.en.length).toBeGreaterThan(0);
      }
    }
  });

  it("attached images are clean crops only — no slide text or answer tables", () => {
    const attached = DRIVING_SAF18_QUESTIONS.filter((q) => q.imageUrl);
    expect(attached.length).toBeGreaterThan(0);
    for (const question of attached) {
      expect(question.imageUrl).toMatch(/^\/driving-questions\/clean-[a-z0-9-]+\.jpg$/);
      expect(validateSim3dQuestionImage(question.imageUrl).ok).toBe(true);
      expect(DRIVING_QUESTION_IMAGES[question.imageUrl!.split("/").pop()!]).toBeTruthy();
    }
    expect(Object.keys(DRIVING_QUESTION_IMAGES).every((name) => name.startsWith("clean-"))).toBe(true);
    expect(validateSim3dQuestionImage("/driving-questions/image12.jpg").ok).toBe(false);
  });

  it("driving bank totals 50 (10 original preserved + 40), no duplicates, validates", () => {
    const bank = getSim3dQuestions("DEFENSIVE_DRIVING");
    expect(bank).toHaveLength(50);
    expect(new Set(bank.map((q) => q.id)).size).toBe(50);
    expect(bank.slice(0, 10).map((q) => q.id)).toContain("driving-equation");
    expect(bank.filter((q) => q.id.startsWith("driving-saf18-"))).toHaveLength(40);
    expect(validateSim3dQuestionBank(bank).ok).toBe(true);
    // Idempotent: rebuilding the bank never duplicates ids.
    expect(getSim3dQuestions("DEFENSIVE_DRIVING")).toHaveLength(50);
    // Correct answers never reach the trainee payload.
    expect(JSON.stringify(publicSim3dQuestions(bank))).not.toContain("correctId");
  });

  it("fire rooms are unaffected by driving questions", () => {
    for (const room of ["KITCHEN_OIL_FIRE", "ELECTRICAL_PANEL_FIRE", "GASOLINE_FIRE"]) {
      expect(getSim3dQuestions(room).some((q) => q.id.startsWith("driving-saf18-"))).toBe(false);
    }
  });
});
