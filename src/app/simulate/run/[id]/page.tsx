import { redirect } from "next/navigation";
import { PublicShell } from "@/components/public-shell";
import { Runner } from "@/app/(app)/simulations/run/[id]/runner";
import { getPublicSession } from "@/lib/public/session";
import { authorizePublicAttempt, getAttemptState, ServiceError } from "@/lib/simulations/service";

export default async function PublicRoomRunPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getPublicSession();
  if (!session) redirect("/simulate");

  const { id } = await params;
  try {
    await authorizePublicAttempt(id, session);
  } catch (error) {
    if (error instanceof ServiceError) redirect("/simulate/rooms");
    throw error;
  }

  const state = await getAttemptState(id);
  if (state.attempt.status === "SUBMITTED" || state.attempt.status === "GRADED") {
    redirect(`/simulate/result/${id}`);
  }

  return (
    <PublicShell
      badge={{ en: "Room simulation", ar: "محاكاة الغرفة" }}
      notice={{
        en: "Your answers are graded on the server and are not shown until the attempt ends.",
        ar: "تُقيَّم إجاباتك على الخادم ولا تظهر إلا بعد انتهاء المحاولة.",
      }}
    >
      <Runner
        attemptId={id}
        initial={state}
        apiBase={`/api/public/attempts/${id}`}
        resultHref={`/simulate/result/${id}`}
        exitHref="/simulate/rooms"
      />
    </PublicShell>
  );
}
