import React from "react";
import { cn } from "@/lib/utils";
import { figureUnits } from "@/lib/figureFit";

// A figure and what it means. The figure is the point of the tile: set large and condensed in the display face (like a departures
// board), with the label above it and the currency as a quiet prefix. The lead tile (accent) is filled with the theme's light green so
// the number that matters most on a screen is found first; the others stay white with a fine green hairline.
// "GHS 21,100.00": the amount carries the weight, the currency is small.
function Figure({ value }) {
  const m = typeof value === "string" ? value.match(/^GHS\s+(.*)$/) : null;
  if (!m) return value;
  return (
    <>
      <span className="text-[0.42em] font-semibold tracking-normal opacity-60 mr-1.5 align-[0.55em]">GHS</span>
      {m[1]}
    </>
  );
}

export default function StatCard({ label, value, sub = undefined, icon: Icon, accent = false }) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-5 sm:gap-7 sm:min-h-[8.75rem]",
        accent ? "bg-accent text-accent-foreground col-span-2 sm:col-span-1" : "bg-card border border-border"
      )}
    >
      <p className={cn("flex items-start gap-1.5 text-[0.82rem] sm:text-sm font-medium", accent ? "text-accent-foreground/80" : "text-muted-foreground")}>
        {Icon && <Icon className={cn("w-3.5 h-3.5 shrink-0 mt-[0.2em]", accent ? "text-accent-foreground" : "text-brand")} aria-hidden="true" />}
        <span className="leading-snug">{label}</span>
      </p>
      <div className="min-w-0 figure-box">
        <p style={/** @type {React.CSSProperties} */ ({ "--fig-units": figureUnits(value) })} className={cn("figure figure-fit whitespace-nowrap", accent ? "text-accent-foreground" : "text-foreground")}><Figure value={value} /></p>
        {sub && <p className={cn("text-xs mt-2.5", accent ? "text-accent-foreground/75" : "text-muted-foreground")}>{sub}</p>}
      </div>
    </div>
  );
}
