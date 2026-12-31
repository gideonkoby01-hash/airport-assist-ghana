import React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BookingStatusBadge } from "@/components/StatusBadge";
import { formatGHS, PAYMENT_METHOD_LABELS, REPORT_SERVICE_LABELS, REPORT_PAYMENT_LABELS } from "@/lib/packages";
import { downloadCsv, toCsv } from "@/lib/csv";
import { SHIFT_HOURS, formatShiftRange, shiftSpan } from "@/lib/shiftFormat";
import { formatSaleTime } from "@/lib/saleTime";

const methodsText = (m) => String(m || "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => PAYMENT_METHOD_LABELS[x] || x).join(", ") || "—";

// Every sale of the shift, one line each, with the time it was sold: the list a manager checks the till against.
function SalesList({ report }) {
  const sales = report.sales_entries || [];
  const num = (v) => Number(v) || 0;
  const earlier = sales.filter((e) => e.sold_in_shift === false);
  const csv = () => downloadCsv(`shift_sales_${report.reporting_period_start || "shift"}_${report.shift_type || ""}.csv`, toCsv(sales, [
    { key: "sold_at", label: "Time of sale", value: (e) => formatSaleTime(e.sold_at, { year: true }) }, { key: "reference", label: "Reference" },
    { key: "service", label: "Service" }, { key: "passenger_name", label: "Passenger" }, { key: "phone", label: "Phone" }, { key: "passengers", label: "Passengers" },
    { key: "total", label: "Total (GHS)" }, { key: "discount", label: "Discount (GHS)" }, { key: "paid_this_shift", label: "Paid this shift (GHS)" },
    { key: "paid_to_date", label: "Paid to date (GHS)" }, { key: "balance", label: "Balance (GHS)" }, { key: "payment_method", label: "Method", value: (e) => methodsText(e.payment_method) },
    { key: "status", label: "Status" }, { key: "flight", label: "Flight" }, { key: "porters", label: "Porter" }, { key: "sold_in_shift", label: "Sold in this shift", value: (e) => (e.sold_in_shift === false ? "No (earlier sale)" : "Yes") },
  ]));
  return (
    <div className="bg-card rounded-xl border border-border p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">All sales this shift</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Every sale made in the shift, with the time it was recorded, including unpaid and cancelled ones.{earlier.length > 0 ? " Sales marked \"earlier\" were made before the shift; the payment was taken in it." : ""}</p>
        </div>
        {sales.length > 0 && <Button type="button" variant="outline" size="sm" onClick={csv}><Download className="w-4 h-4 mr-1.5" /> CSV</Button>}
      </div>
      {sales.length === 0 ? (
        <p className="text-sm text-muted-foreground">{report.sales_count == null ? "The list of sales was not kept for reports filed before this update." : "No sales were recorded in this shift."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b border-border">
                <th className="pb-2 pr-3">Time</th><th className="pb-2 pr-3">Reference</th><th className="pb-2 pr-3">Service</th><th className="pb-2 pr-3">Passenger</th>
                <th className="pb-2 pr-3 text-right">Total</th><th className="pb-2 pr-3 text-right">Paid now</th><th className="pb-2 pr-3 text-right">Owed</th><th className="pb-2 pr-3">Method</th><th className="pb-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((e) => (
                <tr key={e.booking_id || e.reference} className="border-b border-border/50 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap tabular">{formatSaleTime(e.sold_at)}{e.sold_in_shift === false && <span className="block text-xs text-amber-700">earlier sale</span>}</td>
                  <td className="py-2 pr-3 font-mono whitespace-nowrap">{e.reference}</td>
                  <td className="py-2 pr-3">{e.service}{num(e.passengers) > 1 && <span className="text-muted-foreground"> ×{e.passengers}</span>}{e.porters && <span className="block text-xs text-muted-foreground">Porter: {e.porters}</span>}</td>
                  <td className="py-2 pr-3">{e.passenger_name || "—"}{e.phone && <span className="block text-xs text-muted-foreground tabular">{e.phone}</span>}</td>
                  <td className="py-2 pr-3 text-right tabular">{formatGHS(e.total)}{num(e.discount) > 0 && <span className="block text-xs text-emerald-700">−{formatGHS(e.discount)} off</span>}</td>
                  <td className="py-2 pr-3 text-right tabular">{formatGHS(e.paid_this_shift)}</td>
                  <td className={`py-2 pr-3 text-right tabular ${num(e.balance) > 0 && e.status !== "cancelled" ? "text-rose-700 font-medium" : ""}`}>{formatGHS(e.balance)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{methodsText(e.payment_method)}</td>
                  <td className="py-2 whitespace-nowrap"><BookingStatusBadge status={e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// The numbers a manager looks at first.
function ShiftFacts({ report }) {
  if (report.sales_count == null) return null;
  const items = [
    ["Sales made", String(report.sales_count)],
    ["Value of sales", formatGHS(report.sales_total)],
    ["Taken this shift", formatGHS(report.grand_total_paid)],
    ["Still owed on these sales", formatGHS(report.total_outstanding)],
    ["Discounts given", formatGHS(report.discounts_total)],
    ["Refunds paid", formatGHS(report.refunds_total)],
    ["Cancelled / no-show", String(report.cancelled_sales ?? 0)],
    ["Passengers in lounge", String(report.lounge_passengers ?? 0)],
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Shift at a glance">
      {items.map(([label, value]) => (
        <div key={label} className="bg-secondary rounded-lg p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="font-semibold tabular mt-0.5">{value}</p>
        </div>
      ))}
    </div>
  );
}

export default function ShiftReportSummary({ report }) {
  if (!report) return null;

  const meetAssist = report.meet_assist_entries || [];
  const porterEntries = report.porter_entries || [];

  const counts = {
    departure_only: meetAssist.filter((e) => e.service_type === "departure_only").length,
    full_departure: meetAssist.filter((e) => e.service_type === "full_departure").length,
    arrival: meetAssist.filter((e) => e.service_type === "arrival").length,
  };

  const totalsByMethod = {
    pos: meetAssist.filter((e) => e.payment_method === "pos").reduce((s, e) => s + (e.amount_paid || 0), 0),
    cash: meetAssist.filter((e) => e.payment_method === "cash").reduce((s, e) => s + (e.amount_paid || 0), 0),
    momo: meetAssist.filter((e) => e.payment_method === "momo").reduce((s, e) => s + (e.amount_paid || 0), 0),
    online: meetAssist.filter((e) => e.payment_method === "online").reduce((s, e) => s + (e.amount_paid || 0), 0),
    account: meetAssist.filter((e) => e.payment_method === "account").reduce((s, e) => s + (e.amount_paid || 0), 0),
  };

  const meetAssistTotal =
    report.meet_assist_total_paid != null
      ? report.meet_assist_total_paid
      : meetAssist.reduce((s, e) => s + (e.amount_paid || 0), 0);
  const porterTotalPassengers =
    report.porter_total_passengers != null
      ? report.porter_total_passengers
      : porterEntries.reduce((s, e) => s + (e.passengers_handled || 0), 0);
  const porterTotalCommission =
    report.porter_total_commission != null
      ? report.porter_total_commission
      : porterEntries.reduce((s, e) => s + (e.commission || 0), 0);
  const grandTotal =
    report.grand_total_paid != null
      ? report.grand_total_paid
      : meetAssistTotal + (report.porter_amount_paid || 0);

  const span = shiftSpan({ shift: report.shift_type, period: report.reporting_period_start || report.shift_date, start: report.shift_start, end: report.shift_end });
  const supervisorCommissionTotal = Number(report.supervisor_commission || 0);
  const netAfterCommission = report.net_after_commission != null ? Number(report.net_after_commission) : Number(grandTotal) - Number(porterTotalCommission) - supervisorCommissionTotal;

  return (
    <div className="space-y-5">
      <div className="bg-secondary rounded-lg p-4 grid sm:grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">{SHIFT_HOURS[report.shift_type]?.name || "Shift"} (Ghana time)</p>
          <p className="font-semibold">{formatShiftRange(span)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Supervisor</p>
          <p className="font-semibold">{report.supervisor_name || "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Submitted</p>
          <p className="font-semibold">{report.created_date ? formatSaleTime(report.created_date, { year: true }) : "—"}</p>
        </div>
      </div>

      <ShiftFacts report={report} />
      <SalesList report={report} />

      <div className="bg-card rounded-xl border border-border p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3">Payments taken: Meet & Assist</h3>
        {meetAssist.length === 0 ? (
          <p className="text-sm text-muted-foreground">No meet & assist entries.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm mb-4">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="pb-2 pr-3">#</th>
                    <th className="pb-2 pr-3">Service Type</th>
                    <th className="pb-2 pr-3 text-right">Amount Paid</th>
                    <th className="pb-2">Payment Method</th>
                  </tr>
                </thead>
                <tbody>
                  {meetAssist.map((e, i) => (
                    <tr key={i} className="border-b border-border/50">
                      <td className="py-2 pr-3">{i + 1}</td>
                      <td className="py-2 pr-3">{REPORT_SERVICE_LABELS[e.service_type] || e.service_type}</td>
                      <td className="py-2 pr-3 text-right">{formatGHS(e.amount_paid)}</td>
                      <td className="py-2">{REPORT_PAYMENT_LABELS[e.payment_method] || e.payment_method}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Service Counts</p>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span>Departure Only</span><span className="font-medium">{counts.departure_only}</span></div>
                  <div className="flex justify-between"><span>Full Departure Service</span><span className="font-medium">{counts.full_departure}</span></div>
                  <div className="flex justify-between"><span>Arrival Service</span><span className="font-medium">{counts.arrival}</span></div>
                  <div className="flex justify-between border-t border-border pt-1 mt-1"><span className="font-semibold">Total</span><span className="font-semibold">{meetAssist.length}</span></div>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Amounts by Payment Method</p>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span>POS</span><span className="font-medium">{formatGHS(totalsByMethod.pos)}</span></div>
                  <div className="flex justify-between"><span>Cash</span><span className="font-medium">{formatGHS(totalsByMethod.cash)}</span></div>
                  <div className="flex justify-between"><span>MoMo</span><span className="font-medium">{formatGHS(totalsByMethod.momo)}</span></div>
                  {totalsByMethod.online > 0 && (
                    <div className="flex justify-between"><span>Online</span><span className="font-medium">{formatGHS(totalsByMethod.online)}</span></div>
                  )}
                  {totalsByMethod.account > 0 && (
                    <div className="flex justify-between"><span>Account</span><span className="font-medium">{formatGHS(totalsByMethod.account)}</span></div>
                  )}
                  <div className="flex justify-between border-t border-border pt-1 mt-1"><span className="font-semibold">Total</span><span className="font-semibold">{formatGHS(meetAssistTotal)}</span></div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="bg-card rounded-xl border border-border p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3">Payments taken: Porter</h3>
        {porterEntries.length === 0 && !report.porter_total_bookings ? (
          <p className="text-sm text-muted-foreground">No porter entries.</p>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-4 mb-4 text-sm">
              <div className="bg-secondary rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Total Porter Bookings</p>
                <p className="font-semibold mt-0.5">{report.porter_total_bookings || 0}</p>
              </div>
              <div className="bg-secondary rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Amount Paid</p>
                <p className="font-semibold mt-0.5">{formatGHS(report.porter_amount_paid || 0)}</p>
              </div>
            </div>
            {porterEntries.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm mb-4">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b border-border">
                      <th className="pb-2 pr-3">#</th>
                      <th className="pb-2 pr-3">Porter</th>
                      <th className="pb-2 pr-3 text-right">Passengers</th>
                      <th className="pb-2 text-right">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porterEntries.map((e, i) => (
                      <tr key={i} className="border-b border-border/50">
                        <td className="py-2 pr-3">{i + 1}</td>
                        <td className="py-2 pr-3">
                      {e.porter_name}
                      {e.porter_phone && (
                        <span className="block text-xs text-muted-foreground">{e.porter_phone}</span>
                      )}
                    </td>
                        <td className="py-2 pr-3 text-right">{e.passengers_handled}</td>
                        <td className="py-2 text-right">{formatGHS(e.commission)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-border">
                      <td colSpan={2} className="pt-2 font-semibold text-right">Total</td>
                      <td className="pt-2 text-right font-semibold">{porterTotalPassengers}</td>
                      <td className="pt-2 text-right font-semibold">{formatGHS(porterTotalCommission)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      <div className="bg-primary text-primary-foreground rounded-xl p-5 flex items-center justify-between">
        <span className="font-semibold">Grand Total Paid</span>
        <span className="text-xl font-bold">{formatGHS(grandTotal)}</span>
      </div>

      <div className="bg-card rounded-xl border border-border p-5 text-sm space-y-2" aria-label="Sales less commission">
        <div className="flex items-center justify-between"><span className="text-muted-foreground">Money taken this shift</span><span className="font-semibold tabular">{formatGHS(grandTotal)}</span></div>
        <div className="flex items-center justify-between"><span className="text-muted-foreground">Less porter commission</span><span className="font-semibold tabular">− {formatGHS(porterTotalCommission)}</span></div>
        {supervisorCommissionTotal > 0 && (
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Less supervisor commission{report.supervisor_commission_count ? ` (${report.supervisor_commission_count})` : ""}</span><span className="font-semibold tabular">− {formatGHS(supervisorCommissionTotal)}</span></div>
        )}
        <div className="flex items-center justify-between border-t border-border pt-2"><span className="font-semibold">Net after commission</span><span className="text-lg font-bold tabular">{formatGHS(netAfterCommission)}</span></div>
      </div>

      {(report.refund_entries || []).length > 0 && (
        <div className="bg-card rounded-xl border border-border p-5 text-sm">
          <h3 className="text-sm font-semibold text-foreground mb-2">Refunds paid back this shift</h3>
          <ul className="divide-y divide-border">
            {report.refund_entries.map((r, i) => (
              <li key={i} className="flex justify-between gap-3 py-1.5"><span><span className="font-mono">{r.reference}</span> <span className="text-muted-foreground">· {PAYMENT_METHOD_LABELS[r.method] || r.method} · {formatSaleTime(r.at)}</span></span><span className="tabular font-medium">− {formatGHS(r.amount)}</span></li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground mt-2">Cash refunds are taken off the cash the till should hold.</p>
        </div>
      )}

      {report.remarks && (
        <div className="bg-card rounded-xl border border-border p-5">
          <p className="text-xs font-semibold text-muted-foreground mb-1">Remarks</p>
          <p className="text-sm whitespace-pre-line">{report.remarks}</p>
        </div>
      )}

      {report.cash_counted != null && (
        <div className="bg-card rounded-xl border border-border p-5 text-sm">
          <h3 className="text-sm font-semibold text-foreground mb-3">Cash check</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            <div><p className="text-xs text-muted-foreground">Expected cash</p><p className="font-semibold">{formatGHS(report.cash_expected)}</p></div>
            <div><p className="text-xs text-muted-foreground">Counted</p><p className="font-semibold">{formatGHS(report.cash_counted)}</p></div>
            <div>
              <p className="text-xs text-muted-foreground">Difference</p>
              <p className={`font-semibold ${Number(report.cash_variance) === 0 ? "text-emerald-600" : "text-rose-600"}`}>
                {Number(report.cash_variance) === 0 ? "Matches" : `${Number(report.cash_variance) > 0 ? "Over" : "Short"} by ${formatGHS(Math.abs(report.cash_variance))}`}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}