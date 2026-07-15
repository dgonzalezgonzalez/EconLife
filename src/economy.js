const GOODS = {
  food: { name: "Food", basePrice: 8, need: "hunger", icon: "F" },
  energy: { name: "Energy", basePrice: 12, need: "comfort", icon: "E" },
  leisure: { name: "Leisure", basePrice: 18, need: "joy", icon: "L" }
};

const FIRM_BLUEPRINTS = [
  ["Harvest Market", "food", 17, 16],
  ["Volt Works", "energy", 21, 12],
  ["Neon Cinema", "leisure", 19, 10],
  ["Daily Grind", "food", 15, 10],
  ["Sunline Repair", "energy", 18, 9],
  ["Theatre Works", "leisure", 16, 8]
];

const LESSON_TARGETS = {
  scarcity: "Keep cash positive while all needs stay above 45.",
  opportunity: "Spend on one good, then watch other needs fall.",
  supplyDemand: "Advance days until a low-stock good gets more expensive.",
  incentives: "Change tax or spending, then watch firms/households react.",
  inflation: "Compare price index after 30 simulated days."
};

export function createInitialState(seed = 7) {
  const households = [
    makeHousehold("player", "You", 340, true, seed),
    ...Array.from({ length: 28 }, (_, index) =>
      makeHousehold(`h${index + 1}`, npcName(index), 160 + (index % 7) * 18, false, seed + index + 1)
    )
  ];
  return {
    day: 1,
    seed,
    playerId: "player",
    households,
    firms: FIRM_BLUEPRINTS.map(([name, good, wage, inventory], index) => ({
      id: `f${index + 1}`,
      name,
      good,
      wage,
      workers: [],
      vacancies: 2 + (index % 2),
      productivity: 1.8 + index * 0.08,
      inventory,
      revenue: 0,
      payroll: 0,
      cash: 820,
      lastDemand: 0,
      lastProduction: 0
    })),
    goods: Object.fromEntries(
      Object.entries(GOODS).map(([id, good]) => [id, { ...good, id, price: good.basePrice, demand: 0 }])
    ),
    housing: { rent: 36, vacancies: 8, quality: 50 },
    bank: { interestRate: 0.06, deposits: 2800, loans: 1000 },
    policy: { taxRate: 0.12, publicSpending: 62 },
    stats: { unemployment: 0, priceIndex: 100, gdp: 0, averageWage: 0, governmentBalance: 0, povertyRate: 0 },
    lessons: Object.fromEntries(Object.keys(LESSON_TARGETS).map(id => [id, false])),
    selectedView: "home",
    news: ["Welcome to EconLife: prices, jobs, and needs all move together."],
    history: []
  };
}

function makeHousehold(id, name, cash, isPlayer, seed) {
  return {
    id,
    name,
    isPlayer,
    cash,
    jobFirmId: null,
    wage: 0,
    needs: {
      hunger: clamp(72 + (seed % 9), 0, 100),
      comfort: clamp(68 + (seed % 7), 0, 100),
      joy: clamp(64 + (seed % 11), 0, 100)
    },
    skill: 0.8 + (seed % 8) / 20,
    rentTier: "studio",
    debt: isPlayer ? 90 : 30 + (seed % 6) * 20,
    savings: isPlayer ? 40 : 0,
    employedDays: 0
  };
}

function npcName(index) {
  const names = ["Mara", "Jon", "Paz", "Lea", "Noor", "Ivo", "Tala", "Nico", "Uma", "Rui"];
  return `${names[index % names.length]} ${Math.floor(index / names.length) + 1}`;
}

export function getPlayer(state) {
  return state.households.find(household => household.id === state.playerId);
}

export function tickDay(input) {
  const state = cloneState(input);
  state.day += 1;
  state.stats.governmentBalance = state.stats.governmentBalance || 0;
  decayNeeds(state);
  payRentAndInterest(state);
  resolveLaborMarket(state);
  resolveGoodsMarket(state);
  updatePrices(state);
  applyPolicy(state);
  updateStats(state);
  updateLessons(state);
  pushHistory(state);
  return state;
}

export function resolveLaborMarket(state) {
  for (const firm of state.firms) {
    firm.workers = firm.workers.filter(id => state.households.some(h => h.id === id));
    const targetWorkers = clamp(Math.round(1 + firm.lastDemand / 5 + firm.cash / 900), 1, 7);
    firm.vacancies = Math.max(0, targetWorkers - firm.workers.length);
  }
  const unemployed = state.households.filter(h => !h.jobFirmId && !h.isPlayer).sort((a, b) => b.skill - a.skill);
  for (const firm of state.firms.slice().sort((a, b) => b.wage - a.wage)) {
    while (firm.vacancies > 0 && unemployed.length > 0) {
      const worker = unemployed.shift();
      hireWorker(state, worker.id, firm.id);
      firm.vacancies -= 1;
    }
  }
  for (const firm of state.firms) {
    firm.payroll = 0;
    for (const workerId of firm.workers) {
      const worker = state.households.find(h => h.id === workerId);
      if (!worker) continue;
      const gross = worker.wage / 7;
      const tax = gross * state.policy.taxRate;
      worker.cash += gross - tax;
      worker.employedDays += 1;
      firm.cash -= gross;
      firm.payroll += gross;
      state.stats.governmentBalance += tax;
    }
    firm.lastProduction = round2(firm.workers.length * firm.productivity);
    firm.inventory = clamp(firm.inventory + firm.lastProduction, 0, 80);
  }
}

