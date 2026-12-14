import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { RoomsClient } from "./rooms-client";

export default async function AdminRoomsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/dashboard");
  return <RoomsClient currentUserName={user.fullName} />;
}
