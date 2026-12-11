import test from 'node:test';
import assert from 'node:assert/strict';
import { saleReceiptNote } from './saleReceiptNote.js';

test('porter service: only the text is spoken of', () => {
  assert.equal(saleReceiptNote({ kind: 'text_only', email: 'not_sent_porter_service', sms: 'sent' }), 'A confirmation receipt was texted to the customer.');
  assert.match(saleReceiptNote({ kind: 'text_only', email: 'x', sms: 'skipped' }), /No receipt text was sent/);
});

test('other services: the invoice and the text are each reported', () => {
  assert.equal(saleReceiptNote({ kind: 'invoice_and_text', email: 'sent', sms: 'sent' }), 'The invoice was emailed to the customer. A confirmation receipt was texted to the customer.');
  assert.match(saleReceiptNote({ kind: 'invoice_and_text', email: 'no_email_given', sms: 'skipped' }), /No invoice was emailed .*No receipt text was sent/);
  assert.match(saleReceiptNote({ kind: 'invoice_and_text', email: 'failed', sms: 'sent' }), /could not be emailed/);
  assert.equal(saleReceiptNote(null), '');
});