export function resolveGoodsMarket(state) {
  for (const good of Object.values(state.goods)) good.demand = 0;
  for (const firm of state.firms) {
    firm.revenue = 0;
    firm.lastDemand = 0;
  }
  for (const household of state.households.filter(h => !h.isPlayer)) {
    const priority = Object.entries(GOODS).map(([id, good]) => [id, household.needs[good.need]]).sort((a, b) => a[1] - b[1])[0][0];
    buyFromMarket(state, household.id, priority, 1, false);
    if (household.cash > 80 && household.needs.joy < 58) buyFromMarket(state, household.id, "leisure", 1, false);
  }
}

export function updatePrices(state) {
  for (const [goodId, good] of Object.entries(state.goods)) {
    const sellers = state.firms.filter(firm => firm.good === goodId);
    const inventory = sellers.reduce((sum, firm) => sum + firm.inventory, 0);
    const targetInventory = sellers.length * 18;
    const demand = sellers.reduce((sum, firm) => sum + firm.lastDemand, 0);
    const production = sellers.reduce((sum, firm) => sum + firm.lastProduction, 0);
    const stockPressure = inventory < targetInventory * 0.45 ? 0.08 : inventory > targetInventory * 1.8 ? -0.05 : 0;
    const demandPressure = demand > production ? 0.05 : -0.01;
    good.price = clamp(round2(good.price * (1 + stockPressure + demandPressure)), good.basePrice * 0.55, good.basePrice * 2.4);
  }
  for (const firm of state.firms) {
    firm.wage = clamp(round2(firm.wage * (firm.cash > 600 ? 1.01 : 0.985)), 10, 42);
  }
}

export function applyPolicy(state) {
  const dailySpend = state.policy.publicSpending / 30;
  state.stats.governmentBalance -= dailySpend;
  const serviceBoost = state.policy.publicSpending / 120;
  for (const household of state.households) {
    household.needs.comfort = clamp(household.needs.comfort + serviceBoost, 0, 100);
    household.skill = clamp(household.skill + state.policy.publicSpending / 24000, 0.5, 2.2);
  }
  for (const firm of state.firms) firm.productivity = clamp(firm.productivity + state.policy.publicSpending / 60000, 0.8, 4);
}

export function dispatch(state, command) {
  switch (command.type) {
    case "advanceDay":
      return Array.from({ length: command.days ?? 1 }).reduce(next => tickDay(next), state);
    case "takeJob":
      return actionTakeJob(state, command.firmId);
    case "buyGood":
      return actionBuyGood(state, command.goodId, command.quantity ?? 1);
    case "rentHome":
      return actionRentHome(state, command.tier);
    case "borrow":
      return actionBorrow(state, command.amount ?? 50);
    case "save":
      return actionSave(state, command.amount ?? 25);
    case "changePolicy":
      return actionChangePolicy(state, command.patch);
    case "selectView":
      return { ...cloneState(state), selectedView: command.view };
    default:
      return state;
  }
}

function actionTakeJob(input, firmId) {
  const state = cloneState(input);
  const player = getPlayer(state);
  const firm = state.firms.find(item => item.id === firmId);
  if (!player || !firm) return state;
  if (player.jobFirmId) {
    const oldFirm = state.firms.find(item => item.id === player.jobFirmId);
    if (oldFirm) oldFirm.workers = oldFirm.workers.filter(id => id !== player.id);
  }
  hireWorker(state, player.id, firm.id);
  state.news.unshift(`You joined ${firm.name}. Wage: $${firm.wage}/week.`);
  return state;
}

function actionBuyGood(input, goodId, quantity) {
  const state = cloneState(input);
  const bought = buyFromMarket(state, state.playerId, goodId, quantity, true);
  if (!bought) state.news.unshift(`Could not buy ${state.goods[goodId]?.name ?? "good"}: cash or stock too low.`);
  return state;
}

function actionRentHome(input, tier) {
  const state = cloneState(input);
  const player = getPlayer(state);
  const rents = { studio: 36, shared: 24, loft: 58 };
  if (!player || !rents[tier]) return state;
  player.rentTier = tier;
  state.housing.rent = rents[tier];
  player.needs.comfort = clamp(player.needs.comfort + (tier === "loft" ? 14 : tier === "shared" ? -5 : 4), 0, 100);
  state.news.unshift(`Housing choice changed: ${tier}, rent $${rents[tier]}/month.`);
  return state;
}

function actionBorrow(input, amount) {
  const state = cloneState(input);
  const player = getPlayer(state);
  if (!player) return state;
  const capped = clamp(amount, 10, 250);
  player.cash += capped;
  player.debt += capped;
  state.bank.loans += capped;
  state.news.unshift(`Borrowed $${capped}. Debt now $${round2(player.debt)}.`);
  return state;
}

