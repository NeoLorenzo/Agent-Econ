import type { SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";

export function runProductionPhase(state: SimulationState, ctx: PhaseContext): void {
  const { production_per_worker, raw_material_cost_per_unit, N_H } = state.config;
  let totalProduced = 0;
  let totalCost = 0;

  for (const firm of state.firms) {
    firm.production_cost_last_tick = 0;
    if (firm.is_bankrupt) continue;

    const produced = firm.num_prod_workers * production_per_worker;
    const productionCost = produced * raw_material_cost_per_unit;

    if (firm.balance >= productionCost) {
      firm.balance -= productionCost;
      firm.production_cost_last_tick = productionCost;
      firm.inventory += produced;
      totalProduced += produced;
      totalCost += productionCost;
    }
  }

  if (totalCost > 0) {
    const incomePerHousehold = totalCost / N_H;
    for (const household of state.households) {
      household.balance += incomePerHousehold;
    }
  }

  ctx.summary.total_production_units = totalProduced;
  ctx.summary.total_production_cost = totalCost;
}

