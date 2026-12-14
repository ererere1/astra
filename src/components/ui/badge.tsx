import * as React from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "green" | "red" | "amber" | "black";

const tones: Record<Tone, string> = {
  neutral: "border border-line bg-neutral-50 text-neutral-600",
  green: "border border-emerald-200 bg-emerald-50 text-emerald-700",
  red: "border border-red-200 bg-red-50 text-red-700",
  amber: "border border-amber-200 bg-amber-50 text-amber-700",
  black: "bg-black text-white",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
