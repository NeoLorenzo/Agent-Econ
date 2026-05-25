import type { Household, SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";
import { incEvent } from "../kernel/phaseContext.js";

function employedAtFirmByRole(state: SimulationState, firmId: number, role: 1 | 2 | 3): Household[] {
  return state.households.filter((h) => h.employer_id === firmId && h.job_role === role);
}

function payrollDue(state: SimulationState, firmId: number): number {
  return state.households
    .filter((h) => h.employer_id === firmId)
    .reduce((acc, h) => acc + Math.max(0, h.contract_wage), 0);
}

export function runLaborPhase(state: SimulationState, ctx: PhaseContext): void {
  const activeFirms = state.firms.filter((f) => !f.is_bankrupt);

  for (const firm of state.firms) {
    firm.num_prod_workers = employedAtFirmByRole(state, firm.id, 1).length;
    firm.num_logi_workers = employedAtFirmByRole(state, firm.id, 2).length;
    firm.num_sales_workers = employedAtFirmByRole(state, firm.id, 3).length;
  }

  for (const firm of activeFirms) {
    const current = [firm.num_prod_workers, firm.num_logi_workers, firm.num_sales_workers];
    const target = [firm.target_prod_workers, firm.target_logi_workers, firm.target_sales_workers];
    const deficits = target.map((t, i) => Math.max(0, t - current[i]!));
    const surpluses = current.map((c, i) => Math.max(0, c - target[i]!));
    const employees = state.households.filter((h) => h.employer_id === firm.id);
    ctx.rng.shuffleInPlace(employees);

    for (const hh of employees) {
      const roleIdx = hh.job_role - 1;
      if (roleIdx < 0) continue;
      if (surpluses[roleIdx]! > 0) {
        const nextRole = deficits.findIndex((d) => d > 0);
        if (nextRole !== -1) {
          hh.job_role = (nextRole + 1) as 1 | 2 | 3;
          const surplusValue = surpluses[roleIdx] ?? 0;
          const deficitValue = deficits[nextRole] ?? 0;
          surpluses[roleIdx] = surplusValue - 1;
          deficits[nextRole] = deficitValue - 1;
          incEvent(ctx.event_counts, "internal_reassignments");
        }
      }
    }
  }

  for (const firm of activeFirms) {
    const prodSurplus = Math.max(0, firm.num_prod_workers - firm.target_prod_workers);
    const logiSurplus = Math.max(0, firm.num_logi_workers - firm.target_logi_workers);
    const salesSurplus = Math.max(0, firm.num_sales_workers - firm.target_sales_workers);
    let toLayoff = prodSurplus + logiSurplus + salesSurplus;
    if (toLayoff <= 0) continue;

    const ownerId = firm.owner_id;
    const candidates = state.households.filter((h) => h.employer_id === firm.id && h.id !== ownerId);
    ctx.rng.shuffleInPlace(candidates);
    for (const hh of candidates) {
      if (toLayoff <= 0) break;
      if (hh.job_role === 1 && firm.num_prod_workers > firm.target_prod_workers) {
        firm.num_prod_workers -= 1;
      } else if (hh.job_role === 2 && firm.num_logi_workers > firm.target_logi_workers) {
        firm.num_logi_workers -= 1;
      } else if (hh.job_role === 3 && firm.num_sales_workers > firm.target_sales_workers) {
        firm.num_sales_workers -= 1;
      } else {
        continue;
      }

      hh.employer_id = -1;
      hh.job_role = 0;
      hh.contract_wage = 0;
      toLayoff -= 1;
      incEvent(ctx.event_counts, "strategic_layoffs");
    }
  }

  for (const firm of activeFirms) {
    const totalWorkers = firm.num_prod_workers + firm.num_logi_workers + firm.num_sales_workers;
    const layoffThreshold = payrollDue(state, firm.id) * state.config.firm_layoff_capital_threshold_factor;
    if (firm.balance < layoffThreshold && totalWorkers > 1) {
      const ownerId = firm.owner_id;
      const candidates = state.households.filter((h) => h.employer_id === firm.id && h.id !== ownerId);
      if (candidates.length > 0) {
        const victim = ctx.rng.choice(candidates);
        if (victim.job_role === 1) firm.num_prod_workers = Math.max(0, firm.num_prod_workers - 1);
        if (victim.job_role === 2) firm.num_logi_workers = Math.max(0, firm.num_logi_workers - 1);
        if (victim.job_role === 3) firm.num_sales_workers = Math.max(0, firm.num_sales_workers - 1);
        victim.employer_id = -1;
        victim.job_role = 0;
        victim.contract_wage = 0;
        incEvent(ctx.event_counts, "emergency_layoffs");
      }
    }
  }

  for (const firm of state.firms) {
    firm.failed_to_hire_last_tick = false;
    firm.vacancies_posted_last_tick = 0;
    firm.vacancies_filled_last_tick = 0;
    firm.unfilled_vacancies_last_tick = 0;
  }
  const unemployed = state.households.filter((h) => h.employer_id === -1);

  const openPositions: Array<{ firmId: number; role: 1 | 2 | 3; wage: number }> = [];
  for (const firm of activeFirms) {
    const budgetThreshold = payrollDue(state, firm.id) * state.config.firm_hiring_revenue_threshold_factor;
    if (firm.balance <= budgetThreshold) continue;
    const prodDeficit = Math.max(0, firm.target_prod_workers - firm.num_prod_workers);
    const logiDeficit = Math.max(0, firm.target_logi_workers - firm.num_logi_workers);
    const salesDeficit = Math.max(0, firm.target_sales_workers - firm.num_sales_workers);
    if (prodDeficit + logiDeficit + salesDeficit === 0) continue;
    firm.failed_to_hire_last_tick = true;
    for (let i = 0; i < prodDeficit; i += 1) openPositions.push({ firmId: firm.id, role: 1, wage: firm.posted_wage });
    for (let i = 0; i < logiDeficit; i += 1) openPositions.push({ firmId: firm.id, role: 2, wage: firm.posted_wage });
    for (let i = 0; i < salesDeficit; i += 1) openPositions.push({ firmId: firm.id, role: 3, wage: firm.posted_wage });
  }
  for (const job of openPositions) {
    const firm = state.firms[job.firmId]!;
    firm.vacancies_posted_last_tick += 1;
  }

  const U = unemployed.length;
  const V = openPositions.length;
  const matchingEfficiency = Math.max(0, state.config.matching_efficiency ?? 0.75);
  const matchingAlpha = Math.max(0, Math.min(1, state.config.matching_alpha ?? 0.5));
  const maxMatches = Math.floor(
    matchingEfficiency * Math.pow(U, matchingAlpha) * Math.pow(V, 1 - matchingAlpha)
  );
  const matches = Math.max(0, Math.min(U, V, maxMatches));

  const unemploymentPool = [...unemployed];
  const vacancyPool = [...openPositions];
  ctx.rng.shuffleInPlace(unemploymentPool);
  ctx.rng.shuffleInPlace(vacancyPool);

  for (let i = 0; i < matches; i += 1) {
    const worker = unemploymentPool[i]!;
    const job = vacancyPool[i]!;
    worker.employer_id = job.firmId;
    worker.job_role = job.role;
    worker.contract_wage = job.wage;
    const firm = state.firms[job.firmId]!;
    firm.vacancies_filled_last_tick += 1;
    if (job.role === 1) firm.num_prod_workers += 1;
    if (job.role === 2) firm.num_logi_workers += 1;
    if (job.role === 3) firm.num_sales_workers += 1;
    incEvent(ctx.event_counts, "hires");
  }

  for (const firm of state.firms) {
    firm.unfilled_vacancies_last_tick = Math.max(
      0,
      firm.vacancies_posted_last_tick - firm.vacancies_filled_last_tick
    );
  }

  for (const firm of activeFirms) {
    const currentTotal = firm.num_prod_workers + firm.num_logi_workers + firm.num_sales_workers;
    const targetTotal = firm.target_prod_workers + firm.target_logi_workers + firm.target_sales_workers;
    if (currentTotal >= targetTotal) {
      firm.failed_to_hire_last_tick = false;
    }
  }

  const switchingJobs: Array<{ firmId: number; role: 1 | 2 | 3; wage: number }> = [];
  for (const firm of activeFirms) {
    const prodDeficit = Math.max(0, firm.target_prod_workers - firm.num_prod_workers);
    const logiDeficit = Math.max(0, firm.target_logi_workers - firm.num_logi_workers);
    const salesDeficit = Math.max(0, firm.target_sales_workers - firm.num_sales_workers);
    for (let i = 0; i < prodDeficit; i += 1) switchingJobs.push({ firmId: firm.id, role: 1, wage: firm.posted_wage });
    for (let i = 0; i < logiDeficit; i += 1) switchingJobs.push({ firmId: firm.id, role: 2, wage: firm.posted_wage });
    for (let i = 0; i < salesDeficit; i += 1) switchingJobs.push({ firmId: firm.id, role: 3, wage: firm.posted_wage });
  }

  const employed = state.households.filter((h) => h.employer_id !== -1);
  ctx.rng.shuffleInPlace(employed);
  const switchThreshold = state.config.job_switching_wage_threshold;
  for (const hh of employed) {
    const currentEmployer = hh.employer_id;
    const currentWage = currentEmployer === -1 ? 0 : hh.contract_wage;
    const offers = switchingJobs
      .filter((o) => o.firmId !== currentEmployer && o.wage > currentWage * switchThreshold)
      .sort((a, b) => b.wage - a.wage);
    const best = offers[0];
    if (!best) continue;

    const prevFirm = state.firms[currentEmployer]!;
    if (hh.job_role === 1) prevFirm.num_prod_workers = Math.max(0, prevFirm.num_prod_workers - 1);
    if (hh.job_role === 2) prevFirm.num_logi_workers = Math.max(0, prevFirm.num_logi_workers - 1);
    if (hh.job_role === 3) prevFirm.num_sales_workers = Math.max(0, prevFirm.num_sales_workers - 1);
    prevFirm.failed_to_hire_last_tick = true;

    hh.employer_id = best.firmId;
    hh.job_role = best.role;
    hh.contract_wage = best.wage;
    const nextFirm = state.firms[best.firmId]!;
    if (best.role === 1) nextFirm.num_prod_workers += 1;
    if (best.role === 2) nextFirm.num_logi_workers += 1;
    if (best.role === 3) nextFirm.num_sales_workers += 1;

    incEvent(ctx.event_counts, "job_switches");
    const idx = switchingJobs.findIndex(
      (j) => j.firmId === best.firmId && j.role === best.role && j.wage === best.wage
    );
    if (idx !== -1) switchingJobs.splice(idx, 1);
  }

  const unemployedCount = state.households.filter((h) => h.employer_id === -1).length;
  ctx.summary.unemployment_rate = (unemployedCount / state.config.N_H) * 100;
}
