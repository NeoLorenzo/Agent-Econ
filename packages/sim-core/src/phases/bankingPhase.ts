import type { SimulationState } from "../contracts.js";

export function runBankingPhase(state: SimulationState): void {
  if (state.config.N_B === 0 || state.banks.length === 0) return;
  const bank = state.banks[0]!;
  for (const firm of state.firms) {
    if (firm.is_bankrupt || firm.debt <= 0) continue;
    const interest = firm.debt * state.config.interest_rate;
    const principal = firm.debt * state.config.loan_repayment_rate;
    const total = interest + principal;
    firm.balance -= total;
    firm.debt -= principal;
    bank.balance += total;
  }
}

