import test from 'node:test';
import assert from 'node:assert/strict';
import { contactCopy, confirmationLine } from './bookingNotices.js';

test('online: both boxes are optional and the page says at least one is needed', () => {
  const c = contactCopy({ smsOn: true, online: true });
  assert.equal(c.emailLabel, 'Email address (optional)');
  assert.equal(c.phoneLabel, 'Phone / WhatsApp (optional)');
  assert.match(c.intro, /at least one/);
  assert.match(c.phoneHelp, /texted to this number/);
  assert.match(c.emailHelp, /emailed here/);
});

test('with text messages off, nobody is promised a text', () => {
  assert.doesNotMatch(contactCopy({ smsOn: false, online: true }).phoneHelp, /text/i);
  for (const email of ['a@b.co', '']) for (const phone of ['024', '']) {
    assert.doesNotMatch(confirmationLine({ smsOn: false, email, phone }), /text/i, `${email}/${phone}`);
  }
});

test('desk bookings keep the phone number required', () => {
  const c = contactCopy({ smsOn: true, online: false });
  assert.equal(c.phoneLabel, 'Phone / WhatsApp *');
  assert.match(c.intro, /supervisor uses this number/);
});

test('the receipt goes by each channel given', () => {
  assert.match(confirmationLine({ smsOn: true, email: 'a@b.co', phone: '024 123 4567' }), /emailing your receipt to a@b\.co and texting your confirmation to 024 123 4567/);
  assert.match(confirmationLine({ smsOn: true, email: 'a@b.co', phone: '' }), /^We are emailing your receipt to a@b\.co\./);
  assert.match(confirmationLine({ smsOn: true, email: '', phone: '024 123 4567' }), /^We are texting your confirmation to 024 123 4567\./);
  assert.match(confirmationLine({ smsOn: false, email: '', phone: '024 123 4567' }), /desk will contact you on 024 123 4567/);
  assert.match(confirmationLine({ smsOn: false, email: 'a@b.co', phone: '024' }), /desk can reach you on 024/);
});
