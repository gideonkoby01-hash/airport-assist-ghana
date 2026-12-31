import * as React from "react";

export interface DateTimeRangeValue { from: string; fromTime: string; to: string; toTime: string }
declare const DateTimeRange: React.FC<{ idPrefix: string; range: DateTimeRangeValue; onChange: (r: DateTimeRangeValue) => void; today: string }>;
export default DateTimeRange;
