import { notFound, redirect } from "next/navigation";
import { ServiceError, getAttemptState } from "@/lib/simulations/service";
import { authorizePublicLink } from "@/lib/simulations/links";
import { PublicShell } from "@/components/public-shell";
import { Runner } from "@/app/(app)/simulations/run/[id]/runner";

export default async function PublicRunPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let link: Awaited<ReturnType<typeof authorizePublicLink>>;
  try {
    link = await authorizePublicLink(token);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "INVALID_LINK") notFound();
    redirect(`/t/${token}`);
  }

  if (!link.attemptId) redirect(`/t/${token}`);

  const state = await getAttemptState(link.attemptId);
  if (state.attempt.status === "SUBMITTED" || state.attempt.status === "GRADED") {
    redirect(`/t/${token}/result`);
  }

  return (
    <PublicShell>
      <Runner attemptId={link.attemptId} initial={state} publicToken={token} />
    </PublicShell>
  );
}
