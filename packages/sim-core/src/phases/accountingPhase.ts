import type { SimulationState } from "../contracts.js";

export function runAccountingPhase(state: SimulationState): void {
  for (const firm of state.firms) {
    if (firm.is_bankrupt) {
      firm.revenue_this_tick = 0;
      firm.revenue_last_tick = 0;
      firm.profit_last_tick = 0;
      continue;
    }

    const revenueLastTick = firm.revenue_this_tick;
    firm.revenue_last_tick = revenueLastTick;
    firm.balance += revenueLastTick;
    firm.revenue_this_tick = 0;
    firm.profit_last_tick = revenueLastTick - (firm.production_cost_last_tick + firm.wages_paid_last_tick);
  }
}
