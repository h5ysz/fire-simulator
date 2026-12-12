import { cookies } from "next/headers";
import type { Lang } from "./context";

export async function getServerLang(): Promise<Lang> {
  const store = await cookies();
  return store.get("fs_lang")?.value === "en" ? "en" : "ar";
}

/** Picks a string for the request language on server components. */
export function pick(lang: Lang, en: string, ar: string): string {
  return lang === "en" ? en : ar;
}
