"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 focus-visible:ring-offset-2 focus-visible:ring-offset-ink",
  {
    variants: {
      variant: {
        primary:
          "bg-gradient-to-b from-ember to-burgundy-deep text-white shadow-[0_10px_24px_-12px_rgba(117,25,40,0.55)] hover:brightness-110 active:brightness-95",
        secondary: "bg-white text-burgundy-deep border border-line hover:bg-burgundy-pale",
        ghost: "text-burgundy-deep hover:bg-burgundy-pale hover:text-burgundy",
        danger: "bg-rose/10 text-rose border border-rose/30 hover:bg-rose/15",
        success: "bg-mint/10 text-mint border border-mint/30 hover:bg-mint/15",
        outline: "border border-line text-burgundy-deep hover:border-ember/60 hover:text-burgundy",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4",
        lg: "h-12 px-6 text-base",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export function Button({ className, variant, size, loading, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

export function Badge({
  tone = "slate",
  className,
  children,
}: {
  tone?: "slate" | "ember" | "amber" | "mint" | "rose" | "sky" | "violet";
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<string, string> = {
    slate: "bg-slate-500/15 text-slate-300 border-slate-400/25",
    ember: "bg-ember/15 text-ember border-ember/35",
    amber: "bg-amber/15 text-amber border-amber/35",
    mint: "bg-mint/15 text-mint border-mint/35",
    rose: "bg-rose/15 text-rose border-rose/35",
    sky: "bg-sky/15 text-sky border-sky/35",
    violet: "bg-violet-400/15 text-violet-300 border-violet-400/35",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("panel p-5", className)} {...props}>
      {children}
    </div>
  );
}

export function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm subtle">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Label({ className, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn("mb-1.5 block text-xs font-semibold text-slate-400", className)} {...props}>
      {children}
    </label>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn("field", props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn("field min-h-20", props.className)} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn("field appearance-none pe-8", props.className)} />;
}

export function EmptyState({ title, hint, icon }: { title: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      {icon && <div className="mb-3 text-ember">{icon}</div>}
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      {hint && <p className="mt-1 max-w-md text-xs subtle">{hint}</p>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="panel-flat px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold text-white", tone)}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] subtle">{hint}</p>}
    </div>
  );
}

export function Banner({ tone = "info", children }: { tone?: "info" | "warn" | "danger" | "ok"; children: React.ReactNode }) {
  const tones = {
    info: "border-sky/30 bg-sky/10 text-sky",
    warn: "border-amber/30 bg-amber/10 text-amber",
    danger: "border-rose/30 bg-rose/10 text-rose",
    ok: "border-mint/30 bg-mint/10 text-mint",
  } as const;
  return <div className={cn("rounded-xl border px-4 py-3 text-sm", tones[tone])}>{children}</div>;
}
