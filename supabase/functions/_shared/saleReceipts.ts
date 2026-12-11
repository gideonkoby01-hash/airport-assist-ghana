import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { emailBookingPassenger } from './notify.ts';
import { isPorterService } from './porters.ts';
import { smsBookingPassenger, smsPaymentReceipt } from './sms.ts';

// What a customer is sent when a sale is recorded:
//   Porter Service Only: a confirmation receipt by text message only (never an email).
//   Every other service: a proper invoice by email (when an email address was given) and a confirmation receipt by text (when a phone was given).
// Each is sent once (the event key), and a failure is logged, never thrown, so the sale itself is never affected.

const ghs = (n: unknown) => `GHS ${(Number(n) || 0).toFixed(2)}`;
const METHOD_LABELS: Record<string, string> = { cash: 'Cash', mobile_money: 'Mobile money', card: 'Card', corporate_account: 'Corporate account' };

/** The figures on the invoice email, worked out from the booking as it stands after the payment. */
export function invoiceVariables(booking: Record<string, any>, method: string, now: Date = new Date(), invoiceNumber?: string): Record<string, string> {
  const total = Number(booking.total_value) || 0;
  const gross = Number(booking.original_total) || total;
  const discount = Math.max(0, gross - total);
  const paid = Number(booking.amount_collected) || 0;
  const balance = Number(booking.outstanding_balance) || 0;
  const name = String(booking.passengers?.[0]?.name || '').trim();
  return {
    invoice_number: invoiceNumber || String(booking.invoice_number || booking.reference || ''),
    invoice_date: now.toLocaleDateString('en-GB', { timeZone: 'Africa/Accra', day: 'numeric', month: 'long', year: 'numeric' }),
    bill_to: name || 'Customer',
    status_line: balance <= 0 ? 'Paid in full' : paid > 0 ? 'Part paid' : 'Payment due',
    service_line: String(booking.package_name || booking.package_code || '—'),
    qty_line: String(Number(booking.num_passengers) || 1),
    unit_line: ghs(booking.price_per_passenger),
    subtotal_line: ghs(gross),
    discount_line: discount > 0 ? `-${ghs(discount)}` : 'None',
    total_line: ghs(total),
    paid_line: ghs(paid),
    method_line: METHOD_LABELS[method] || method || '—',
    balance_line: ghs(balance),
  };
}

export type SaleReceiptResult = { kind: 'text_only' | 'invoice_and_text'; email: string; sms: string };

/** Sends the receipt(s) for a recorded sale. `email` is the address typed at the desk (it is never taken from the staff account). */
export async function sendSaleReceipts(
  admin: SupabaseClient, booking: Record<string, any>, opts: { method: string; email?: string },
): Promise<SaleReceiptResult> {
  const porter = await isPorterService(admin, booking.package_code);
  const amount = Number(booking.amount_collected) || 0;
  const sms = await smsBookingPassenger(admin, booking, {
    eventKey: `sms_sale:${booking.id}`,
    build: (company) => smsPaymentReceipt(booking, company, amount, opts.method),
  }).then((r) => r.status).catch((e) => { console.error('sendSaleReceipts: text failed:', e instanceof Error ? e.message : e); return 'failed'; });
  if (porter) return { kind: 'text_only', email: 'not_sent_porter_service', sms };

  const email = String(opts.email ?? '').trim();
  if (!email) return { kind: 'invoice_and_text', email: 'no_email_given', sms };
  // The invoice number: AAG-001, AAG-002 and so on, given once per booking. If the number cannot be given (for example the database
  // update has not been applied yet), the booking reference stands in, so the customer still gets their invoice.
  const given = await admin.rpc('assign_invoice_number', { p_booking_id: booking.id });
  if (given.error) console.error('sendSaleReceipts: invoice number not assigned:', given.error.message);
  const invoiceNumber = typeof given.data === 'string' && given.data ? given.data : String(booking.reference || '');
  const result = await emailBookingPassenger(admin, { ...booking, contact_email: email }, {
    eventKey: `invoice:${booking.id}`, templateName: 'Invoice', variables: invoiceVariables(booking, opts.method, new Date(), invoiceNumber),
  }).then((r) => r.status).catch((e) => { console.error('sendSaleReceipts: invoice failed:', e instanceof Error ? e.message : e); return 'failed'; });
  return { kind: 'invoice_and_text', email: result, sms };
}
