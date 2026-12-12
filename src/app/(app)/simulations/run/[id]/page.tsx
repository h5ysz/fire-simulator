import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { authorizeAttempt, getAttemptState } from "@/lib/simulations/service";
import { Runner } from "./runner";

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { id } = await params;

  try {
    await authorizeAttempt(id, user);
  } catch {
    notFound();
  }

  const state = await getAttemptState(id);
  if (state.attempt.status === "SUBMITTED" || state.attempt.status === "GRADED") {
    redirect(`/simulations/results/${id}`);
  }

  return <Runner attemptId={id} initial={state} />;
}
