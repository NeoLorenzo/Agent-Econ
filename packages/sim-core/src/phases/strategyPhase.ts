import type { Firm, SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";
import { incEvent } from "../kernel/phaseContext.js";
import { clamp, mean } from "../utils/math.js";

function healthParam(sim: SimulationState, key: string, fallback: number): number {
  return sim.config.unified_strategy_ai?.health_check_params?.[key] ?? fallback;
}

function impulseParam(sim: SimulationState, key: string, fallback: number): number {
  return sim.config.unified_strategy_ai?.impulse_weight_params?.[key] ?? fallback;
}

function actionParam(sim: SimulationState, key: string, fallback: number): number {
  return sim.config.unified_strategy_ai?.action_synthesis_params?.[key] ?? fallback;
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

  for (const firm of active) {
    const priceImpulse = clamp(
      firm.health_inventory * impulseParam(sim, "price_impulse_weight_inventory", 0) +
        firm.health_sales * impulseParam(sim, "price_impulse_weight_sales", 0) +
        firm.health_profit * impulseParam(sim, "price_impulse_weight_profit", 0),
      -1,
      1
    );

    const productionImpulse = clamp(
      firm.health_inventory * impulseParam(sim, "production_impulse_weight_inventory", 0) +
        firm.health_sales * impulseParam(sim, "production_impulse_weight_sales", 0) +
        firm.health_profit * impulseParam(sim, "production_impulse_weight_profit", 0),
      -1,
      1
    );

    const nextPrice = firm.price * (1 + priceImpulse * maxPriceAdjustment);
    firm.price = nextPrice;

    const baseTicks = sim.config.target_inventory_production_ticks_factor;
    const dynamicTicks = baseTicks * (1 + productionImpulse);
    const avgSales = mean(sim.firm_sales_history[firm.id]!);
    const desiredInventory = avgSales * dynamicTicks;
    const productionNeed = desiredInventory - firm.inventory;
    const productionWorkers =
      productionNeed <= 0
        ? sim.config.min_target_workers
        : Math.ceil(Math.max(0, productionNeed) / sim.config.production_per_worker);

    const logiWorkers = Math.ceil(productionWorkers * sim.config.logistics_to_production_ratio);
    const salesWorkers = Math.ceil(productionWorkers * sim.config.sales_to_production_ratio);

    const lowCapitalVeto = firm.health_capital < -0.5;
    const currentTotal = firm.num_prod_workers + firm.num_logi_workers + firm.num_sales_workers;
    const proposedTotal = productionWorkers + logiWorkers + salesWorkers;

    if (!(lowCapitalVeto && proposedTotal > currentTotal)) {
      firm.target_prod_workers = productionWorkers;
      firm.target_logi_workers = logiWorkers;
      firm.target_sales_workers = salesWorkers;
    }
    firm.target_inventory = Math.max(1, Math.round(desiredInventory));
  }
}

function enforcePriceFloor(sim: SimulationState, ctx: PhaseContext): void {
  for (const firm of sim.firms) {
    if (firm.is_bankrupt) continue;
    const totalCost = firm.production_cost_last_tick + firm.wages_paid_last_tick;
    const fallback = sim.config.raw_material_cost_per_unit + firm.wage_rate / sim.config.production_per_worker;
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

