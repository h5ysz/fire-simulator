import { cn } from "@/lib/utils";

/**
 * GCC LAB brand mark supplied by the laboratory.
 *
 * The artwork is dark ink on a transparent canvas, so it is seated on a light
 * tile to stay legible across the simulator's white-and-burgundy theme.
 */
export function LabLogo({
  className,
  imageClassName,
}: {
  className?: string;
  imageClassName?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-2 py-1 ring-1 ring-black/10",
        className,
      )}
    >
      <img
        src="/brand/gcc-lab-logo.png"
        alt="GCC LAB — GCC Electrical Testing Laboratory"
        className={cn("h-7 w-auto object-contain", imageClassName)}
      />
    </span>
  );
}
