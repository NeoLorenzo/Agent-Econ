import type { EventCounts, RunMetadata, SimulationConfig, SimulationState, TickOutput } from "../contracts.js";
import { createInitialState } from "./initState.js";
import { emptySummary } from "./phaseContext.js";
import { hashConfig } from "../utils/math.js";
import { createRng, type Rng } from "../utils/rng.js";
import { runProductionPhase } from "../phases/productionPhase.js";
import { runMarketPhase } from "../phases/marketPhase.js";
import { runPaydayPhase } from "../phases/paydayPhase.js";
import { runProfitDistributionPhase } from "../phases/profitDistributionPhase.js";
import { runLaborPhase } from "../phases/laborPhase.js";
import { runStrategyPhase } from "../phases/strategyPhase.js";
import { runBankingPhase } from "../phases/bankingPhase.js";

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
        production: "v1",
        market: "v1",
        payday: "v1",
        profit_distribution: "v1",
        labor: "v1",
        strategy: "v1",
        banking: "v1"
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

    runProductionPhase(this.state, ctx);
    runMarketPhase(this.state, ctx);
    const totalPayoutByFirm = runPaydayPhase(this.state, ctx);
    runProfitDistributionPhase(this.state, ctx);
    runLaborPhase(this.state, ctx, totalPayoutByFirm);
    runStrategyPhase(this.state, ctx);
    runBankingPhase(this.state);

    const tickOutput: TickOutput = {
      tick_index: this.state.current_tick,
      summary_metrics: summary,
      event_counts,
      events,
      optional_snapshot: {
        firm_bankrupt: this.state.firms.map((f) => f.is_bankrupt)
      }
    };
    this.state.current_tick += 1;
    return tickOutput;
  }
}
