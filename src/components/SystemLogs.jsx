import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Loader2, RefreshCw, ScrollText } from "lucide-react";
import { api } from "@/api/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadCsv, toCsv } from "@/lib/csv";
import { todayUtc } from "@/lib/bookingFormRules";
import { actionLabel, actorLabel, AREAS, areaLabel, changesOf, subjectOf, summaryOf } from "@/lib/auditLog";

const PAGE = 100;
const ACTION_CHOICES = [["", "Everything"], ["INSERT", "Added"], ["UPDATE", "Changed"], ["DELETE", "Removed"]];
const dayShift = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const selectClass = "block h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

// The system log: who did what and when, kept by the database itself (bookings, payments, staff accounts, settings, keys,
// closed months and so on). It cannot be edited or deleted by anyone. Admin only.
export default function SystemLogs() {
  const [from, setFrom] = useState(dayShift(todayUtc(), -6));
  const [to, setTo] = useState(todayUtc());
  const [area, setArea] = useState("");
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [users, setUsers] = useState(new Map());
  const [open, setOpen] = useState("");
  const [error, setError] = useState("");

  const query = useMemo(() => {
    const q = { at: { $gte: `${from}T00:00:00Z`, $lt: `${dayShift(to, 1)}T00:00:00Z` } };
    if (area) q.table_name = area;
    if (action) q.action = action;
    return q;
  }, [from, to, area, action]);

  const load = useCallback(async () => {
    setError("");
    setRows(null);
    try {
      const page = await api.entities.AuditLog.filter(query, { sort: "-at", limit: PAGE + 1 });
      const items = page.items || [];
      setMore(items.length > PAGE);
      setRows(items.slice(0, PAGE));
    } catch (e) {
      setError(e.message || "Could not load the system log.");
      setRows([]);
    }
  }, [query]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const page = await api.entities.User.filter({});
        setUsers(new Map((page.items || page || []).map((u) => [String(u.id), u])));
      } catch {
        // Names are a convenience: without them the log still shows the role.
      }
    })();
  }, []);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = await api.entities.AuditLog.filter(query, { sort: "-at", limit: PAGE + 1, cursor: rows.length });
      const items = page.items || [];
      setMore(items.length > PAGE);
      setRows((r) => [...r, ...items.slice(0, PAGE)]);
    } catch (e) {
      setError(e.message || "Could not load more.");
    } finally {
      setLoadingMore(false);
    }
  };

  const entries = useMemo(() => (rows || []).map((r) => ({
    row: r,
    who: actorLabel(r, users),
    area: areaLabel(r.table_name),
    subject: subjectOf(r),
    summary: summaryOf(r),
  })), [rows, users]);

  const needle = search.trim().toLowerCase();
  const shown = needle
    ? entries.filter((e) => [e.who.name, e.who.role, e.area, e.subject, e.summary].some((t) => String(t).toLowerCase().includes(needle)))
    : entries;

  const exportLog = () => {
    downloadCsv(`system_log_${from}_${to}.csv`, toCsv(shown, [
      { label: "Time (UTC)", value: (e) => e.row.at },
      { label: "Who", value: (e) => e.who.name },
      { label: "Role", value: (e) => e.who.role },
      { label: "Area", value: (e) => e.area },
      { label: "About", value: (e) => e.subject },
      { label: "What happened", value: (e) => e.summary },
      { label: "Details", value: (e) => changesOf(e.row).map((c) => `${c.label}: ${c.from != null ? `${c.from} -> ` : ""}${c.to}`).join("; ") },
    ]));
  };

  const fmt = (at) => new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "medium" });

  return (
    <div className="space-y-5">
      <div className="bg-card rounded-2xl border border-border p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><ScrollText className="w-4 h-4 text-brand" aria-hidden="true" /> System logs</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-xl">
              Who did what and when: bookings, payments, staff accounts, settings, saved keys, closed months and more. The database keeps this record itself, and nobody can edit or delete it. Times are shown in your local time.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="sl-from" className="text-xs">From</Label>
              <Input id="sl-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl-to" className="text-xs">To</Label>
              <Input id="sl-to" type="date" value={to} min={from} max={todayUtc()} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl-area" className="text-xs block">Area</Label>
              <select id="sl-area" className={selectClass} value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">All areas</option>
                {Object.entries(AREAS).filter(([k]) => k !== "*").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl-action" className="text-xs block">What happened</Label>
              <select id="sl-action" className={selectClass} value={action} onChange={(e) => setAction(e.target.value)}>
                {ACTION_CHOICES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2 mt-4">
          <div className="space-y-1.5 grow max-w-sm">
            <Label htmlFor="sl-search" className="text-xs">Search what is shown</Label>
            <Input id="sl-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="A name, a booking code, a setting…" />
          </div>
          <Button variant="outline" onClick={load}><RefreshCw className="w-4 h-4 mr-1.5" /> Refresh</Button>
          <Button variant="outline" onClick={exportLog} disabled={!shown.length}><Download className="w-4 h-4 mr-1.5" /> Export</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows === null ? (
        <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…</div>
      ) : shown.length === 0 ? (
        <div className="text-center py-10 text-sm text-muted-foreground bg-card rounded-2xl border border-border">Nothing was recorded for these choices.</div>
      ) : (
        <div className="bg-card rounded-2xl border border-border overflow-hidden">
          <ul className="divide-y divide-border">
            {shown.map((e) => {
              const isOpen = open === e.row.id;
              const changes = isOpen ? changesOf(e.row) : [];
              return (
                <li key={e.row.id}>
                  <button type="button" onClick={() => setOpen(isOpen ? "" : e.row.id)} aria-expanded={isOpen}
                    className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-secondary/40">
                    <ChevronDown className={`w-4 h-4 mt-0.5 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                    <span className="min-w-0 grow">
                      <span className="block text-sm">
                        <span className="font-medium text-foreground">{e.who.name}</span>
                        {e.who.role && <span className="text-xs text-muted-foreground"> ({e.who.role})</span>}
                        <span className="text-muted-foreground"> · {e.area}</span>
                        {e.subject && <span className="font-mono text-xs text-foreground"> · {e.subject}</span>}
                      </span>
                      <span className="block text-xs text-muted-foreground mt-0.5">{e.summary} · {fmt(e.row.at)}</span>
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3 pl-11 bg-secondary/30">
                      {changes.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2">No further details were kept.</p>
                      ) : (
                        <dl className="grid grid-cols-[minmax(0,10rem)_1fr] gap-x-4 gap-y-1 text-xs py-2">
                          {changes.map((c) => (
                            <React.Fragment key={c.field}>
                              <dt className="text-muted-foreground">{c.label}</dt>
                              <dd className="break-words text-foreground">{c.from != null ? <><span className="text-muted-foreground line-through">{c.from}</span> → {c.to}</> : c.to}</dd>
                            </React.Fragment>
                          ))}
                        </dl>
                      )}
                      <p className="text-[11px] text-muted-foreground">{actionLabel(e.row.action)} · {e.row.table_name}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {more && (
            <div className="p-3 text-center border-t border-border">
              <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
                {loadingMore && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Show older entries
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
