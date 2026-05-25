import type { SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";

export function runWagePhase(state: SimulationState, ctx: PhaseContext): void {
  let totalWagesPaid = 0;

  for (const firm of state.firms) {
    if (firm.is_bankrupt) {
      firm.wages_paid_last_tick = 0;
      firm.avg_wage_paid = 0;
      continue;
    }

    const employees = state.households.filter((h) => h.employer_id === firm.id);
    const totalWorkers = employees.length;
    const payrollDue = employees.reduce((acc, h) => acc + Math.max(0, h.contract_wage), 0);
    const payout = Math.min(payrollDue, Math.max(0, firm.balance));
    firm.balance -= payout;
    firm.wages_paid_last_tick = payout;
    firm.avg_wage_paid = totalWorkers > 0 ? payout / totalWorkers : 0;
    totalWagesPaid += payout;

    const payoutFactor = payrollDue > 0 ? payout / payrollDue : 0;
    if (payoutFactor <= 0) continue;

    for (const household of employees) {
      const actualWage = household.contract_wage * payoutFactor;
      household.balance += actualWage;
      ctx.events.push({
        type: "wage",
        from_id: firm.id,
        to_id: household.id,
        amount: actualWage
      });
    }
  }

  ctx.summary.total_wages_paid = totalWagesPaid;
}
