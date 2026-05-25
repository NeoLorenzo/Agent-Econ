import type { SimulationState } from "../contracts.js";

export interface BankruptcyResult {
  cashDestroyedByBankruptcy: number;
  inventoryDestroyedByBankruptcy: number;
  debtWrittenOffByBankruptcy: number;
}

export function runBankruptcyPhase(state: SimulationState): BankruptcyResult {
  let cashDestroyedByBankruptcy = 0;
  let inventoryDestroyedByBankruptcy = 0;
  let debtWrittenOffByBankruptcy = 0;

  for (const firm of state.firms) {
    if (firm.is_bankrupt) {
      firm.revenue_this_tick = 0;
      firm.revenue_last_tick = 0;
      firm.wages_paid_last_tick = 0;
      firm.profit_last_tick = 0;
      continue;
    }

    const payrollDue = state.households
      .filter((h) => h.employer_id === firm.id)
      .reduce((acc, h) => acc + Math.max(0, h.contract_wage), 0);
    if (firm.balance >= payrollDue) {
      continue;
    }

    cashDestroyedByBankruptcy += Math.max(0, firm.balance);
    inventoryDestroyedByBankruptcy += Math.max(0, firm.inventory);
    debtWrittenOffByBankruptcy += Math.max(0, firm.debt);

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
    firm.posted_wage = 0;
    firm.avg_wage_paid = 0;
    firm.break_even_wage = 0;
    firm.wage_rate = 0;
    firm.revenue_this_tick = 0;
    firm.revenue_last_tick = 0;
    firm.wages_paid_last_tick = 0;
    firm.profit_last_tick = 0;

    for (const household of state.households) {
      if (household.employer_id === firm.id) {
        household.employer_id = -1;
        household.job_role = 0;
        household.contract_wage = 0;
      }
    }
  }

  return {
    cashDestroyedByBankruptcy,
    inventoryDestroyedByBankruptcy,
    debtWrittenOffByBankruptcy
  };
}
