import { ServiceError } from "@/lib/simulations/service";

export interface PublicSessionInput {
  traineeName: string;
  nationalId: string;
  companyName: string;
  courseName?: string | null;
  examNo?: string | null;
}

export interface CleanPublicSession {
  traineeName: string;
  nationalId: string;
  companyName: string;
  courseName: string | null;
  examNo: string | null;
}

/** Pure validation shared by the public session API and its unit tests. */
export function cleanPublicSession(input: PublicSessionInput): CleanPublicSession {
  const traineeName = input.traineeName?.trim() ?? "";
  const nationalId = (input.nationalId ?? "").replace(/[\s-]/g, "").toUpperCase();
  const companyName = input.companyName?.trim() ?? "";
  const courseName = input.courseName?.trim() || null;
  const examNo = input.examNo?.trim() || null;

  if (traineeName.length < 2 || traineeName.length > 120) {
    throw new ServiceError("Enter the trainee's full name", "INVALID_NAME");
  }
  if (!/^[0-9A-Za-z-]{6,20}$/.test(nationalId)) {
    throw new ServiceError("Enter a valid national ID / Iqama number", "INVALID_ID");
  }
  if (companyName.length < 2 || companyName.length > 160) {
    throw new ServiceError("Enter the company name", "INVALID_COMPANY");
  }
  if (courseName && courseName.length > 160) {
    throw new ServiceError("Course name is too long", "INVALID_COURSE");
  }
  if (examNo && examNo.length > 60) {
    throw new ServiceError("Exam number is too long", "INVALID_EXAM");
  }
  return { traineeName, nationalId, companyName, courseName, examNo };
}
