export interface UnifiedStrategyConfig {
  health_check_params?: Record<string, number>;
  impulse_weight_params?: Record<string, number>;
  action_synthesis_params?: Record<string, number>;
}

export interface SimulationConfig {
  N_H: number;
  N_F: number;
  N_B: number;
  interest_rate: number;
  loan_repayment_rate: number;
  wage_rate: number;
  job_switching_wage_threshold: number;
  p: number;
  sales_history_ticks: number;
  min_target_workers: number;
  logistics_to_production_ratio: number;
  sales_to_production_ratio: number;
  household_size: number;
  food_per_person: number;
  production_per_worker: number;
  raw_material_cost_per_unit: number;
  target_inventory_production_ticks_factor: number;
  sales_expectation_alpha?: number;
  inventory_coverage_ticks?: number;
  inventory_gap_correction_rate?: number;
  firm_initial_capital: number;
  M0: number;
  max_hires_per_tick_rate: number;
  matching_efficiency?: number;
  matching_alpha?: number;
  initial_employment_rate?: number;
  labor_share_target?: number;
  target_profit_margin?: number;
  target_labor_tightness?: number;
  wage_adjustment_rate?: number;
  worker_bargaining_power?: number;
  reservation_wage_base?: number;
  reservation_wage_dispersion?: number;
  wage_search_adjustment_rate?: number;
  wage_adjustment_speed?: number;
  seed: number;
  ticks_per_second: number;
  enable_proximity_choice: boolean;
  shopping_firms_to_consider: number;
  customer_loyalty_chance: number;
  firm_layoff_capital_threshold_factor: number;
  firm_hiring_revenue_threshold_factor: number;
  dividend_payout_rate: number;
  unified_strategy_ai?: UnifiedStrategyConfig;
}

export interface Firm {
  id: number;
  owner_id: number;
  balance: number;
  debt: number;
  price: number;
  wage_rate: number;
  posted_wage: number;
  avg_wage_paid: number;
  break_even_wage: number;
  expected_sales: number;
  vacancies_posted_last_tick: number;
  vacancies_filled_last_tick: number;
  unfilled_vacancies_last_tick: number;
  inventory: number;
  target_inventory: number;
  revenue_this_tick: number;
  revenue_last_tick: number;
  units_sold_last_tick: number;
  production_cost_last_tick: number;
  wages_paid_last_tick: number;
  profit_last_tick: number;
  previous_profit: number;
  num_prod_workers: number;
  num_logi_workers: number;
  num_sales_workers: number;
  target_prod_workers: number;
  target_logi_workers: number;
  target_sales_workers: number;
  failed_to_hire_last_tick: boolean;
  is_bankrupt: boolean;
  health_inventory: number;
  health_sales: number;
  health_profit: number;
  health_capital: number;
}

export interface Household {
  id: number;
  balance: number;
  size: number;
  employer_id: number;
  job_role: 0 | 1 | 2 | 3;
  contract_wage: number;
  reservation_wage: number;
  last_shopping_firm_id: number;
}

export interface Bank {
  id: number;
  balance: number;
}

export interface Position {
  x: number;
  y: number;
}

export interface SimulationState {
  config: SimulationConfig;
  current_tick: number;
  firms: Firm[];
  households: Household[];
  banks: Bank[];
  firm_positions: Position[];
  household_positions: Position[];
  bank_positions: Position[];
  firm_owner_map: Record<number, number>;
  firm_sales_history: number[][];
  firm_sales_ewma_short: number[];
  firm_sales_ewma_long: number[];
  firm_profit_ewma_short: number[];
  firm_profit_ewma_long: number[];
  cumulative_cash_destroyed_by_bankruptcy: number;
  cumulative_inventory_destroyed_by_bankruptcy: number;
  cumulative_debt_written_off_by_bankruptcy: number;
}

export interface TickTransaction {
  type: "spending" | "wage";
  from_id: number;
  to_id: number;
  amount: number;
}

export interface TickSummary {
  total_production_units: number;
  total_production_cost: number;
  total_sales_volume: number;
  total_sales_units: number;
  total_wages_paid: number;
  unemployment_rate: number;
  total_dividends_paid: number;
}

export type EventCounts = Record<string, number>;

export interface RunMetadata {
  run_id: string;
  created_at: string;
  seed: number;
  config_hash: string;
  policy_version_map: Record<string, string>;
  engine_version: string;
}

export interface TickOutput {
  tick_index: number;
  summary_metrics: TickSummary;
  event_counts: EventCounts;
  events: TickTransaction[];
  optional_snapshot?: {
    firm_bankrupt: boolean[];
    firm_inventory: number[];
    firm_price: number[];
    firm_capital: number[];
    firm_total_workers: number[];
    firm_wage_rate: number[];
    firm_posted_wage: number[];
    firm_avg_wage_paid: number[];
    firm_break_even_wage: number[];
    avg_posted_wage_vacancy_weighted: number;
    avg_actual_wage_worker_weighted: number;
    household_mean_balance: number;
    household_median_balance: number;
    firm_share_excluding_bank_pct: number;
    household_share_excluding_bank_pct: number;
    unfilled_positions_active_firms_only: number;
    unfilled_positions_all_firms: number;
    cash_destroyed_by_bankruptcy_this_tick: number;
    inventory_destroyed_by_bankruptcy_this_tick: number;
    debt_written_off_by_bankruptcy_this_tick: number;
    cumulative_cash_destroyed_by_bankruptcy: number;
    cumulative_inventory_destroyed_by_bankruptcy: number;
    cumulative_debt_written_off_by_bankruptcy: number;
  };
}
