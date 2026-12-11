// Chart colours. One fixed order, validated for colour-blind readers, and a colour belongs to the thing it names
// (a payment method keeps its colour on every chart), never to its rank. Text never wears a series colour.
export const SERIES = ["#1b7f4f", "#e9a21c", "#2f78c4", "#c0568a", "#7fd08a", "#6e5bc4", "#14909b", "#b4541f"];
export const NEUTRAL = "#bccbc1"; // the de-emphasis grey, with a hint of green

// A sequential ramp (light to dark green) for magnitude on a grid.
export const RAMP = ["#e2f5e5", "#bfe8c6", "#94d8a1", "#62bf7b", "#3a9d5d", "#25794a", "#175a37"];

export const GOOD = "#0c6b3a"; // success text
export const BAD = "#c8372d"; // critical

export const METHOD_COLOURS = { cash: SERIES[0], mobile_money: SERIES[1], card: SERIES[2], corporate_account: SERIES[3], bank_transfer: SERIES[6] };
export const CHANNEL_COLOURS = { online: SERIES[0], walk_in: SERIES[1] };
export const DIRECTION_COLOURS = { arrival: SERIES[0], departure: SERIES[1] };
export const PACKAGE_COLOURS = { full_arrival: SERIES[0], full_departure: SERIES[1], departure_priority: SERIES[2], porter_only: SERIES[3] };
/** The colour for a service in a chart: the four original services keep theirs; a service added later takes the next colour in turn. */
export function packageColour(code, index = 0) {
  return PACKAGE_COLOURS[code] || SERIES[(4 + index) % SERIES.length];
}
export const STATUS_COLOURS = { completed: SERIES[2], in_progress: SERIES[0], assigned: SERIES[6], confirmed: SERIES[3], cancelled: SERIES[7], no_show: NEUTRAL };

export const AXIS = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };

/** A colour for the n-th item of a list with no fixed colours: the fixed order, then grey for "the rest". */
export function seriesColour(i) {
  return i < SERIES.length ? SERIES[i] : NEUTRAL;
}
