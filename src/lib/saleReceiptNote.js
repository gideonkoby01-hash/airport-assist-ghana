// What the "Sale recorded" screen says about the customer's receipt, from what the server reports it sent.
// Porter Service Only is texted; every other service gets an invoice by email and a confirmation receipt by text.
const said = (status) => status === "sent" || status === "duplicate";

export function saleReceiptNote(receipts) {
  if (!receipts) return "";
  const text = said(receipts.sms) ? "A confirmation receipt was texted to the customer." : "";
  const noText = "No receipt text was sent (no phone number was entered, or text messages are switched off).";
  if (receipts.kind === "text_only") return text || noText;
  const mail = said(receipts.email)
    ? "The invoice was emailed to the customer."
    : receipts.email === "no_email_given" ? "No invoice was emailed (no email address was entered)." : "The invoice could not be emailed.";
  return `${mail} ${text || noText}`;
}