function actionSave(input, amount) {
  const state = cloneState(input);
  const player = getPlayer(state);
  if (!player) return state;
  const capped = Math.min(amount, Math.max(0, player.cash - 20));
  player.cash -= capped;
  player.savings += capped;
  state.bank.deposits += capped;
  state.news.unshift(`Saved $${round2(capped)}. Liquidity falls, future cushion rises.`);
  return state;
}

function actionChangePolicy(input, patch) {
  const state = cloneState(input);
  state.policy = {
    taxRate: clamp(patch?.taxRate ?? state.policy.taxRate, 0, 0.45),
    publicSpending: clamp(patch?.publicSpending ?? state.policy.publicSpending, 0, 140)
  };
  state.news.unshift(`Policy changed: tax ${Math.round(state.policy.taxRate * 100)}%, spending $${state.policy.publicSpending}/month.`);
  return state;
}

function buyFromMarket(state, householdId, goodId, quantity, announce) {
  const household = state.households.find(item => item.id === householdId);
  const good = state.goods[goodId];
  const firm = state.firms.filter(item => item.good === goodId && item.inventory >= quantity).sort((a, b) => b.inventory - a.inventory)[0];
  if (!household || !good || !firm) return false;
  const total = round2(good.price * quantity);
  if (household.cash < total) return false;
  household.cash -= total;
  firm.cash += total;
  firm.revenue += total;
  firm.inventory -= quantity;
  firm.lastDemand += quantity;
  good.demand += quantity;
  const need = GOODS[goodId].need;
  household.needs[need] = clamp(household.needs[need] + 18 * quantity, 0, 100);
  if (announce) state.news.unshift(`Bought ${quantity} ${good.name}. ${need} improved; cash fell by $${total}.`);
  return true;
}

function hireWorker(state, householdId, firmId) {
  const household = state.households.find(item => item.id === householdId);
  const firm = state.firms.find(item => item.id === firmId);
  if (!household || !firm) return;
  if (!firm.workers.includes(householdId)) firm.workers.push(householdId);
  household.jobFirmId = firmId;
  household.wage = round2(firm.wage * household.skill);
}

function decayNeeds(state) {
  for (const household of state.households) {
    household.needs.hunger = clamp(household.needs.hunger - 8, 0, 100);
    household.needs.comfort = clamp(household.needs.comfort - 3.5, 0, 100);
    household.needs.joy = clamp(household.needs.joy - 4.8, 0, 100);
    if (Math.min(...Object.values(household.needs)) < 20) household.skill = clamp(household.skill - 0.01, 0.5, 2.2);
  }
}

function payRentAndInterest(state) {
  for (const household of state.households) {
    const rent = (household.isPlayer ? state.housing.rent : 28) / 30;
    household.cash -= rent;
    const dailyInterest = household.debt * (state.bank.interestRate / 365);
    household.debt += dailyInterest;
    household.savings += household.savings * ((state.bank.interestRate * 0.45) / 365);
    if (household.cash < 0) {
      household.debt += Math.abs(household.cash);
      household.cash = 0;
    }
  }
}

function updateStats(state) {
  const workers = state.households.filter(h => h.jobFirmId).length;
  const laborForce = state.households.length;
  state.stats.unemployment = round2(1 - workers / laborForce);
  state.stats.averageWage = round2(avg(state.households.filter(h => h.wage > 0).map(h => h.wage)));
  state.stats.priceIndex = round2(avg(Object.values(state.goods).map(good => (good.price / good.basePrice) * 100)));
  state.stats.gdp = round2(state.firms.reduce((sum, firm) => sum + firm.revenue, 0));
  state.stats.povertyRate = round2(state.households.filter(h => h.cash < 25).length / state.households.length);
}

function updateLessons(state) {
  const player = getPlayer(state);
  const minNeed = Math.min(...Object.values(player.needs));
  if (player.cash > 0 && minNeed > 45) state.lessons.scarcity = true;
  if (Object.values(player.needs).some(value => value < 35) && state.history.some(day => day.playerCashDrop > 10)) state.lessons.opportunity = true;
  if (state.history.some(day => day.priceIndex < state.stats.priceIndex - 3)) state.lessons.supplyDemand = true;
  if (state.day > 5 && (state.policy.taxRate !== 0.12 || state.policy.publicSpending !== 62)) state.lessons.incentives = true;
  if (state.day >= 31 && Math.abs(state.stats.priceIndex - 100) > 2) state.lessons.inflation = true;
}

function pushHistory(state) {
  const previous = state.history.at(-1);
  const player = getPlayer(state);
  state.history.push({
    day: state.day,
    priceIndex: state.stats.priceIndex,
    unemployment: state.stats.unemployment,
    gdp: state.stats.gdp,
    cash: round2(player.cash),
    playerCashDrop: previous ? Math.max(0, previous.cash - player.cash) : 0
  });
  state.history = state.history.slice(-90);
  state.news = state.news.slice(0, 7);
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function avg(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export { GOODS, LESSON_TARGETS, clamp };
