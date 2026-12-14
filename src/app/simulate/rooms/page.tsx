import { redirect } from "next/navigation";
import { PublicShell } from "@/components/public-shell";
import { getPublicSession } from "@/lib/public/session";
import { RoomsClient } from "./rooms-client";

export default async function PublicRoomsPage() {
  const session = await getPublicSession();
  if (!session) redirect("/simulate");

  return (
    <PublicShell
      badge={{ en: "Open rooms only", ar: "الغرف المفتوحة فقط" }}
      notice={{
        en: "Closed rooms cannot be reached directly. Your entry route stays the same.",
        ar: "لا يمكن الوصول إلى الغرف المغلقة مباشرة. يبقى رابط دخولك ثابتاً.",
      }}
    >
      <RoomsClient
        session={{
          traineeName: session.traineeName,
          nationalId: session.nationalId,
          companyName: session.companyName,
          courseName: session.courseName,
        }}
      />
    </PublicShell>
  );
}
