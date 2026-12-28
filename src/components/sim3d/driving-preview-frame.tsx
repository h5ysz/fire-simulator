"use client";

// Trainer-preview frame for Defensive Driving. The simulator's result
// «خروج / Exit» posts gcc-driving-exit to this page; without a
// listener here that button did nothing and the trainer was stuck on
// the result screen. Exit returns to the room/course chooser.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function DrivingPreviewFrame({ src }: { src: string }) {
  const router = useRouter();
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string } | null;
      if (data?.type === "gcc-driving-exit") {
        router.push("/simulations/3d-preview");
        router.refresh();
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [router]);
  return (
    <iframe
      title="Defensive Driving Simulator — محاكي القيادة الوقائية"
      src={src}
      className="h-[calc(100dvh-190px)] min-h-[540px] w-full rounded-2xl border-0 bg-[#0a1220] shadow-sm"
      allow="fullscreen"
    />
  );
}
