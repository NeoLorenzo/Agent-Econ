import type { RunMetadata, SimulationConfig, TickOutput } from "@agent-econ/sim-core";

export type WorkerRequest =
  | { type: "createRun"; config: SimulationConfig }
  | { type: "start"; tickMs: number }
  | { type: "pause" }
  | { type: "step" }
  | { type: "reset" }
  | { type: "getStaticLayout" };

export type WorkerResponse =
  | { type: "created"; metadata: RunMetadata; staticLayout: StaticLayout }
  | { type: "tick"; output: TickOutput }
  | { type: "paused" }
  | { type: "reset"; metadata: RunMetadata }
  | { type: "staticLayout"; staticLayout: StaticLayout }
  | { type: "error"; message: string };

export interface StaticLayout {
  firm_positions: Array<{ x: number; y: number }>;
  household_positions: Array<{ x: number; y: number }>;
  bank_positions: Array<{ x: number; y: number }>;
  firm_owner_map: Record<number, number>;
}

