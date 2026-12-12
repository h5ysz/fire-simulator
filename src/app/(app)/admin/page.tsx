import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { loadSimulatorDefaults } from "@/lib/simulations/settings";
import { AdminClient } from "./admin-client";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/dashboard");

  const defaults = await loadSimulatorDefaults();

  return <AdminClient defaults={defaults} currentUserId={user.id} currentUserName={user.fullName} />;
}
