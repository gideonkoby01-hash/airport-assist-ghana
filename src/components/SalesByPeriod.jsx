import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Receipt, Users, Wallet, BarChart3 } from "lucide-react";
import { api } from "@/api/db";
import { Button } from "@/components/ui/button";
import StatCard from "@/components/StatCard";
import { formatGHS } from "@/lib/packages";
import { downloadCsv, toCsv } from "@/lib/csv";
import { notifyError } from "@/lib/notify";
import { pivotCsvRows, pivotSales, periodLabel } from "@/lib/salesPivot";

const GROUP_WORD = { day: "day", week: "week", month: "month" };

// Sales per supervisor for each day, week or month of the chosen period: a row per period, a column per supervisor ("Online" is the
// website). Cancelled and no-show bookings are left out. Worked out by the database over every matching sale.
export default function SalesByPeriod({ group, filters, onSellers }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);

  useEffect(() => {
    const mine = ++request.current;
    setLoading(true);
    setError("");
    api.sales
      .byPeriod({ from: filters.from, to: filters.to, group, seller: filters.seller, packageCode: filters.packageCode, channel: filters.channel, payment: filters.payment })
      .then((res) => {
        if (mine !== request.current) return;
        setData(res);
        onSellers?.(res.sellers || []);
      })
      .catch((e) => {
        if (mine !== request.current) return;
        setData(null);
        setError(e.message || "Could not load the sales.");
      })
      .finally(() => mine === request.current && setLoading(false));
  }, [group, filters.from, filters.to, filters.seller, filters.packageCode, filters.channel, filters.payment, onSellers]);

  const pivot = useMemo(() => (data ? pivotSales(data.cells, data.sellers) : null), [data]);
  const totals = data?.totals || {};

  const exportCsv = () => {
    try {
      const columns = [{ key: "period", label: group === "day" ? "Day" : group === "week" ? "Week" : "Month" },
        ...pivot.columns.map((c) => ({ key: `s_${c.id}`, label: `${c.name} sales (GHS)` })),
        { key: "total", label: "Total sales (GHS)" }, { key: "collected", label: "Paid (GHS)" }, { key: "bookings", label: "Sales made" }];
      downloadCsv(`sales_by_${GROUP_WORD[group]}.csv`, toCsv(pivotCsvRows(pivot, group), columns));
    } catch (e) {
      notifyError(e.message || "Could not export.");
    }
  };

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Sales" value={formatGHS(totals.sales || 0)} icon={BarChart3} accent />
        <StatCard label="Paid" value={formatGHS(totals.collected || 0)} icon={Wallet} />
        <StatCard label="Still owed" value={formatGHS(totals.outstanding || 0)} icon={Receipt} />
        <StatCard label="Sales made" value={String(totals.bookings || 0)} sub={`${totals.passengers || 0} passengers`} icon={Users} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…</div>
      ) : pivot && pivot.rows.length === 0 ? (
        <div className="text-center py-10 text-sm text-muted-foreground bg-card rounded-2xl border border-border">No sales match these filters.</div>
      ) : pivot && (
        <div className="bg-card rounded-2xl border border-border overflow-x-auto">
          <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
            <p className="text-xs font-semibold text-foreground">Sales by supervisor, per {GROUP_WORD[group]} (value of sales; number of sales underneath)</p>
            <Button variant="outline" size="sm" onClick={exportCsv}><Download className="w-4 h-4 mr-1.5" /> CSV</Button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b border-border">
                <th scope="col" className="py-2 px-4 whitespace-nowrap sticky left-0 bg-card">{group === "day" ? "Day" : group === "week" ? "Week" : "Month"}</th>
                {pivot.columns.map((c) => (<th scope="col" key={c.id} className="py-2 px-3 text-right whitespace-nowrap">{c.name}</th>))}
                <th scope="col" className="py-2 px-4 text-right whitespace-nowrap">Total</th>
              </tr>
            </thead>
            <tbody>
              {pivot.rows.map((r) => (
                <tr key={r.period} className="border-b border-border last:border-0 align-top">
                  <th scope="row" className="py-2.5 px-4 font-medium text-left whitespace-nowrap sticky left-0 bg-card">{periodLabel(r.period, group)}</th>
                  {pivot.columns.map((c) => {
                    const cell = r.cells[c.id];
                    return (
                      <td key={c.id} className="py-2.5 px-3 text-right tabular">
                        {cell ? (<>{formatGHS(cell.sales)}<span className="block text-xs text-muted-foreground">{cell.bookings} sale{cell.bookings === 1 ? "" : "s"}</span></>) : <span className="text-muted-foreground">—</span>}
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-4 text-right tabular font-semibold">{formatGHS(r.sales)}<span className="block text-xs font-normal text-muted-foreground">{r.bookings} sale{r.bookings === 1 ? "" : "s"}</span></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border font-semibold">
                <th scope="row" className="py-3 px-4 text-left sticky left-0 bg-card">All periods</th>
                {pivot.columns.map((c) => {
                  const t = pivot.totals.bySeller[c.id];
                  return (<td key={c.id} className="py-3 px-3 text-right tabular">{formatGHS(t?.sales || 0)}<span className="block text-xs font-normal text-muted-foreground">{t?.bookings || 0} sales</span></td>);
                })}
                <td className="py-3 px-4 text-right tabular">{formatGHS(pivot.totals.sales)}<span className="block text-xs font-normal text-muted-foreground">{pivot.totals.bookings} sales</span></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
