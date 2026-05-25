import type { SimulationConfig } from "@agent-econ/sim-core";

export const defaultConfig: SimulationConfig = {
  N_H: 200,
  N_F: 2,
  N_B: 1,
  interest_rate: 0.001,
  loan_repayment_rate: 0.01,
  wage_rate: 5.0,
  job_switching_wage_threshold: 1.01,
  p: 2.0,
  sales_history_ticks: 10,
  min_target_workers: 1,
  logistics_to_production_ratio: 0.2,
  sales_to_production_ratio: 0.1,
  household_size: 4,
  food_per_person: 1,
  production_per_worker: 5,
  raw_material_cost_per_unit: 0.5,
  target_inventory_production_ticks_factor: 4,
  firm_initial_capital: 5000,
  M0: 40000,
  max_hires_per_tick_rate: 0.05,
  seed: 42,
  ticks_per_second: 5,
  enable_proximity_choice: true,
  shopping_firms_to_consider: 3,
  customer_loyalty_chance: 0.05,
  firm_layoff_capital_threshold_factor: 2.0,
  firm_hiring_revenue_threshold_factor: 1.5,
  dividend_payout_rate: 0.01,
  unified_strategy_ai: {
    health_check_params: {
      inventory_ratio_healthy: 1.0,
      inventory_ratio_critical_surplus: 5.0,
      inventory_ratio_critical_shortage: 0.0,
      sales_trend_ema_short_ticks: 3,
      sales_trend_ema_long_ticks: 10,
      profit_trend_ema_short_ticks: 3,
      profit_trend_ema_long_ticks: 10,
      capital_coverage_healthy_ticks: 20.0,
      capital_coverage_critical_ticks: 2.0,
      trend_ratio_tanh_scaler: 2.0
    },
    impulse_weight_params: {
      price_impulse_weight_inventory: 0.5,
      price_impulse_weight_sales: 0.5,
      price_impulse_weight_profit: 0.1,
      production_impulse_weight_inventory: -0.2,
      production_impulse_weight_sales: 0.3,
      production_impulse_weight_profit: 0.2
    },
    action_synthesis_params: {
      max_price_adjustment_factor: 0.05,
      max_workforce_adjustment_factor: 0.1
    }
  }
};

