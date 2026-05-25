import type { SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";

export interface PaydayResult {
  totalPayoutByFirm: number[];
  cashDestroyedByBankruptcy: number;
  inventoryDestroyedByBankruptcy: number;
  debtWrittenOffByBankruptcy: number;
}

export function runPaydayPhase(state: SimulationState, ctx: PhaseContext): PaydayResult {
  const totalPayoutByFirm = Array.from({ length: state.firms.length }, () => 0);
  let cashDestroyedByBankruptcy = 0;
  let inventoryDestroyedByBankruptcy = 0;
  let debtWrittenOffByBankruptcy = 0;

  for (const firm of state.firms) {
    if (firm.is_bankrupt) {
      firm.revenue_this_tick = 0;
      firm.wages_paid_last_tick = 0;
      firm.profit_last_tick = 0;
      continue;
    }

    const revenueLastTick = firm.revenue_this_tick;
    const totalWorkers = firm.num_prod_workers + firm.num_logi_workers + firm.num_sales_workers;
    const payrollDue = totalWorkers * firm.wage_rate;
    const availableCash = firm.balance + revenueLastTick;

    if (availableCash < payrollDue) {
      cashDestroyedByBankruptcy += availableCash;
      inventoryDestroyedByBankruptcy += firm.inventory;
      debtWrittenOffByBankruptcy += firm.debt;
      firm.is_bankrupt = true;
      firm.balance = 0;
      firm.inventory = 0;
      firm.target_inventory = 0;
      firm.num_prod_workers = 0;
      firm.num_logi_workers = 0;
      firm.num_sales_workers = 0;
      firm.target_prod_workers = 0;
      firm.target_logi_workers = 0;
      firm.target_sales_workers = 0;
      firm.debt = 0;
      firm.revenue_this_tick = 0;
      firm.wages_paid_last_tick = 0;
      firm.profit_last_tick = 0;
      for (const household of state.households) {
        if (household.employer_id === firm.id) {
          household.employer_id = -1;
          household.job_role = 0;
        }
      }
      continue;
    }

    firm.balance = availableCash - payrollDue;
    firm.revenue_this_tick = 0;
    firm.wages_paid_last_tick = payrollDue;
    firm.profit_last_tick = revenueLastTick - (firm.production_cost_last_tick + payrollDue);
    totalPayoutByFirm[firm.id] = payrollDue;
  }

  for (const firm of state.firms) {
    if (firm.is_bankrupt) continue;
    const payout = totalPayoutByFirm[firm.id]!;
    const totalWorkers = firm.num_prod_workers + firm.num_logi_workers + firm.num_sales_workers;
    const individualWage = totalWorkers > 0 ? payout / totalWorkers : 0;
    if (individualWage <= 0) continue;

    for (const household of state.households) {
      if (household.employer_id === firm.id) {
        household.balance += individualWage;
        ctx.events.push({
          type: "wage",
          from_id: firm.id,
          to_id: household.id,
          amount: individualWage
        });
      }
    }
  }

  ctx.summary.total_wages_paid = totalPayoutByFirm.reduce((acc, n) => acc + n, 0);
  return {
    totalPayoutByFirm,
    cashDestroyedByBankruptcy,
    inventoryDestroyedByBankruptcy,
    debtWrittenOffByBankruptcy
  };
}
