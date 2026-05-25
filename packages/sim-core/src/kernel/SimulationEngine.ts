import type { EventCounts, RunMetadata, SimulationConfig, SimulationState, TickOutput } from "../contracts.js";
import { createInitialState } from "./initState.js";
import { emptySummary } from "./phaseContext.js";
import { hashConfig, mean } from "../utils/math.js";
import { createRng, type Rng } from "../utils/rng.js";
import { runProductionPhase } from "../phases/productionPhase.js";
import { runMarketPhase } from "../phases/marketPhase.js";
import { runWagePhase } from "../phases/wagePhase.js";
import { runAccountingPhase } from "../phases/accountingPhase.js";
import { runProfitDistributionPhase } from "../phases/profitDistributionPhase.js";
import { runLaborPhase } from "../phases/laborPhase.js";
import { runStrategyPhase } from "../phases/strategyPhase.js";
import { runBankingPhase } from "../phases/bankingPhase.js";
import { runBankruptcyPhase } from "../phases/bankruptcyPhase.js";

export interface EngineSnapshot {
  tick: number;
  firms: SimulationState["firms"];
  households: Pick<SimulationState["households"][number], "id" | "employer_id" | "job_role" | "balance">[];
}

export class SimulationEngine {
  private rng: Rng;
  private state: SimulationState;
  readonly metadata: RunMetadata;

  constructor(private readonly config: SimulationConfig) {
    this.rng = createRng(config.seed);
    this.state = createInitialState(config, this.rng);
    this.metadata = {
      run_id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      created_at: new Date().toISOString(),
      seed: config.seed,
      config_hash: hashConfig(config),
      policy_version_map: {
        strategy: "v2",
        labor: "v2",
        production: "v1",
        wages: "v1",
        market: "v1",
        accounting: "v1",
        profit_distribution: "v1",
        banking: "v1",
        bankruptcy: "v1"
      },
      engine_version: "0.1.0"
    };
  }

  getState(): SimulationState {
    return this.state;
  }

  getSnapshot(): EngineSnapshot {
    return {
      tick: this.state.current_tick,
      firms: this.state.firms.map((f) => ({ ...f })),
      households: this.state.households.map((h) => ({
        id: h.id,
        employer_id: h.employer_id,
        job_role: h.job_role,
        balance: h.balance
      }))
    };
  }

  getStaticLayout(): Pick<SimulationState, "firm_positions" | "household_positions" | "bank_positions" | "firm_owner_map"> {
    return {
      firm_positions: this.state.firm_positions,
      household_positions: this.state.household_positions,
      bank_positions: this.state.bank_positions,
      firm_owner_map: this.state.firm_owner_map
    };
  }

  reset(): void {
    this.rng = createRng(this.config.seed);
    this.state = createInitialState(this.config, this.rng);
  }

