import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Download, Loader2, Search, Users, Wallet } from "lucide-react";
import { api } from "@/api/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import StatCard from "@/components/StatCard";
import { BookingStatusBadge, PaymentBadge } from "@/components/StatusBadge";
import { formatGHS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/packages";
import { todayUtc } from "@/lib/bookingFormRules";
import DateTimeRange from "@/components/DateTimeRange";
import SalesByPeriod from "@/components/SalesByPeriod";
import { presetRange, rangeToIso } from "@/lib/salesRange";
import { formatSaleTime } from "@/lib/saleTime";
import { downloadCsv, toCsv } from "@/lib/csv";
import { notifyError } from "@/lib/notify";

const PAGE = 50;
const VIEWS = [["list", "Sales list"], ["day", "By day"], ["week", "By week"], ["month", "By month"]];
const ALL = "all"; // the "no filter" choice of a drop-down (an empty value is not allowed there)

function FilterSelect({ id, label, value, onChange, options }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => (<SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>))}
        </SelectContent>
      </Select>
    </div>
  );
}

// Every sale, desk and online, with who sold it. Totals and the breakdowns are worked out by the database over all matching sales,
// not just the rows on screen. Admin and management.
export default function SalesTracker() {
  const today = todayUtc();
  const [range, setRange] = useState(() => presetRange("today", todayUtc()));
  const [seller, setSeller] = useState(ALL);
  const [service, setService] = useState(ALL);
  const [channel, setChannel] = useState(ALL);
  const [payment, setPayment] = useState(ALL);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [services, setServices] = useState([]);
  const [view, setView] = useState("list");   // the list of sales, or sales per supervisor by day, week or month
  const [periodSellers, setPeriodSellers] = useState([]);

  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(t);
  }, [searchText]);
  useEffect(() => {
    api.entities.ServicePackage.filter({}, { sort: "name" }).then((p) => setServices(p.items || [])).catch(() => {});
  }, []);

  const filters = useMemo(() => ({
    ...rangeToIso(range), seller: seller === ALL ? "" : seller, packageCode: service === ALL ? "" : service,
    channel: channel === ALL ? "" : channel, payment: payment === ALL ? "" : payment, search, includeCancelled,
  }), [range, seller, service, channel, payment, search, includeCancelled]);

  const load = useCallback(async () => {
    const mine = ++request.current;
    setLoading(true);
    setError("");
    try {
      const res = await api.sales.report({ ...filters, limit: PAGE, offset: 0 });
      if (mine !== request.current) return; // a newer search has started
      setData(res);
      setRows(res.rows || []);
    } catch (e) {
      if (mine !== request.current) return;
      setData(null);
      setRows([]);
      setError(e.message || "Could not load the sales.");
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [filters]);
  useEffect(() => { if (view === "list") load(); }, [load, view]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await api.sales.report({ ...filters, limit: PAGE, offset: rows.length });
      setRows((r) => [...r, ...(res.rows || [])]);
    } catch (e) {
      notifyError(e.message || "Could not load more.");
    } finally {
      setLoadingMore(false);
    }
  };

  const exportAll = async () => {
    setExporting(true);
    try {
      const all = [];
      while (all.length < (data?.total_count || 0)) {
        const res = await api.sales.report({ ...filters, limit: 500, offset: all.length });
        if (!res.rows?.length) break;
        all.push(...res.rows);
      }
      const withTime = all.map((r) => ({ ...r, sold_at: formatSaleTime(r.created_date, { year: true }) }));
      downloadCsv(`sales_${range.from || "start"}_${range.to || "now"}.csv`, toCsv(withTime, [
        { key: "sold_at", label: "Time of sale (Ghana time)" }, { key: "reference", label: "Reference" }, { key: "package_name", label: "Service" },
        { key: "passenger_name", label: "Passenger" }, { key: "contact", label: "Phone" }, { key: "num_passengers", label: "Passengers" },
        { key: "seller", label: "Sold by" }, { key: "booking_channel", label: "Channel" }, { key: "total_value", label: "Total (GHS)" },
        { key: "discount_amount", label: "Discount (GHS)" }, { key: "amount_collected", label: "Paid (GHS)" }, { key: "outstanding_balance", label: "Balance (GHS)" },
        { key: "payment_method", label: "Method" }, { key: "payment_status", label: "Payment" }, { key: "status", label: "Status" }, { key: "flight_date", label: "Flight date" },
      ]));
    } catch (e) {
      notifyError(e.message || "Could not export.");
    } finally {
      setExporting(false);
    }
  };

    const totals = data?.totals || {};
  const sellers = data?.by_seller || [];
  const hasFilters = seller !== ALL || service !== ALL || channel !== ALL || payment !== ALL || includeCancelled || searchText;
  const chooseView = (v) => {
    setView(v);
    // A single day makes a dull table by day, week or month: widen it to the month so far.
    if (v !== "list" && (range.from === range.to && range.from)) setRange(presetRange("month", today));
  };
  const sellerChoices = view === "list" ? sellers : periodSellers;
  const clear = () => { setSeller(ALL); setService(ALL); setChannel(ALL); setPayment(ALL); setIncludeCancelled(false); setSearchText(""); };

  return (
    <div className="space-y-5">
      <div className="bg-card rounded-2xl border border-border p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><BarChart3 className="w-4 h-4 text-brand" aria-hidden="true" /> Sales</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-2xl">Every sale made at the desk or online, with who sold it. Dated by the exact time each sale was recorded (Ghana time). Totals cover all matching sales, not only the rows shown. Cancelled and no-show bookings never count towards the money.</p>
        </div>

        <div role="group" aria-label="View" className="flex flex-wrap gap-2">
          {VIEWS.map(([key, label]) => (
            <Button key={key} type="button" size="sm" variant={view === key ? "default" : "outline"} aria-pressed={view === key} onClick={() => chooseView(key)}>{label}</Button>
          ))}
        </div>

        <DateTimeRange idPrefix="sales" range={range} onChange={setRange} today={today} />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <FilterSelect id="sales-seller" label="Sold by" value={seller} onChange={setSeller}
            options={[{ value: ALL, label: "Everyone" }, ...sellerChoices.map((s) => ({ value: s.seller_id, label: s.seller })), ...(seller !== ALL && !sellerChoices.some((s) => s.seller_id === seller) ? [{ value: seller, label: "Selected seller" }] : [])]} />
          <FilterSelect id="sales-service" label="Service" value={service} onChange={setService}
            options={[{ value: ALL, label: "All services" }, ...services.map((s) => ({ value: s.code, label: s.name }))]} />
          <FilterSelect id="sales-channel" label="Where" value={channel} onChange={setChannel}
            options={[{ value: ALL, label: "Desk and online" }, { value: "walk_in", label: "Desk sales" }, { value: "online", label: "Online bookings" }]} />
          <FilterSelect id="sales-payment" label="Payment" value={payment} onChange={setPayment}
            options={[{ value: ALL, label: "Any" }, ...Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => ({ value, label }))]} />
        </div>

        <div className={view === "list" ? "flex flex-wrap items-end gap-3" : "hidden"}>
          <div className="space-y-1.5 flex-1 min-w-[200px]">
            <Label htmlFor="sales-search" className="text-xs">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input id="sales-search" className="pl-9" placeholder="Reference, passenger, phone or seller" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm pb-2 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} />
            Show cancelled and no-show
          </label>
          {hasFilters && <Button type="button" variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
        </div>
      </div>

      {view !== "list" ? (
        <SalesByPeriod group={view} filters={filters} onSellers={setPeriodSellers} />
      ) : (
        <>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard label="Sales" value={formatGHS(totals.sales || 0)} icon={BarChart3} accent />
            <StatCard label="Paid" value={formatGHS(totals.collected || 0)} icon={Wallet} />
            <StatCard label="Still owed" value={formatGHS(totals.outstanding || 0)} icon={Wallet} />
            <StatCard label="Bookings" value={String(totals.bookings || 0)} sub={`${totals.passengers || 0} passengers`} icon={Users} />
          </div>

          {data && (sellers.length > 0 || (data.by_service || []).length > 0) && (
            <div className="grid lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-card rounded-2xl border border-border overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="text-left text-xs font-semibold text-foreground px-4 pt-4 pb-2">Who sold what (click a name to filter)</caption>
                  <thead><tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 px-4">Sold by</th><th className="py-2 px-2 text-right">Sales</th><th className="py-2 px-2 text-right">Total</th><th className="py-2 px-2 text-right">Paid</th><th className="py-2 px-4 text-right">Owed</th>
                  </tr></thead>
                  <tbody>
                    {sellers.map((s) => (
                      <tr key={s.seller_id} className="border-b border-border last:border-0">
                        <td className="py-2 px-4 font-medium"><button type="button" className="hover:underline text-left" onClick={() => setSeller(s.seller_id)}>{s.seller}</button></td>
                        <td className="py-2 px-2 text-right tabular">{s.bookings}</td>
                        <td className="py-2 px-2 text-right tabular">{formatGHS(s.sales)}</td>
                        <td className="py-2 px-2 text-right tabular">{formatGHS(s.collected)}</td>
                        <td className="py-2 px-4 text-right tabular">{formatGHS(s.outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-4">
                <div className="bg-card rounded-2xl border border-border p-4">
                  <p className="text-xs font-semibold text-foreground mb-2">By service</p>
                  <ul className="space-y-1.5 text-sm">
                    {(data.by_service || []).map((s) => (
                      <li key={s.package_code} className="flex justify-between gap-3"><span className="truncate">{s.package_name} <span className="text-muted-foreground">· {s.bookings}</span></span><span className="tabular shrink-0">{formatGHS(s.sales)}</span></li>
                    ))}
                  </ul>
                </div>
                <div className="bg-card rounded-2xl border border-border p-4">
                  <p className="text-xs font-semibold text-foreground mb-2">Money taken, by method</p>
                  {(data.by_method || []).length === 0 ? <p className="text-sm text-muted-foreground">No payments recorded.</p> : (
                    <ul className="space-y-1.5 text-sm">
                      {data.by_method.map((m) => (
                        <li key={m.method} className="flex justify-between gap-3"><span>{PAYMENT_METHOD_LABELS[m.method] || "Other"}</span><span className="tabular">{formatGHS(m.amount)}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…</div>
          ) : rows.length === 0 && !error ? (
            <div className="text-center py-10 text-sm text-muted-foreground bg-card rounded-2xl border border-border">No sales match these filters.</div>
          ) : rows.length > 0 && (
            <div className="bg-card rounded-2xl border border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-3 px-4">Time of sale</th><th className="py-3 px-2">Reference</th><th className="py-3 px-2">Service</th><th className="py-3 px-2">Passenger</th>
                  <th className="py-3 px-2">Sold by</th><th className="py-3 px-2 text-right">Total</th><th className="py-3 px-2 text-right">Paid</th><th className="py-3 px-2 text-right">Owed</th>
                  <th className="py-3 px-2">Method</th><th className="py-3 px-4">Status</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-0 align-top">
                      <td className="py-3 px-4 whitespace-nowrap tabular">{formatSaleTime(r.created_date)}</td>
                      <td className="py-3 px-2 whitespace-nowrap"><Link to={`/bookings/${r.id}`} className="font-mono text-foreground hover:underline">{r.reference}</Link></td>
                      <td className="py-3 px-2">{r.package_name}{r.num_passengers > 1 && <span className="text-muted-foreground"> ×{r.num_passengers}</span>}</td>
                      <td className="py-3 px-2">{r.passenger_name || "—"}{r.contact && <span className="block text-xs text-muted-foreground tabular">{r.contact}</span>}</td>
                      <td className="py-3 px-2 whitespace-nowrap">{r.seller}</td>
                      <td className="py-3 px-2 text-right tabular font-semibold">{formatGHS(r.total_value)}</td>
                      <td className="py-3 px-2 text-right tabular">{formatGHS(r.amount_collected)}</td>
                      <td className="py-3 px-2 text-right tabular">{formatGHS(r.outstanding_balance)}</td>
                      <td className="py-3 px-2 whitespace-nowrap">{PAYMENT_METHOD_LABELS[r.payment_method] || "—"}</td>
                      <td className="py-3 px-4 whitespace-nowrap"><div className="flex flex-col items-start gap-1"><BookingStatusBadge status={r.status} /><PaymentBadge status={r.payment_status} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border">
                <span className="text-xs text-muted-foreground">Showing {rows.length} of {data?.total_count ?? rows.length}</span>
                <div className="flex gap-2">
                  {rows.length < (data?.total_count || 0) && (
                    <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>{loadingMore && <Loader2 className="w-4 h-4 animate-spin mr-1" />}Show more</Button>
                  )}
                  <Button variant="outline" size="sm" onClick={exportAll} disabled={exporting}>
                    {exporting ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Download className="w-4 h-4 mr-1.5" />} Export all {data?.total_count || ""}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
