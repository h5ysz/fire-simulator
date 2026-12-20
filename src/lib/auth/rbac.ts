import type { UserRole } from "@prisma/client";

// Actions the simulator understands. The server is the only place these are
// enforced; the UI merely hides buttons it knows will be refused.
export type Action =
  | "create"
  | "edit"
  | "delete"
  | "submit"
  | "approve"
  | "publish"
  | "assign"
  | "view-results"
  | "manage-users";

const MATRIX: Record<UserRole, Action[]> = {
  ADMIN: [
    "create",
    "edit",
    "delete",
    "submit",
    "approve",
    "publish",
    "assign",
    "view-results",
    "manage-users",
  ],
  TRAINER: ["create", "edit", "submit", "assign", "view-results"],
  REVIEWER: ["approve", "view-results"],
  TRAINEE: [],
};

export function can(role: UserRole, action: Action): boolean {
  return MATRIX[role]?.includes(action) ?? false;
}

export function isStaff(role: UserRole): boolean {
  return role === "ADMIN" || role === "TRAINER" || role === "REVIEWER";
}

export const ROLE_LABEL: Record<UserRole, { en: string; ar: string }> = {
  ADMIN: { en: "Administrator & trainer", ar: "مدير ومدرب" },
  TRAINER: { en: "Trainer", ar: "مدرب" },
  REVIEWER: { en: "Technical reviewer", ar: "مراجع فني" },
  TRAINEE: { en: "Trainee", ar: "متدرب" },
};
