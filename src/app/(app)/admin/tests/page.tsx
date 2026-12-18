import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { TestsClient } from "./tests-client";

export default async function AdminTestsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN" && user.role !== "TRAINER") redirect("/dashboard");

  const scenarios = await db.fireScenario.findMany({
    where: { deletedAt: null, status: "PUBLISHED", isActive: true },
    select: {
      id: true,
      refNumber: true,
      title: true,
      titleAr: true,
      scene: true,
      fireClass: true,
      durationMinutes: true,
      passScore: true,
    },
    orderBy: { refNumber: "asc" },
  });

  return <TestsClient scenarios={scenarios} />;
}
