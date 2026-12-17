"use client";

import dynamic from "next/dynamic";

// Three.js is client-only; keep it out of the server bundle and load it
// only on routes that actually run the 3D simulator.
const Simulator3D = dynamic(
  () => import("./simulator-3d").then((mod) => mod.Simulator3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[calc(100dvh-8.5rem)] min-h-[560px] w-full items-center justify-center rounded-2xl bg-black text-white">
        جارٍ تحميل المحاكي ثلاثي الأبعاد…
      </div>
    ),
  },
);

export function Simulator3DLoader({ scenarioCode }: { scenarioCode?: string }) {
  return <Simulator3D scenarioCode={scenarioCode} />;
}
