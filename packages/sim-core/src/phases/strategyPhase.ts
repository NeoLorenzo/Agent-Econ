import type { Firm, SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";
import { incEvent } from "../kernel/phaseContext.js";
import { clamp } from "../utils/math.js";

function healthParam(sim: SimulationState, key: string, fallback: number): number {
  return sim.config.unified_strategy_ai?.health_check_params?.[key] ?? fallback;
}

function impulseParam(sim: SimulationState, key: string, fallback: number): number {
  return sim.config.unified_strategy_ai?.impulse_weight_params?.[key] ?? fallback;
}

function actionParam(sim: SimulationState, key: string, fallback: number): number {
  return sim.config.unified_strategy_ai?.action_synthesis_params?.[key] ?? fallback;
}

function estimateReservationWageForNearbyWorkers(sim: SimulationState, firmId: number): number {
  const unemployed = sim.households.filter((h) => h.employer_id === -1);
  const pool = unemployed.length > 0 ? unemployed : sim.households;
  if (pool.length === 0) return 0;

  const fp = sim.firm_positions[firmId]!;
  const k = Math.min(25, pool.length);
  const nearest = [...pool]
    .map((h) => {
      const hp = sim.household_positions[h.id]!;
      const dx = fp.x - hp.x;
      const dy = fp.y - hp.y;
      return { reservation: h.reservation_wage, distSq: dx * dx + dy * dy };
    })
    .sort((a, b) => a.distSq - b.distSq)
    .slice(0, k);

  const total = nearest.reduce((acc, x) => acc + Math.max(0, x.reservation), 0);
  return total / nearest.length;
}

function averageReservationWage(sim: SimulationState): number {
  const unemployed = sim.households.filter((h) => h.employer_id === -1);
  const pool = unemployed.length > 0 ? unemployed : sim.households;
  if (pool.length === 0) return 0;
  const total = pool.reduce((acc, h) => acc + Math.max(0, h.reservation_wage), 0);
  return total / pool.length;
}

function calculateHealthScores(sim: SimulationState): void {
  const active = sim.firms.filter((f) => !f.is_bankrupt);
  if (sim.current_tick === 0) {
    for (const firm of active) {
      sim.firm_sales_ewma_short[firm.id] = firm.units_sold_last_tick;
      sim.firm_sales_ewma_long[firm.id] = firm.units_sold_last_tick;
      sim.firm_profit_ewma_short[firm.id] = firm.profit_last_tick;
      sim.firm_profit_ewma_long[firm.id] = firm.profit_last_tick;
    }
  }

  const healthyRatio = healthParam(sim, "inventory_ratio_healthy", 1.0);
  const critSurplus = healthParam(sim, "inventory_ratio_critical_surplus", 5.0);
  const critShortage = healthParam(sim, "inventory_ratio_critical_shortage", 0.0);
  const salesShortTicks = healthParam(sim, "sales_trend_ema_short_ticks", 3);
  const salesLongTicks = healthParam(sim, "sales_trend_ema_long_ticks", 10);
  const profitShortTicks = healthParam(sim, "profit_trend_ema_short_ticks", 3);
  const profitLongTicks = healthParam(sim, "profit_trend_ema_long_ticks", 10);
  const trendScaler = healthParam(sim, "trend_ratio_tanh_scaler", 2.0);
  const capHealthy = healthParam(sim, "capital_coverage_healthy_ticks", 20.0);
  const capCritical = healthParam(sim, "capital_coverage_critical_ticks", 2.0);

  const alphaSalesShort = 2 / (salesShortTicks + 1);
  const alphaSalesLong = 2 / (salesLongTicks + 1);
  const alphaProfitShort = 2 / (profitShortTicks + 1);
  const alphaProfitLong = 2 / (profitLongTicks + 1);

  for (const firm of active) {
    const targetInv = Math.max(1, firm.target_inventory);
    const invRatio = firm.inventory / targetInv;
    let invHealth = 1.0;
    if (invRatio > healthyRatio) {
      const denominator = healthyRatio - critSurplus;
      const slope = denominator === 0 ? 0 : 2.0 / denominator;
      const intercept = 1.0 - slope * healthyRatio;
      invHealth = slope * invRatio + intercept;
    } else if (invRatio < healthyRatio) {
      const denominator = healthyRatio - critShortage;
      const slope = denominator === 0 ? 0 : 2.0 / denominator;
      const intercept = -1.0 - slope * critShortage;
      invHealth = slope * invRatio + intercept;
    }
    firm.health_inventory = clamp(invHealth, -1.0, 1.0);

    const id = firm.id;
    sim.firm_sales_ewma_short[id] =
      alphaSalesShort * firm.units_sold_last_tick + (1 - alphaSalesShort) * sim.firm_sales_ewma_short[id]!;
    sim.firm_sales_ewma_long[id] =
      alphaSalesLong * firm.units_sold_last_tick + (1 - alphaSalesLong) * sim.firm_sales_ewma_long[id]!;
    sim.firm_profit_ewma_short[id] =
      alphaProfitShort * firm.profit_last_tick + (1 - alphaProfitShort) * sim.firm_profit_ewma_short[id]!;
    sim.firm_profit_ewma_long[id] =
      alphaProfitLong * firm.profit_last_tick + (1 - alphaProfitLong) * sim.firm_profit_ewma_long[id]!;

    const salesRatio =
      sim.firm_sales_ewma_long[id] === 0 ? 1 : sim.firm_sales_ewma_short[id]! / sim.firm_sales_ewma_long[id]!;
    const profitRatio =
      sim.firm_profit_ewma_long[id] === 0 ? 1 : sim.firm_profit_ewma_short[id]! / sim.firm_profit_ewma_long[id]!;

    firm.health_sales = Math.tanh((salesRatio - 1) * trendScaler);
    firm.health_profit = Math.tanh((profitRatio - 1) * trendScaler);

    const wagesPaid = firm.wages_paid_last_tick;
    const coverage = wagesPaid > 0 ? firm.balance / wagesPaid : capHealthy;
    const normalized = (coverage - capCritical) / (capHealthy - capCritical);
    firm.health_capital = clamp(normalized * 2 - 1, -1.0, 1.0);
  }
}

function applyUnifiedStrategy(sim: SimulationState): void {
  const active = sim.firms.filter((f) => !f.is_bankrupt);
  const maxPriceAdjustment = actionParam(sim, "max_price_adjustment_factor", 0.05);
  const avgReservation = averageReservationWage(sim);
  const bargainingPower = clamp(sim.config.worker_bargaining_power ?? 0.5, 0, 1);
  const salesExpectationAlpha = clamp(sim.config.sales_expectation_alpha ?? 0.35, 0, 1);
  const inventoryCoverageTicks =
    sim.config.inventory_coverage_ticks ?? sim.config.target_inventory_production_ticks_factor;
  const inventoryGapCorrectionRate = sim.config.inventory_gap_correction_rate ?? 0.25;
  const wageSearchAdjustmentRate = sim.config.wage_search_adjustment_rate ?? 0.12;
  const wageAdjustmentSpeed = clamp(sim.config.wage_adjustment_speed ?? 0.2, 0, 1);
  const laborForce = Math.max(1, sim.households.length);
  const unemployedCount = sim.households.filter((h) => h.employer_id === -1).length;
  const excessLaborSupply = unemployedCount / laborForce;
  const laborBundleWorkers =
    1 + sim.config.logistics_to_production_ratio + sim.config.sales_to_production_ratio;

  for (const firm of active) {
    const priceImpulse = clamp(
      firm.health_inventory * impulseParam(sim, "price_impulse_weight_inventory", 0) +
        firm.health_sales * impulseParam(sim, "price_impulse_weight_sales", 0) +
        firm.health_profit * impulseParam(sim, "price_impulse_weight_profit", 0),
      -1,
      1
    );

    const nextPrice = firm.price * (1 + priceImpulse * maxPriceAdjustment);
    firm.price = nextPrice;

    const expectedSales =
      salesExpectationAlpha * firm.units_sold_last_tick + (1 - salesExpectationAlpha) * firm.expected_sales;
    firm.expected_sales = expectedSales;
    const desiredInventory = expectedSales * inventoryCoverageTicks;
    const inventoryGap = desiredInventory - firm.inventory;
    const desiredProduction = expectedSales + inventoryGapCorrectionRate * inventoryGap;
    const productionWorkers = Math.ceil(Math.max(0, desiredProduction) / sim.config.production_per_worker);

    const logiWorkers = Math.ceil(productionWorkers * sim.config.logistics_to_production_ratio);
    const salesWorkers = Math.ceil(productionWorkers * sim.config.sales_to_production_ratio);

    const currentProductionCapacity = firm.num_prod_workers * sim.config.production_per_worker;
    const marginalUnits = Math.min(
      sim.config.production_per_worker,
      Math.max(0, desiredProduction - currentProductionCapacity)
    );
    const bundleSurplus = marginalUnits * (nextPrice - sim.config.raw_material_cost_per_unit);
    const breakEvenWage = laborBundleWorkers > 0 ? bundleSurplus / laborBundleWorkers : 0;
    firm.break_even_wage = breakEvenWage;

    const nearbyReservationWage = estimateReservationWageForNearbyWorkers(sim, firm.id) || avgReservation;
    const vacanciesPosted = Math.max(0, firm.vacancies_posted_last_tick);
    const unfilledVacancies = Math.max(0, firm.unfilled_vacancies_last_tick);
    const unfilledRate = vacanciesPosted > 0 ? unfilledVacancies / vacanciesPosted : 0;
    let targetPostedWage: number | null = null;
    if (breakEvenWage > nearbyReservationWage) {
      const bargainingWage =
        nearbyReservationWage + bargainingPower * (breakEvenWage - nearbyReservationWage);
      const searchPressure = wageSearchAdjustmentRate * (unfilledRate - excessLaborSupply);
      targetPostedWage = bargainingWage * Math.exp(searchPressure);
    }
    const profitableVacancy = targetPostedWage !== null && targetPostedWage <= breakEvenWage;
    if (profitableVacancy) {
      const nextTargetPostedWage = targetPostedWage as number;
      firm.posted_wage =
        firm.posted_wage + wageAdjustmentSpeed * (nextTargetPostedWage - firm.posted_wage);
    }
    firm.wage_rate = firm.posted_wage;

    const expectedUnitLaborCost =
      firm.posted_wage * laborBundleWorkers / Math.max(1e-6, sim.config.production_per_worker);
    const expectedUnitCost = sim.config.raw_material_cost_per_unit + expectedUnitLaborCost;
    const expectedUnitMargin = firm.price - expectedUnitCost;

    const lowCapitalVeto = firm.health_capital < -0.5;
    const currentTotal = firm.num_prod_workers + firm.num_logi_workers + firm.num_sales_workers;
    const proposedTotal = productionWorkers + logiWorkers + salesWorkers;
    const expansionRequested = proposedTotal > currentTotal;
    const canExpand = expectedUnitMargin > 0 && profitableVacancy && !lowCapitalVeto;

    firm.target_prod_workers = canExpand || !expansionRequested
      ? productionWorkers
      : Math.min(productionWorkers, firm.num_prod_workers);
    firm.target_logi_workers = canExpand || !expansionRequested
      ? logiWorkers
      : Math.min(logiWorkers, firm.num_logi_workers);
    firm.target_sales_workers = canExpand || !expansionRequested
      ? salesWorkers
      : Math.min(salesWorkers, firm.num_sales_workers);
    firm.target_inventory = Math.max(1, Math.round(desiredInventory));
  }
}

function enforcePriceFloor(sim: SimulationState, ctx: PhaseContext): void {
  for (const firm of sim.firms) {
    if (firm.is_bankrupt) continue;
    const totalCost = firm.production_cost_last_tick + firm.wages_paid_last_tick;
    const referenceWage = firm.avg_wage_paid > 0 ? firm.avg_wage_paid : firm.posted_wage;
    const fallback = sim.config.raw_material_cost_per_unit + referenceWage / sim.config.production_per_worker;
    let unitCost = firm.units_sold_last_tick > 0 ? totalCost / firm.units_sold_last_tick : fallback;
    if (unitCost > fallback * 3.0) {
      unitCost = fallback;
    }
    if (firm.price < unitCost) {
      firm.price = unitCost;
      incEvent(ctx.event_counts, "price_floor_hits");
    }
  }
}

export function runStrategyPhase(state: SimulationState, ctx: PhaseContext): void {
  calculateHealthScores(state);
  applyUnifiedStrategy(state);
  enforcePriceFloor(state, ctx);
  for (const firm of state.firms) {
    firm.previous_profit = firm.profit_last_tick;
  }
}
