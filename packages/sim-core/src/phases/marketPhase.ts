import type { SimulationState } from "../contracts.js";
import type { PhaseContext } from "../kernel/phaseContext.js";

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function runMarketPhase(state: SimulationState, ctx: PhaseContext): void {
  const activeFirmIds = state.firms.filter((f) => !f.is_bankrupt).map((f) => f.id);
  for (const firm of state.firms) {
    firm.units_sold_last_tick = 0;
  }
  if (activeFirmIds.length === 0) return;

  const chosenFirmIds: number[] = [];
  for (const household of state.households) {
    if (state.config.enable_proximity_choice) {
      const nToConsider = Math.min(state.config.shopping_firms_to_consider, activeFirmIds.length);
      const candidates = activeFirmIds
        .map((firmId) => {
          const fp = state.firm_positions[firmId]!;
          const hp = state.household_positions[household.id]!;
          return {
            firmId,
            d: distSq(fp.x, fp.y, hp.x, hp.y),
            price: state.firms[firmId]!.price
          };
        })
        .sort((a, b) => a.d - b.d)
        .slice(0, nToConsider)
        .sort((a, b) => a.price - b.price);
      chosenFirmIds.push(candidates[0]!.firmId);
    } else {
      chosenFirmIds.push(ctx.rng.choice(activeFirmIds));
    }
  }

  const loyaltyChance = state.config.customer_loyalty_chance;
  if (loyaltyChance > 0) {
    const bankruptIds = new Set(state.firms.filter((f) => f.is_bankrupt).map((f) => f.id));
    for (const household of state.households) {
      const roll = ctx.rng.nextFloat();
      const last = household.last_shopping_firm_id;
      if (roll < loyaltyChance && last !== -1 && !bankruptIds.has(last)) {
        chosenFirmIds[household.id] = last;
      }
    }
  }

  for (const household of state.households) {
    const firmId = chosenFirmIds[household.id]!;
    household.last_shopping_firm_id = firmId;
    const firm = state.firms[firmId]!;
    if (firm.is_bankrupt || firm.price <= 0) continue;

    const requestedQty = household.size * state.config.food_per_person;
    const affordableQty = Math.floor(household.balance / firm.price);
    const request = Math.min(requestedQty, affordableQty);

    if (request > 0 && firm.inventory > 0) {
      const soldQty = Math.min(request, firm.inventory);
      const amount = soldQty * firm.price;
      household.balance -= amount;
      firm.inventory -= soldQty;
      firm.revenue_this_tick += amount;
      firm.units_sold_last_tick += soldQty;

      ctx.summary.total_sales_units += soldQty;
      ctx.summary.total_sales_volume += amount;
      ctx.events.push({
        type: "spending",
        from_id: household.id,
        to_id: firmId,
        amount
      });
    }
  }

  for (const firm of state.firms) {
    const history = state.firm_sales_history[firm.id]!;
    history.pop();
    history.unshift(firm.units_sold_last_tick);
  }
}

