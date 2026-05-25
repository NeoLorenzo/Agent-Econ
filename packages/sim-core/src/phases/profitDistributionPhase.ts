import type { SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";
import { incEvent } from "../kernel/phaseContext.js";

export function runProfitDistributionPhase(state: SimulationState, ctx: PhaseContext): void {
  const payoutRate = state.config.dividend_payout_rate ?? 0;
  if (payoutRate <= 0) return;

  let totalPaid = 0;
  for (const firm of state.firms) {
    if (firm.is_bankrupt || firm.profit_last_tick <= 0) continue;
    const dividend = firm.profit_last_tick * payoutRate;
    if (firm.balance >= dividend && dividend > 0) {
      firm.balance -= dividend;
      const owner = state.households[firm.owner_id];
      if (owner) {
        owner.balance += dividend;
        totalPaid += dividend;
        incEvent(ctx.event_counts, "dividend_payments", 1);
      }
    }
  }
  ctx.summary.total_dividends_paid = totalPaid;
}

