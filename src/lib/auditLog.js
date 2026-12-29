// Turns a row of the audit log (who changed what, with the row before and after) into plain words for the System logs screen.

export const AREAS = {
  bookings: "Booking",
  payments: "Payment",
  profiles: "Staff account",
  service_packages: "Service",
  discount_codes: "Discount code",
  shift_reports: "Shift report",
  staff_role_assignments: "Staff role",
  account_requests: "Access request",
  lounges: "Lounge",
  porters: "Porter",
  supervisor_directory: "Supervisor directory",
  reporting_baselines: "Reporting start date",
  app_settings: "Setting",
  app_secrets: "Saved key",
  closed_periods: "Closed month",
  "private-files": "Private file",
  "*": "Whole system",
};

const ACTIONS = {
  INSERT: "Added",
  UPDATE: "Changed",
  DELETE: "Removed",
  SECRET_SET: "Saved",
  SECRET_CLEARED: "Removed",
  REOPEN: "Reopened",
  DATA_CLEARED: "Cleared all data",
  VIEW: "Opened",
};

const IGNORED = new Set(["updated_date", "created_date", "updated_by_id", "created_by_id", "id", "updated_at", "created_at"]);
const SUBJECT_FIELDS = ["reference", "booking_reference", "email", "full_name", "name", "code", "supervisor_name", "key"];

const titleize = (text) => String(text || "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const areaLabel = (table) => AREAS[table] || titleize(table);
export const actionLabel = (action) => ACTIONS[action] || titleize(String(action || "").toLowerCase());

export function formatValue(value) {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "boolean") return value ? "yes" : "no";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

/** What the row is about: a booking reference, an email, a setting name, and so on. */
export function subjectOf(entry) {
  const row = entry.after || entry.before || {};
  if (entry.table_name === "payments") {
    const ref = row.booking_reference || "";
    return [ref, row.amount != null ? `GHS ${Number(row.amount).toFixed(2)}` : ""].filter(Boolean).join(" · ") || "Payment";
  }
  for (const f of SUBJECT_FIELDS) if (row[f]) return String(row[f]);
  return entry.record_id ? String(entry.record_id).slice(0, 36) : "";
}

/** The fields that differ between the row before and after, without bookkeeping fields. */
export function changesOf(entry) {
  const before = entry.before || {};
  const after = entry.after || {};
  if (entry.action === "UPDATE") {
    return Object.keys({ ...before, ...after })
      .filter((k) => !IGNORED.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      .map((k) => ({ field: k, label: titleize(k), from: formatValue(before[k]), to: formatValue(after[k]) }));
  }
  if (entry.action === "INSERT" || entry.action === "DELETE") {
    const row = entry.action === "INSERT" ? after : before;
    return Object.keys(row)
      .filter((k) => !IGNORED.has(k) && row[k] !== null && row[k] !== "" && !(Array.isArray(row[k]) && row[k].length === 0))
      .map((k) => ({ field: k, label: titleize(k), from: null, to: formatValue(row[k]) }));
  }
  // Other actions keep a short note (a reason, a list of what was cleared) in one of the two.
  const note = entry.after || entry.before || {};
  return Object.keys(note).map((k) => ({ field: k, label: titleize(k), from: null, to: formatValue(note[k]) }));
}

/** One line for the list: "Changed: status, amount collected". */
export function summaryOf(entry) {
  const verb = actionLabel(entry.action);
  if (entry.action === "UPDATE") {
    const fields = changesOf(entry).map((c) => c.label.toLowerCase());
    return fields.length ? `${verb}: ${fields.slice(0, 4).join(", ")}${fields.length > 4 ? ` and ${fields.length - 4} more` : ""}` : verb;
  }
  return verb;
}

/** Who did it: the person's name or email, with their role, or "System" for automatic work. */
export function actorLabel(entry, users) {
  const u = users.get(String(entry.actor_id || ""));
  const name = u ? u.full_name || u.email : entry.actor_id ? "Unknown user" : entry.actor_role === "sql_editor" ? "Database owner" : "System";
  const role = u?.role || entry.actor_role;
  return { name, role: role && role !== "sql_editor" ? role : "" };
}
