// Run: deno test --allow-all supabase/functions/_shared/saleReceipts_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { invoiceVariables } from './saleReceipts.ts';

const sale = { reference: 'AAG-1', package_name: 'Meet and Assist', num_passengers: 2, price_per_passenger: 150, original_total: 300, total_value: 270, amount_collected: 270, outstanding_balance: 0, passengers: [{ name: 'Ama Mensah' }] };

Deno.test('the invoice shows the price, the discount, what was paid and what is left', () => {
  const v = invoiceVariables(sale, 'mobile_money', new Date('2026-12-11T10:00:00Z'), 'AAG-001');
  assertEquals(v.invoice_number, 'AAG-001');
  assertEquals(v.invoice_date, '11 December 2026');
  assertEquals([v.bill_to, v.service_line, v.qty_line, v.unit_line], ['Ama Mensah', 'Meet and Assist', '2', 'GHS 150.00']);
  assertEquals([v.subtotal_line, v.discount_line, v.total_line], ['GHS 300.00', '-GHS 30.00', 'GHS 270.00']);
  assertEquals([v.paid_line, v.method_line, v.balance_line, v.status_line], ['GHS 270.00', 'Mobile money', 'GHS 0.00', 'Paid in full']);
});

Deno.test('no discount reads "None"; an unpaid or part paid sale says so; an unnamed customer is "Customer"', () => {
  const none = invoiceVariables({ ...sale, original_total: 270 }, 'cash');
  assertEquals(none.invoice_number, 'AAG-1', 'with no number given the booking reference stands in');
  assertEquals(none.discount_line, 'None');
  assertEquals(invoiceVariables({ ...sale, amount_collected: 100, outstanding_balance: 170 }, 'cash').status_line, 'Part paid');
  assertEquals(invoiceVariables({ ...sale, amount_collected: 0, outstanding_balance: 270 }, 'cash').status_line, 'Payment due');
  assertEquals(invoiceVariables({ ...sale, passengers: [] }, 'cash').bill_to, 'Customer');
});

import { renderTemplate } from './email.ts';
Deno.test('the invoice email fills every field, and the customer name cannot inject markup', () => {
  const v = invoiceVariables({ ...sale, passengers: [{ name: '<b>Ama</b>' }] }, 'cash');
  const { subject, html } = renderTemplate('Invoice', { first_name: 'Ama', reference: 'AAG-1', ...v, invoice_number: 'AAG-001' });
  assertEquals(subject, 'Your invoice from Airport Assist Ghana');
  assertEquals(/\{\{/.test(html), false);
  assertEquals(html.includes('<b>Ama</b>'), false);
  for (const piece of ['AAG-001', 'AAG-1', 'Meet and Assist', 'GHS 270.00', 'Paid in full', '-GHS 30.00']) assertEquals(html.includes(piece), true, piece);
});
