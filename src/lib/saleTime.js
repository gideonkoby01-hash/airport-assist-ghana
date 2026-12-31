// When a sale was recorded. The database stamps every booking with the exact moment it was made; this shows it in Ghana time (= UTC).
export function formatSaleTime(iso, { year = false } = {}) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", ...(year ? { year: "numeric" } : {}), hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
}
