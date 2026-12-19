import { describe, expect, it } from "vitest";
import { cleanPublicSession } from "@/lib/public/validation";
import { ServiceError } from "@/lib/simulations/service";

const valid = {
  traineeName: "  Ahmed Mohammed  ",
  nationalId: " 1098765432 ",
  companyName: "  GCC LAB ",
  city: "  Dammam الدمام ",
  email: "  Dummy@Example.com ",
  courseName: "  ",
  examNo: " EX-101 ",
};

describe("public trainee registration (no account)", () => {
  it("trims names and ID without changing their meaning", () => {
    expect(cleanPublicSession(valid)).toEqual({
      traineeName: "Ahmed Mohammed",
      nationalId: "1098765432",
      companyName: "GCC LAB",
      city: "Dammam الدمام",
      email: "dummy@example.com",
      courseName: null,
      examNo: "EX-101",
    });
  });

  it("rejects a missing name", () => {
    expect(() => cleanPublicSession({ ...valid, traineeName: " " })).toThrow(ServiceError);
  });

  it("rejects an ID containing URL-unsafe or shortest symbols", () => {
    expect(() => cleanPublicSession({ ...valid, nationalId: "abc?def" })).toThrow(/valid national ID/);
    expect(() => cleanPublicSession({ ...valid, nationalId: "123" })).toThrow(ServiceError);
  });

  it("rejects a missing company", () => {
    expect(() => cleanPublicSession({ ...valid, companyName: "" })).toThrow(/company/);
  });

  it("keeps the exam number short enough for a report", () => {
    expect(() => cleanPublicSession({ ...valid, examNo: "x".repeat(61) })).toThrow(/Exam number/);
  });
});

describe("company-form identity fields", () => {
  it("requires city and validates optional email", () => {
    expect(() => cleanPublicSession({ ...valid, city: "" })).toThrow(/city/);
    expect(() => cleanPublicSession({ ...valid, email: "not-an-email" })).toThrow(/email/);
    expect(cleanPublicSession({ ...valid, email: "" }).email).toBeNull();
  });
});