  step(): TickOutput {
    const event_counts: EventCounts = {};
    const events: TickOutput["events"] = [];
    const summary = emptySummary();
    const ctx = { rng: this.rng, events, event_counts, summary };

    runStrategyPhase(this.state, ctx);
    runLaborPhase(this.state, ctx);
    runProductionPhase(this.state, ctx);
    runWagePhase(this.state, ctx);
    runMarketPhase(this.state, ctx);
    runAccountingPhase(this.state);
    runProfitDistributionPhase(this.state, ctx);
    runBankingPhase(this.state);
    const bankruptcyResult = runBankruptcyPhase(this.state);

    this.state.cumulative_cash_destroyed_by_bankruptcy += bankruptcyResult.cashDestroyedByBankruptcy;
    this.state.cumulative_inventory_destroyed_by_bankruptcy += bankruptcyResult.inventoryDestroyedByBankruptcy;
    this.state.cumulative_debt_written_off_by_bankruptcy += bankruptcyResult.debtWrittenOffByBankruptcy;

    const householdBalances = this.state.households.map((h) => h.balance);
    const householdMeanBalance = mean(householdBalances);
    const householdMedianBalance = this.median(householdBalances);

    const firmCapital = this.state.firms.map((f) => f.balance);
    const totalFirmCapital = firmCapital.reduce((acc, value) => acc + value, 0);
    const totalHouseholdCash = householdBalances.reduce((acc, value) => acc + value, 0);
    const totalFirmCash = totalFirmCapital;
    const totalHouseholdAndFirmCash = totalHouseholdCash + totalFirmCash;
    const firmShareExcludingBankPct =
      totalHouseholdAndFirmCash > 0 ? (totalFirmCash / totalHouseholdAndFirmCash) * 100 : 0;
    const householdShareExcludingBankPct =
      totalHouseholdAndFirmCash > 0 ? (totalHouseholdCash / totalHouseholdAndFirmCash) * 100 : 0;

    const unfilledPositionsAllFirms = this.state.firms.reduce((acc, firm) => {
      const deficitProd = Math.max(0, firm.target_prod_workers - firm.num_prod_workers);
      const deficitLogi = Math.max(0, firm.target_logi_workers - firm.num_logi_workers);
      const deficitSales = Math.max(0, firm.target_sales_workers - firm.num_sales_workers);
      return acc + deficitProd + deficitLogi + deficitSales;
    }, 0);

    const unfilledPositionsActiveFirmsOnly = this.state.firms.reduce((acc, firm) => {
      if (firm.is_bankrupt) return acc;
      const deficitProd = Math.max(0, firm.target_prod_workers - firm.num_prod_workers);
      const deficitLogi = Math.max(0, firm.target_logi_workers - firm.num_logi_workers);
      const deficitSales = Math.max(0, firm.target_sales_workers - firm.num_sales_workers);
      return acc + deficitProd + deficitLogi + deficitSales;
    }, 0);

    const totalVacancies = this.state.firms.reduce((acc, firm) => {
      if (firm.is_bankrupt) return acc;
      const vacancies =
        Math.max(0, firm.target_prod_workers - firm.num_prod_workers) +
        Math.max(0, firm.target_logi_workers - firm.num_logi_workers) +
        Math.max(0, firm.target_sales_workers - firm.num_sales_workers);
      return acc + vacancies;
    }, 0);
    const postedWageWeightedSum = this.state.firms.reduce((acc, firm) => {
      if (firm.is_bankrupt) return acc;
      const vacancies =
        Math.max(0, firm.target_prod_workers - firm.num_prod_workers) +
        Math.max(0, firm.target_logi_workers - firm.num_logi_workers) +
        Math.max(0, firm.target_sales_workers - firm.num_sales_workers);
      return acc + vacancies * firm.posted_wage;
    }, 0);
    const avgPostedWageVacancyWeighted = totalVacancies > 0 ? postedWageWeightedSum / totalVacancies : 0;

    const totalWorkersEmployed = this.state.firms.reduce(
      (acc, f) => acc + f.num_prod_workers + f.num_logi_workers + f.num_sales_workers,
      0
    );
    const avgActualWageWorkerWeighted =
      totalWorkersEmployed > 0 ? this.state.firms.reduce((acc, f) => acc + f.wages_paid_last_tick, 0) / totalWorkersEmployed : 0;

    const tickOutput: TickOutput = {
      tick_index: this.state.current_tick,
      summary_metrics: summary,
      event_counts,
      events,
      optional_snapshot: {
        firm_bankrupt: this.state.firms.map((f) => f.is_bankrupt),
        firm_inventory: this.state.firms.map((f) => f.inventory),
        firm_price: this.state.firms.map((f) => f.price),
        firm_capital: firmCapital,
        firm_total_workers: this.state.firms.map(
          (f) => f.num_prod_workers + f.num_logi_workers + f.num_sales_workers
        ),
        firm_wage_rate: this.state.firms.map((f) => f.wage_rate),
        firm_posted_wage: this.state.firms.map((f) => f.posted_wage),
        firm_avg_wage_paid: this.state.firms.map((f) => f.avg_wage_paid),
        firm_break_even_wage: this.state.firms.map((f) => f.break_even_wage),
        avg_posted_wage_vacancy_weighted: avgPostedWageVacancyWeighted,
        avg_actual_wage_worker_weighted: avgActualWageWorkerWeighted,
        household_mean_balance: householdMeanBalance,
        household_median_balance: householdMedianBalance,
        firm_share_excluding_bank_pct: firmShareExcludingBankPct,
        household_share_excluding_bank_pct: householdShareExcludingBankPct,
        unfilled_positions_active_firms_only: unfilledPositionsActiveFirmsOnly,
        unfilled_positions_all_firms: unfilledPositionsAllFirms,
        cash_destroyed_by_bankruptcy_this_tick: bankruptcyResult.cashDestroyedByBankruptcy,
        inventory_destroyed_by_bankruptcy_this_tick: bankruptcyResult.inventoryDestroyedByBankruptcy,
        debt_written_off_by_bankruptcy_this_tick: bankruptcyResult.debtWrittenOffByBankruptcy,
        cumulative_cash_destroyed_by_bankruptcy: this.state.cumulative_cash_destroyed_by_bankruptcy,
        cumulative_inventory_destroyed_by_bankruptcy: this.state.cumulative_inventory_destroyed_by_bankruptcy,
        cumulative_debt_written_off_by_bankruptcy: this.state.cumulative_debt_written_off_by_bankruptcy
      }
    };
    this.state.current_tick += 1;
    return tickOutput;
  }

  private median(values: number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 0) {
      return (sorted[middle - 1]! + sorted[middle]!) / 2;
    }
    return sorted[middle]!;
  }
}
