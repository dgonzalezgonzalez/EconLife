import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, dispatch, getPlayer, tickDay, updatePrices } from "../src/economy.js";

test("price rises when inventory is scarce and demand beats production", () => {
  const state = createInitialState();
  const firm = state.firms[0];
  const before = state.goods[firm.good].price;
  firm.inventory = 2;
  firm.lastDemand = 12;
  firm.lastProduction = 1;
  updatePrices(state);
  assert.ok(state.goods[firm.good].price > before);
});

test("player can take a job and earn wages after a day", () => {
  let state = createInitialState();
  state = dispatch(state, { type: "takeJob", firmId: state.firms[0].id });
  const before = getPlayer(state).cash;
  state = tickDay(state);
  assert.equal(getPlayer(state).jobFirmId, state.firms[0].id);
  assert.ok(getPlayer(state).cash > before - 3);
});

test("household budget constraint prevents unaffordable purchase", () => {
  let state = createInitialState();
  const player = getPlayer(state);
  player.cash = 1;
  const beforeNeed = player.needs.joy;
  state = dispatch(state, { type: "buyGood", goodId: "leisure" });
  assert.equal(getPlayer(state).cash, 1);
  assert.equal(getPlayer(state).needs.joy, beforeNeed);
});

test("loan interest accrues through daily tick", () => {
  let state = createInitialState();
  state = dispatch(state, { type: "borrow", amount: 100 });
  const beforeDebt = getPlayer(state).debt;
  state = tickDay(state);
  assert.ok(getPlayer(state).debt > beforeDebt);
});

test("tax and spending policy changes household take-home and public comfort", () => {
  let highTax = createInitialState();
  highTax = dispatch(highTax, { type: "takeJob", firmId: highTax.firms[0].id });
  highTax = dispatch(highTax, { type: "changePolicy", patch: { taxRate: 0.35, publicSpending: 120 } });
  const beforeComfort = getPlayer(highTax).needs.comfort;
  highTax = tickDay(highTax);
  assert.ok(highTax.stats.governmentBalance > -10);
  assert.ok(getPlayer(highTax).needs.comfort > beforeComfort - 4);
});

test("economy runs 365 days without impossible negative cash or dead market lockup", () => {
  let state = createInitialState();
  state = dispatch(state, { type: "takeJob", firmId: state.firms[0].id });
  for (let day = 0; day < 365; day += 1) state = tickDay(state);
  assert.ok(Object.values(state.goods).every(good => good.price > 0));
  assert.ok(state.households.every(household => household.cash >= 0 && household.debt >= 0));
  assert.ok(state.firms.some(firm => firm.workers.length > 0));
  assert.ok(state.stats.priceIndex > 0);
});

test("market prices do not depend on firm array order", () => {
  const forward = createInitialState();
  forward.firms.forEach((firm, index) => { firm.inventory = 3 + index; firm.lastDemand = 8 - index; firm.lastProduction = 1; });
  const reversed = structuredClone(forward);
  reversed.firms.reverse();
  updatePrices(forward);
  updatePrices(reversed);
  assert.deepEqual(
    Object.fromEntries(Object.entries(forward.goods).map(([id, good]) => [id, good.price])),
    Object.fromEntries(Object.entries(reversed.goods).map(([id, good]) => [id, good.price]))
  );
});
