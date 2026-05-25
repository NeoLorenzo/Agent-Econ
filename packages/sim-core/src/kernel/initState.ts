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

function splitInteger(total: number, buckets: number): number[] {
  if (buckets <= 0) return [];
  const base = Math.floor(total / buckets);
  const remainder = total % buckets;
  return Array.from({ length: buckets }, (_, i) => base + (i < remainder ? 1 : 0));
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
      posted_wage: config.wage_rate,
      avg_wage_paid: 0,
      break_even_wage: config.wage_rate,
      expected_sales: 0,
      vacancies_posted_last_tick: 0,
      vacancies_filled_last_tick: 0,
      unfilled_vacancies_last_tick: 0,
      inventory: 0,
      target_inventory: 0,
      revenue_this_tick: 0,
      revenue_last_tick: 0,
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
  const reservationWageBase = config.reservation_wage_base ?? config.wage_rate;
  const reservationWageDispersion = Math.max(0, config.reservation_wage_dispersion ?? 0.2);
  for (let i = 0; i < config.N_H; i += 1) {
    const reservationNoise = (rng.nextFloat() * 2 - 1) * reservationWageDispersion;
    const reservationWage = Math.max(0, reservationWageBase * (1 + reservationNoise));
    households.push({
      id: i,
      balance: hhStartingBalance,
      size: config.household_size,
      employer_id: -1,
      job_role: 0,
      contract_wage: 0,
      reservation_wage: reservationWage,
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
    owner.contract_wage = firm.posted_wage;

    firm.num_prod_workers += 1;
    firm.target_prod_workers = 1;
  }

  const demandUnitsPerTick = config.N_H * config.household_size * config.food_per_person;
  const requiredProdWorkers = Math.ceil(demandUnitsPerTick / Math.max(1, config.production_per_worker));
  const initialEmploymentRate = Math.max(0, Math.min(1, config.initial_employment_rate ?? 0.72));
  const targetEmployedWorkers = Math.max(
    config.N_F,
    Math.min(config.N_H, Math.round(config.N_H * initialEmploymentRate))
  );

  const logiRatio = Math.max(0, config.logistics_to_production_ratio);
  const salesRatio = Math.max(0, config.sales_to_production_ratio);
  const maxProdSearch = Math.min(requiredProdWorkers, config.N_H);
  let startupProdWorkers = 0;
  for (let prod = maxProdSearch; prod >= 0; prod -= 1) {
    const supportNeeded = Math.ceil(prod * logiRatio) + Math.ceil(prod * salesRatio);
    if (prod + supportNeeded <= targetEmployedWorkers) {
      startupProdWorkers = prod;
      break;
    }
  }
  startupProdWorkers = Math.max(config.N_F, startupProdWorkers);
  let startupLogiWorkers = Math.ceil(startupProdWorkers * logiRatio);
  let startupSalesWorkers = Math.ceil(startupProdWorkers * salesRatio);

  const maxSupportWorkers = Math.max(0, targetEmployedWorkers - startupProdWorkers);
  const desiredSupportWorkers = startupLogiWorkers + startupSalesWorkers;
  if (desiredSupportWorkers > maxSupportWorkers) {
    if (logiRatio + salesRatio > 0) {
      const logiShare = logiRatio / (logiRatio + salesRatio);
      startupLogiWorkers = Math.min(startupLogiWorkers, Math.round(maxSupportWorkers * logiShare));
      startupSalesWorkers = Math.min(startupSalesWorkers, maxSupportWorkers - startupLogiWorkers);
    } else {
      startupLogiWorkers = 0;
      startupSalesWorkers = 0;
    }
  }

  const targetProdByFirm = splitInteger(startupProdWorkers, config.N_F);
  const targetLogiByFirm = splitInteger(startupLogiWorkers, config.N_F);
  const targetSalesByFirm = splitInteger(startupSalesWorkers, config.N_F);

  const currentProdByFirm = firms.map((f) => f.num_prod_workers);
  const currentLogiByFirm = firms.map((f) => f.num_logi_workers);
  const currentSalesByFirm = firms.map((f) => f.num_sales_workers);

  const unemploymentPool = households.filter((h) => h.employer_id === -1);
  rng.shuffleInPlace(unemploymentPool);
  let unemploymentCursor = 0;

  const assignToRoleTargets = (role: 1 | 2 | 3, targets: number[], currents: number[]): void => {
    let assignedThisPass = true;
    while (assignedThisPass && unemploymentCursor < unemploymentPool.length) {
      assignedThisPass = false;
      for (let firmId = 0; firmId < config.N_F && unemploymentCursor < unemploymentPool.length; firmId += 1) {
        if ((currents[firmId] ?? 0) >= (targets[firmId] ?? 0)) continue;
        const hh = unemploymentPool[unemploymentCursor++]!;
        hh.employer_id = firmId;
        hh.job_role = role;
        hh.contract_wage = firms[firmId]?.posted_wage ?? config.wage_rate;
        currents[firmId] = (currents[firmId] ?? 0) + 1;
        assignedThisPass = true;
      }
    }
  };

  assignToRoleTargets(1, targetProdByFirm, currentProdByFirm);
  assignToRoleTargets(2, targetLogiByFirm, currentLogiByFirm);
  assignToRoleTargets(3, targetSalesByFirm, currentSalesByFirm);

  const avgDemandPerFirm = demandUnitsPerTick / Math.max(1, config.N_F);
  for (const firm of firms) {
    firm.target_prod_workers = targetProdByFirm[firm.id] ?? 0;
    firm.target_logi_workers = targetLogiByFirm[firm.id] ?? 0;
    firm.target_sales_workers = targetSalesByFirm[firm.id] ?? 0;
    firm.num_prod_workers = currentProdByFirm[firm.id] ?? 0;
    firm.num_logi_workers = currentLogiByFirm[firm.id] ?? 0;
    firm.num_sales_workers = currentSalesByFirm[firm.id] ?? 0;
    firm.target_inventory = Math.max(1, Math.round(avgDemandPerFirm * config.target_inventory_production_ticks_factor));
  }

  const salesHistoryTicks = Math.max(1, config.sales_history_ticks);
  const firm_sales_history = Array.from({ length: config.N_F }, () =>
    Array.from({ length: salesHistoryTicks }, () => 0)
  );

  const startingExpectedSales = demandUnitsPerTick / Math.max(1, config.N_F);
  for (const firm of firms) {
    firm.expected_sales = startingExpectedSales;
  }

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
    firm_profit_ewma_long: Array.from({ length: config.N_F }, () => 0),
    cumulative_cash_destroyed_by_bankruptcy: 0,
    cumulative_inventory_destroyed_by_bankruptcy: 0,
    cumulative_debt_written_off_by_bankruptcy: 0
  };
}
