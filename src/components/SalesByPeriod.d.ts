import * as React from "react";

declare const SalesByPeriod: React.FC<{
  group: "day" | "week" | "month";
  filters: { from: string; to: string; seller: string; packageCode: string; channel: string; payment: string };
  onSellers?: (sellers: { seller_id: string; seller: string }[]) => void;
}>;
export default SalesByPeriod;
