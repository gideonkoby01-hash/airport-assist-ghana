import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SALES_PRESETS, presetFor, presetRange, rangeIsBackwards } from "@/lib/salesRange";

// Quick periods plus an exact first and last moment (date and time of day, Ghana time). Used to look up sales and customers.
export default function DateTimeRange({ idPrefix, range, onChange, today }) {
  const lit = presetFor(range, today);
  const set = (patch) => onChange({ ...range, ...patch });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
          {SALES_PRESETS.map((p) => (
            <Button key={p.key} type="button" size="sm" variant={lit === p.key ? "default" : "outline"} aria-pressed={lit === p.key} onClick={() => onChange(presetRange(p.key, today))}>{p.label}</Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-from`} className="text-xs">From (date)</Label>
          <Input id={`${idPrefix}-from`} type="date" value={range.from} max={today} onChange={(e) => set({ from: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-from-time`} className="text-xs">From (time)</Label>
          <Input id={`${idPrefix}-from-time`} type="time" value={range.fromTime} disabled={!range.from} onChange={(e) => set({ fromTime: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-to`} className="text-xs">To (date)</Label>
          <Input id={`${idPrefix}-to`} type="date" value={range.to} max={today} onChange={(e) => set({ to: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-to-time`} className="text-xs">To (time)</Label>
          <Input id={`${idPrefix}-to-time`} type="time" value={range.toTime} disabled={!range.to} onChange={(e) => set({ toTime: e.target.value })} />
        </div>
        <p className="text-xs text-muted-foreground pb-2">Times are Ghana time.</p>
      </div>
      {rangeIsBackwards(range) && <p role="alert" className="text-sm text-destructive">The end is before the start. Swap them to see results.</p>}
    </div>
  );
}
