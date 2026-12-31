// Service package definitions and shared helpers for Airport Assist Ghana.
// These mirror the seeded ServicePackage entity records and act as a fallback.

export const PACKAGE_DEFINITIONS = [
  {
    code: "full_arrival",
    kind: "meet_assist",
    name: "Full Arrival Assist",
    price: 800,
    flight_type: "arrival",
    includes_lounge: false,
    inclusions:
      "Meet and greet at the air-bridge, Fast-track escort through security and immigration, Luggage assistance, Customs clearance support, Ground transfer coordination.",
    exclusions: "",
  },
  {
    code: "full_departure",
    kind: "meet_assist",
    name: "Full Departure Assist",
    price: 850,
    flight_type: "departure",
    includes_lounge: true,
    inclusions:
      "Curbside meet & greet, Check-in assistance, Fast-track escort through immigration and screening, Lounge access.",
    exclusions: "",
  },
  {
    code: "departure_priority",
    kind: "meet_assist",
    name: "Departure Priority Only",
    price: 500,
    flight_type: "departure",
    includes_lounge: false,
    inclusions: "Curbside meet & greet, Check-in assistance, Fast-track escort through immigration and screening.",
    exclusions: "",
  },
  {
    code: "porter_only",
    kind: "porter",
    name: "Porter Service Only",
    price: 100,
    flight_type: "both",
    includes_lounge: false,
    inclusions: "Luggage handling and porter escort across the terminal.",
    exclusions: "",
  },
];

export const STATUS_LABELS = {
  confirmed: "Confirmed",
  assigned: "Assigned",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const PAYMENT_STATUS_LABELS = {
  paid: "Paid",
  partially_paid: "Partially Paid",
  unpaid: "Unpaid",
};

export const PAYMENT_METHOD_LABELS = {
  cash: "Cash",
  mobile_money: "Mobile Money",
  card: "Card",
  corporate_account: "Corporate Account",
  online: "Online booking",
};

export const REPORT_SERVICE_LABELS = {
  departure_only: "Departure Only",
  full_departure: "Full Departure Service",
  arrival: "Arrival Service",
};

export const REPORT_PAYMENT_LABELS = {
  pos: "POS",
  cash: "Cash",
  momo: "MoMo",
  account: "Account",
  online: "Online",
};

export const SHIFT_LABELS = {
  morning: "Morning Shift",
  night: "Night Shift",
};

export const PACKAGE_LABELS = {
  full_arrival: "Full Arrival Assist",
  full_departure: "Full Departure Assist",
  departure_priority: "Departure Priority Only",
  porter_only: "Porter Service Only",
};

export function packageByCode(code) {
  return PACKAGE_DEFINITIONS.find((p) => p.code === code) || null;
}

export function computeTotal(pricePerPassenger, numPassengers) {
  return Number(pricePerPassenger || 0) * Number(numPassengers || 0);
}

export function formatGHS(amount) {
  const n = Number(amount || 0);
  return `GHS ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function roleLabel(role) {
  if (role === "admin") return "Admin";
  if (role === "management") return "Management";
  if (role === "accounts") return "Accounts";
  if (role === "supervisor") return "Supervisor";
  if (role === "pending") return "Pending Approval";
  return "Passenger";
}
