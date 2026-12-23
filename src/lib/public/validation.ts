import { ServiceError } from "@/lib/simulations/service";
import { normalizeDigits } from "@/lib/utils";

export { normalizeDigits };

export interface PublicSessionInput {
  traineeName: string;
  nationalId: string;
  companyName: string;
  city: string;
  email?: string | null;
  courseName?: string | null;
  examNo?: string | null;
}

export interface CleanPublicSession {
  traineeName: string;
  nationalId: string;
  companyName: string;
  city: string;
  email: string | null;
  courseName: string | null;
  examNo: string | null;
}

/** Pure validation shared by the public session API and its unit tests. */
export function cleanPublicSession(input: PublicSessionInput): CleanPublicSession {
  const traineeName = input.traineeName?.trim() ?? "";
  const nationalId = normalizeDigits(input.nationalId ?? "").replace(/[\s-]/g, "").toUpperCase();
  const companyName = input.companyName?.trim() ?? "";
  const city = input.city?.trim() ?? "";
  const email = input.email?.trim().toLowerCase() || null;
  const courseName = input.courseName?.trim() || null;
  const examNo = normalizeDigits(input.examNo?.trim() ?? "") || null;

  if (traineeName.length < 2 || traineeName.length > 120) {
    throw new ServiceError("Enter the trainee's full name", "INVALID_NAME");
  }
  if (!/^[0-9A-Za-z-]{6,20}$/.test(nationalId)) {
    throw new ServiceError("Enter a valid national ID / Iqama number", "INVALID_ID");
  }
  if (companyName.length < 2 || companyName.length > 160) {
    throw new ServiceError("Enter the company name", "INVALID_COMPANY");
  }
  if (city.length < 2 || city.length > 120) {
    throw new ServiceError("Enter the city", "INVALID_CITY");
  }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new ServiceError("Enter a valid email address", "INVALID_EMAIL");
  }
  if (courseName && courseName.length > 160) {
    throw new ServiceError("Course name is too long", "INVALID_COURSE");
  }
  if (examNo && examNo.length > 60) {
    throw new ServiceError("Exam number is too long", "INVALID_EXAM");
  }
  return { traineeName, nationalId, companyName, city, email, courseName, examNo };
}
