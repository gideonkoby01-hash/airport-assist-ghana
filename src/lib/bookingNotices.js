// What the passenger is told about how they hear about their booking. The rule: an online customer gives an email address, a phone
// number, or both, and at least one is needed. The receipt goes by each one given: emailed to the address, texted to the number (when
// text messages are switched on). Pure functions, tested in bookingNotices.test.mjs.

/** The heading, the labels and the help for the "how should we reach you" part of the booking form. */
export function contactCopy({ smsOn, online }) {
  if (!online) {
    return {
      title: "Who should we call?",
      intro: "Your supervisor uses this number to find you at the airport.",
      phoneLabel: "Phone / WhatsApp *",
      phoneHelp: "",
      emailLabel: "",
      emailHelp: "",
    };
  }
  return {
    title: "How should we reach you?",
    intro: "Give an email address, a phone number, or both. We send your receipt to each one you give, and you need at least one.",
    phoneLabel: "Phone / WhatsApp (optional)",
    phoneHelp: smsOn
      ? "Your receipt and updates are texted to this number, and your supervisor can call it to find you at the airport."
      : "Your supervisor can call this number to find you at the airport.",
    emailLabel: "Email address (optional)",
    emailHelp: "You do not need an account. Your receipt and updates on your booking are emailed here.",
  };
}

/** The sentence on the confirmation screen saying where the receipt went. */
export function confirmationLine({ smsOn, email, phone }) {
  const mail = String(email || "").trim();
  const tel = String(phone || "").trim();
  const texting = smsOn && tel;
  if (mail && texting) return `We are emailing your receipt to ${mail} and texting your confirmation to ${tel}. You will be told by email and text when a supervisor is assigned, and if the status or a payment changes. Keep your reference.`;
  if (mail) return `We are emailing your receipt to ${mail}. You will get another email when a supervisor is assigned, and if the status or a payment changes. Keep your reference.${tel ? ` The Airport Assist desk can reach you on ${tel}.` : ""}`;
  if (texting) return `We are texting your confirmation to ${tel}. You will be texted when a supervisor is assigned, and if the status or a payment changes. Keep your reference.`;
  return `Your booking is confirmed. Keep your reference. The Airport Assist desk will contact you${tel ? ` on ${tel}` : ""}.`;
}
