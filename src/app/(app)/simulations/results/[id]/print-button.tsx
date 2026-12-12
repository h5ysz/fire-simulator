"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label }: { label: string }) {
  return (
    <button
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-lg bg-ember px-3.5 py-2 text-xs font-bold text-white hover:brightness-110"
    >
      <Printer className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}
