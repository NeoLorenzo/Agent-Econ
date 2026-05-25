import type { EventCounts, TickSummary, TickTransaction } from "../contracts.js";
import type { Rng } from "../utils/rng.js";

export interface PhaseContext {
  rng: Rng;
  events: TickTransaction[];
  event_counts: EventCounts;
  summary: TickSummary;
}

export function emptySummary(): TickSummary {
  return {
    total_production_units: 0,
    total_production_cost: 0,
    total_sales_volume: 0,
    total_sales_units: 0,
    total_wages_paid: 0,
    unemployment_rate: 0,
    total_dividends_paid: 0
  };
}

export function incEvent(counter: EventCounts, key: string, delta = 1): void {
  counter[key] = (counter[key] ?? 0) + delta;
}

