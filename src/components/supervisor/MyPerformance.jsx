import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { api } from "@/api/db";
import { formatGHS } from "@/lib/packages";
import { todayUtc } from "@/lib/bookingFormRules";
import { statsFrom, summarise } from "@/lib/supervisorStats";
import ChartCard from "@/components/charts/ChartCard";
import ColumnChart from "@/components/charts/ColumnChart";
import { SERIES } from "@/components/charts/theme";
import { cn } from "@/lib/utils";

const METRICS = [
  { key: "passengers", label: "Passengers sold", colour: SERIES[0], format: (v) => String(v) },
  { key: "served", label: "Meet and assist served", colour: SERIES[2], format: (v) => String(v) },
  { key: "commission", label: "Commission", colour: SERIES[1], format: (v) => formatGHS(v) },
];
// "GHS 150" for whole amounts so three columns fit a phone; pence only when there are some.
const ghsShort = (v) => { const x = Number(v) || 0; return Number.isInteger(x) ? `GHS ${x.toLocaleString("en-GB")}` : formatGHS(x); };
const dayLabel = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// A supervisor's own numbers: passengers they sold to, meet and assist they served and the commission they earned, for today, this
// week (Monday to Sunday) and this month, with the last 14 days underneath. It only ever shows the signed-in supervisor's own figures.
export default function MyPerformance({ refreshKey = 0 }) {
  const today = todayUtc();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [metric, setMetric] = useState("passengers");

  const load = useCallback(() => {
    setError("");
    return api.supervisorStats
      .mine(statsFrom(today), today)
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setError(/could not find the function|does not exist|PGRST202/i.test(e?.message || "")
          ? "Your performance figures will appear once the latest database update has been applied."
          : e?.message || "Could not load your figures.");
      });
  }, [today]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const s = useMemo(() => summarise(rows, today), [rows, today]);
  const m = METRICS.find((x) => x.key === metric) || METRICS[0];

  const lines = [
    { label: "Passengers sold", sub: "people you sold to", get: (p) => String(p.passengers) },
    { label: "Meet and assist served", sub: "not counting porter-only", get: (p) => String(p.served) },
    { label: "Commission", sub: "earned", get: (p) => ghsShort(p.commission), strong: true },
  ];

  return (
    <section className="space-y-3" aria-label="My performance">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">My performance</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Only your own numbers. The week runs Monday to Sunday.</p>
        </div>
        <button type="button" onClick={load} aria-label="Refresh my performance" className="shrink-0 rounded-md p-2 text-muted-foreground hover:text-foreground hover:bg-secondary">
          {rows === null ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>
      {error && <p role="status" className="text-sm rounded-lg bg-amber-50 border border-amber-200 text-amber-900 p-3">{error}</p>}

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 bg-card rounded-2xl border border-border overflow-hidden">
          <table className="w-full text-sm table-fixed">
            <thead>
              <tr className="text-xs text-muted-foreground border-b border-border">
                <th scope="col" className="text-left font-medium p-2 sm:p-4 w-[31%]"><span className="sr-only">Measure</span></th>
                <th scope="col" className="text-right font-semibold p-2 sm:py-4 text-foreground">Today</th>
                <th scope="col" className="text-right font-semibold p-2 sm:py-4 text-foreground">This week</th>
                <th scope="col" className="text-right font-semibold p-2 sm:p-4 text-foreground">This month</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.label} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="text-left font-medium p-2 sm:p-4 align-top">
                    <span className="block leading-snug">{l.label}</span>
                    <span className="hidden sm:block text-xs font-normal text-muted-foreground">{l.sub}</span>
                  </th>
                  {[s.today, s.week, s.month].map((p, i) => (
                    <td key={i} className={cn("text-right tabular p-2 sm:py-4 align-top whitespace-nowrap", i === 2 && "sm:pr-4", l.strong ? "font-bold text-foreground" : "font-semibold text-foreground")}>{l.get(p)}</td>
                  ))}
                </tr>
              ))}
              <tr className="bg-secondary/50">
                <td colSpan={4} className="p-3 sm:px-4 text-xs text-muted-foreground">
                  This month: {s.month.sales} sale{s.month.sales === 1 ? "" : "s"}, commission on {s.month.commissionCount} booking{s.month.commissionCount === 1 ? "" : "s"}.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <ChartCard
          className="lg:col-span-3"
          title={`${m.label}, last 14 days`}
          columns={[{ key: "day", label: "Day" }, { key: "passengers", label: "Passengers", align: "right" }, { key: "served", label: "Meet and assist", align: "right" }, { key: "commission", label: "Commission", align: "right", render: (r) => formatGHS(r.commission) }]}
          rows={[...s.days].reverse().map((d) => ({ ...d, day: dayLabel(d.day) }))}
        >
          <div className="flex gap-2 flex-wrap mt-3 mb-2" role="group" aria-label="What the chart shows">
            {METRICS.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={metric === x.key}
                onClick={() => setMetric(x.key)}
                className={cn("px-3 py-1 rounded-full text-xs font-medium border transition-colors", metric === x.key ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:text-foreground")}
              >
                {x.label}
              </button>
            ))}
          </div>
          <ColumnChart
            xKey="label"
            height={190}
            format={m.format}
            axisFormat={m.key === "commission" ? undefined : (v) => String(v)}
            tickFormat={(v) => String(v).split(" ")[0]}
            series={[{ key: metric, label: m.label, colour: m.colour, format: m.format }]}
            data={s.days.map((d) => ({ ...d, label: dayLabel(d.day) }))}
          />
        </ChartCard>
      </div>
    </section>
  );
}
