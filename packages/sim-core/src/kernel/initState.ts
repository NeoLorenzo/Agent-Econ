import type { Bank, Firm, Household, Position, SimulationConfig, SimulationState } from "../contracts.js";
import type { Rng } from "../utils/rng.js";

function distanceSq(a: Position, b: Position): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function generatePositions(total: number, rng: Rng): Position[] {
  const positions: Position[] = [];
  const minDistSq = 0.0025;
  let attempts = 0;
  while (positions.length < total && attempts < 100000) {
    attempts += 1;
    const candidate = { x: rng.nextFloat(), y: rng.nextFloat() };
    const ok = positions.every((p) => distanceSq(p, candidate) >= minDistSq);
    if (ok) positions.push(candidate);
  }

  while (positions.length < total) {
    positions.push({ x: rng.nextFloat(), y: rng.nextFloat() });
  }

  rng.shuffleInPlace(positions);
  return positions;
}

export function createInitialState(config: SimulationConfig, rng: Rng): SimulationState {
  const firms: Firm[] = [];
  for (let i = 0; i < config.N_F; i += 1) {
    firms.push({
      id: i,
      owner_id: -1,
      balance: config.firm_initial_capital,
      debt: 0,
      price: config.p,
      wage_rate: config.wage_rate,
      inventory: 0,
      target_inventory: 0,
      revenue_this_tick: 0,
      units_sold_last_tick: 0,
      production_cost_last_tick: 0,
      wages_paid_last_tick: 0,
      profit_last_tick: 0,
      previous_profit: 0,
      num_prod_workers: 0,
      num_logi_workers: 0,
      num_sales_workers: 0,
      target_prod_workers: config.min_target_workers,
      target_logi_workers: 0,
      target_sales_workers: 0,
      failed_to_hire_last_tick: false,
      is_bankrupt: false,
      health_inventory: 0,
      health_sales: 0,
      health_profit: 0,
      health_capital: 0
    });
  }

  const households: Household[] = [];
  const hhStartingBalance = config.M0 / config.N_H;
  for (let i = 0; i < config.N_H; i += 1) {
    households.push({
      id: i,
      balance: hhStartingBalance,
      size: config.household_size,
      employer_id: -1,
      job_role: 0,
      last_shopping_firm_id: -1
    });
  }

  const banks: Bank[] = [];
  for (let i = 0; i < config.N_B; i += 1) {
    banks.push({ id: i, balance: 1e12 });
  }

  const allPositions = generatePositions(config.N_F + config.N_H + config.N_B, rng);
  const firm_positions = allPositions.slice(0, config.N_F);
  const household_positions = allPositions.slice(config.N_F, config.N_F + config.N_H);
  const bank_positions = allPositions.slice(config.N_F + config.N_H);

  const firm_owner_map: Record<number, number> = {};
  for (const firm of firms) {
    let bestHousehold = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const hh of households) {
      const d = distanceSq(firm_positions[firm.id]!, household_positions[hh.id]!);
      if (d < bestDist) {
        bestDist = d;
        bestHousehold = hh.id;
      }
    }
    firm.owner_id = bestHousehold;
    firm_owner_map[firm.id] = bestHousehold;

    const owner = households[bestHousehold]!;
    owner.employer_id = firm.id;
    owner.job_role = 1;

    firm.num_prod_workers += 1;
    firm.target_prod_workers = 1;
  }

  const salesHistoryTicks = Math.max(1, config.sales_history_ticks);
  const firm_sales_history = Array.from({ length: config.N_F }, () =>
    Array.from({ length: salesHistoryTicks }, () => 0)
  );

  return {
    config,
    current_tick: 0,
    firms,
    households,
    banks,
    firm_positions,
    household_positions,
    bank_positions,
    firm_owner_map,
    firm_sales_history,
    firm_sales_ewma_short: Array.from({ length: config.N_F }, () => 0),
    firm_sales_ewma_long: Array.from({ length: config.N_F }, () => 0),
    firm_profit_ewma_short: Array.from({ length: config.N_F }, () => 0),
    firm_profit_ewma_long: Array.from({ length: config.N_F }, () => 0)
  };
}

