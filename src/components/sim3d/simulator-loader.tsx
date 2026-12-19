"use client";

import dynamic from "next/dynamic";
import type { Simulator3DProps } from "./simulator-3d";

export type {
  Simulator3DEndReason,
  Simulator3DFinishPayload,
  Simulator3DMode,
  Simulator3DProps,
} from "./simulator-3d";

// Three.js is client-only; keep it out of the server bundle and load it
// only on routes that actually run the 3D simulator.
const Simulator3D = dynamic(
  () => import("./simulator-3d").then((mod) => mod.Simulator3D),
  {
    ssr: false,
    loading: () => (
      <div className="dark-scene-ui flex h-[calc(100dvh-8.5rem)] min-h-[min(560px,100dvh)] w-full items-center justify-center rounded-2xl bg-black font-bold text-white">
        جارٍ تحميل المحاكي ثلاثي الأبعاد… · Loading the 3D simulator…
      </div>
    ),
  },
);

/**
 * Defaults to mode="assessment": one attempt, no retry, onFinish once.
 * Staff tooling must opt into mode="preview" explicitly to get restart.
 */
export function Simulator3DLoader(props: Simulator3DProps) {
  return <Simulator3D {...props} />;
}
