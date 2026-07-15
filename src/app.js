import { createInitialState, dispatch, getPlayer } from "./economy.js";
import { lessonCards } from "./lessons.js";
import { SCENES, WORLD_HEIGHT, WORLD_WIDTH, activeCharacter, createGameState, formatClock, hitObject, sceneObject } from "./world.js";

const SAVE_KEY = "econlife.save.v2";
const app = document.querySelector("#app");
let economy = loadEconomy();
let game = loadGame(economy);
let lastFrame = performance.now();
let panelMode = "lessons";
let toastTimer = 0;

buildShell();
refreshUI();
requestAnimationFrame(frame);

function buildShell() {
  app.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">EL</span><div><strong>EconLife</strong><small>Bellweather</small></div></div>
      <div class="time-block"><span id="dayLabel">Day 1</span><strong id="clockLabel">8:00 AM</strong></div>
      <div class="headline-stats">
        <span>Household <strong id="cashLabel">$0</strong></span>
        <span>Price index <strong id="priceLabel">100</strong></span>
        <span>Unemployment <strong id="unemploymentLabel">0%</strong></span>
      </div>
      <div class="sim-controls">
        <button class="icon-button" data-command="pause" aria-label="Pause or resume" title="Pause or resume">Ⅱ</button>
        <button class="speed-button active" data-speed="1">1x</button>
        <button class="speed-button" data-speed="2">2x</button>
        <button class="speed-button" data-speed="3">3x</button>
        <button class="icon-button" data-command="save" aria-label="Save game" title="Save game">▣</button>
        <button class="icon-button" data-command="reset" aria-label="Reset game" title="Reset game">↻</button>
      </div>
    </header>
    <main class="game-layout">
      <aside class="household-panel">
        <p class="panel-kicker">Household</p>
        <div id="portraits" class="portraits"></div>
        <div id="needs" class="needs"></div>
        <div class="job-card" id="jobCard"></div>
        <button class="map-button" data-command="map">⌂ <span>City map</span></button>
      </aside>
      <section class="world-shell">
        <div class="scene-heading"><div><p id="sceneSubtitle"></p><h1 id="sceneTitle"></h1></div><div class="control-hint">Click objects or move with WASD</div></div>
        <canvas id="world" width="1000" height="620" tabindex="0" aria-label="Playable EconLife world"></canvas>
        <div id="interaction" class="interaction hidden"></div>
        <div id="queue" class="action-queue"></div>
        <div id="toast" class="toast" role="status"></div>
      </section>
      <aside class="intel-panel">
        <div class="intel-tabs">
          <button class="active" data-panel="lessons">Goals</button>
          <button data-panel="economy">Economy</button>
          <button data-panel="news">News</button>
        </div>
        <div id="intelContent" class="intel-content"></div>
      </aside>
    </main>
    <section id="policyDrawer" class="policy-drawer hidden" aria-label="City policy controls"></section>
  `;

  bindStaticControls();
  bindCanvas();
}

function bindStaticControls() {
  app.querySelectorAll("[data-command]").forEach(button => button.addEventListener("click", () => {
    const command = button.dataset.command;
    if (command === "pause") game.paused = !game.paused;
    if (command === "save") saveGame();
    if (command === "reset") resetGame();
    if (command === "map") travelTo(game.location === "city" ? "home" : "city");
    refreshUI();
  }));
  app.querySelectorAll("[data-speed]").forEach(button => button.addEventListener("click", () => {
    game.speed = Number(button.dataset.speed);
    game.paused = false;
    refreshUI();
  }));
  app.querySelectorAll("[data-panel]").forEach(button => button.addEventListener("click", () => {
    panelMode = button.dataset.panel;
    refreshIntel();
  }));
}

function bindCanvas() {
  const canvas = document.querySelector("#world");
  canvas.addEventListener("pointermove", event => {
    const point = canvasPoint(canvas, event);
    game.hoverId = hitObject(game, point.x, point.y)?.id ?? null;
  });
  canvas.addEventListener("pointerleave", () => { game.hoverId = null; });
  canvas.addEventListener("click", event => {
    const point = canvasPoint(canvas, event);
    const target = hitObject(game, point.x, point.y);
    if (target) selectObject(target);
    else moveActive(point.x, point.y);
  });
  canvas.addEventListener("keydown", event => {
    const delta = 36;
    const person = activeCharacter(game);
    const keys = { w: [0, -delta], ArrowUp: [0, -delta], s: [0, delta], ArrowDown: [0, delta], a: [-delta, 0], ArrowLeft: [-delta, 0], d: [delta, 0], ArrowRight: [delta, 0] };
    const move = keys[event.key];
    if (!move) return;
    event.preventDefault();
    person.targetX = clamp(person.x + move[0], 45, WORLD_WIDTH - 45);
    person.targetY = clamp(person.y + move[1], 75, WORLD_HEIGHT - 45);
  });
}

function selectObject(target) {
  game.selectedObjectId = target.id;
  const interaction = document.querySelector("#interaction");
  interaction.classList.remove("hidden");
  interaction.innerHTML = `
    <span class="object-icon">${iconFor(target.action)}</span>
    <div><small>${target.label}</small><strong>${target.verb}</strong><span>${durationLabel(target.minutes)}</span></div>
    <button data-queue-action>Do it</button>
  `;
  interaction.querySelector("button").addEventListener("click", () => queueAction(target));
}

function queueAction(target) {
  const person = activeCharacter(game);
  person.queue.push({ objectId: target.id, characterId: person.id, label: target.verb, duration: target.minutes, phase: "walking", progress: 0 });
  person.targetX = clamp(target.x + target.w / 2, 50, WORLD_WIDTH - 50);
  person.targetY = clamp(target.y + target.h + 34, 95, WORLD_HEIGHT - 40);
  game.selectedObjectId = null;
  document.querySelector("#interaction").classList.add("hidden");
  refreshQueue();
}

function moveActive(x, y) {
  const person = activeCharacter(game);
  person.targetX = clamp(x, 45, WORLD_WIDTH - 45);
  person.targetY = clamp(y, 80, WORLD_HEIGHT - 40);
  game.selectedObjectId = null;
  document.querySelector("#interaction").classList.add("hidden");
}

function frame(now) {
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  if (!game.paused) updateMovement(dt * game.speed);
  drawWorld(now);
  requestAnimationFrame(frame);
}

function updateMovement(dt) {
  game.npcPhase += dt * 0.00008;
  for (const person of game.characters) {
    const dx = person.targetX - person.x;
    const dy = person.targetY - person.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 2) {
      const step = Math.min(distance, dt * 0.22);
      person.x += dx / distance * step;
      person.y += dy / distance * step;
    }
    const queued = person.queue[0];
    if (!queued) continue;
    if (queued.phase === "walking" && distance <= 8) {
      queued.phase = "doing";
      person.busy = queued.label;
    }
    if (queued.phase === "doing") {
      queued.progress += dt / Math.max(900, Math.min(4200, queued.duration * 18));
      if (queued.progress >= 1) completeQueuedAction(person, queued);
    }
  }
}

function completeQueuedAction(person, queued) {
  const target = SCENES[person.location]?.objects.find(item => item.id === queued.objectId);
  if (target) applyEffect(target, person);
  person.busy = null;
  person.queue.shift();
  refreshUI();
}

function applyEffect(target, character) {
  const effect = target.effect ?? {};
  if (effect.destination) {
    travelCharacter(character, effect.destination);
    return;
  }
  if (effect.firm) {
    const firm = economy.firms.find(item => item.id === effect.firm);
    if (!firm || firm.vacancies <= 0) {
      announce("No vacancy is available right now.");
      return;
    }
    const oldFirm = economy.firms.find(item => item.id === character.jobFirmId);
    const workerId = `player:${character.id}`;
    if (oldFirm) oldFirm.workers = oldFirm.workers.filter(id => id !== workerId);
    if (!firm.workers.includes(workerId)) firm.workers.push(workerId);
    firm.vacancies = Math.max(0, firm.vacancies - 1);
    character.jobFirmId = firm.id;
    character.wage = Math.round(firm.wage * character.skill * 100) / 100;
    announce(`${character.name} joined ${firm.name}.`);
  }
  if (effect.good) {
    const before = getPlayer(economy).cash;
    economy = dispatch(economy, { type: "buyGood", goodId: effect.good });
    if (getPlayer(economy).cash === before) {
      announce("Purchase failed: cash or stock is too low.");
      return;
    }
  }
  if (effect.work) {
    const firm = economy.firms.find(item => item.id === character.jobFirmId);
    const venueByFirm = { f1: "market", f2: "power", f3: "cinema", f4: "cafe" };
    if (!firm || venueByFirm[firm.id] !== character.location) {
      announce(`${character.name} must work at their employer.`);
      return;
    }
    const gross = character.wage / 5;
    const tax = gross * economy.policy.taxRate;
    getPlayer(economy).cash += gross - tax;
    firm.cash -= gross;
    economy.stats.governmentBalance += tax;
    character.employedDays += 1;
    firm.inventory = Math.min(80, firm.inventory + firm.productivity);
    announce(`${character.name} finished a shift. Gross $${gross.toFixed(2)}, tax $${tax.toFixed(2)}.`);
  }
  if (effect.borrow) economy = dispatch(economy, { type: "borrow", amount: effect.borrow });
  if (effect.save) economy = dispatch(economy, { type: "save", amount: effect.save });
  if (effect.policy) { openPolicy(); return; }
  if (effect.hunger) character.needs.hunger = clamp(character.needs.hunger + effect.hunger, 0, 100);
  if (effect.comfort) character.needs.comfort = clamp(character.needs.comfort + effect.comfort, 0, 100);
  if (effect.energy) character.needs.energy = clamp(character.needs.energy + effect.energy, 0, 100);
  if (effect.joy) character.needs.joy = clamp(character.needs.joy + effect.joy, 0, 100);
  if (effect.skill) character.skill = clamp(character.skill + effect.skill, 0.5, 2.2);
  syncHouseholdNeeds();
  advanceClock(target.minutes);
  if (!effect.work && !effect.firm) announce(`${character.name} finished ${target.verb.toLowerCase()}.`);
}

function advanceClock(minutes) {
  const previous = game.clock;
  game.clock = (game.clock + minutes) % 1440;
  const factor = minutes / 1440;
  for (const character of game.characters) {
    character.needs.hunger = clamp(character.needs.hunger - 28 * factor, 0, 100);
    character.needs.energy = clamp(character.needs.energy - 18 * factor, 0, 100);
    character.needs.joy = clamp(character.needs.joy - 20 * factor, 0, 100);
  }
  if (previous + minutes >= 1440) economy = dispatch(economy, { type: "advanceDay", days: 1 });
  syncHouseholdNeeds();
}

function travelTo(location) {
  travelCharacter(activeCharacter(game), location);
}

function travelCharacter(person, location) {
  if (!SCENES[location]) return;
  person.location = location;
  person.queue = [];
  person.x = 455;
  person.y = location === "city" ? 300 : 445;
  person.targetX = person.x;
  person.targetY = person.y;
  person.busy = null;
  if (person.id === game.activeId) {
    game.location = location;
    game.selectedObjectId = null;
    game.hoverId = null;
    document.querySelector("#interaction").classList.add("hidden");
    refreshUI();
  }
}

function switchCharacter(id) {
  game.activeId = id;
  game.location = activeCharacter(game).location;
  game.selectedObjectId = null;
  game.hoverId = null;
  document.querySelector("#interaction").classList.add("hidden");
  refreshUI();
}

function syncHouseholdNeeds() {
  const player = getPlayer(economy);
  for (const need of ["hunger", "comfort", "joy"]) {
    player.needs[need] = game.characters.reduce((sum, person) => sum + person.needs[need], 0) / game.characters.length;
  }
}

function openPolicy() {
  const drawer = document.querySelector("#policyDrawer");
  drawer.classList.remove("hidden");
  drawer.innerHTML = `
    <div><p class="panel-kicker">City council</p><h2>Policy levers</h2><p>Watch wages, services, and firm behavior change over time.</p></div>
    <label>Income tax <strong id="taxValue">${Math.round(economy.policy.taxRate * 100)}%</strong><input id="taxRange" type="range" min="0" max="45" value="${Math.round(economy.policy.taxRate * 100)}"></label>
    <label>Public services <strong id="spendValue">$${economy.policy.publicSpending}/mo</strong><input id="spendRange" type="range" min="0" max="140" value="${economy.policy.publicSpending}"></label>
    <button id="closePolicy">Close</button>
  `;
  const update = () => {
    economy = dispatch(economy, { type: "changePolicy", patch: {
      taxRate: Number(drawer.querySelector("#taxRange").value) / 100,
      publicSpending: Number(drawer.querySelector("#spendRange").value)
    }});
    drawer.querySelector("#taxValue").textContent = `${Math.round(economy.policy.taxRate * 100)}%`;
    drawer.querySelector("#spendValue").textContent = `$${economy.policy.publicSpending}/mo`;
    refreshUI();
  };
  drawer.querySelector("#taxRange").addEventListener("input", update);
  drawer.querySelector("#spendRange").addEventListener("input", update);
  drawer.querySelector("#closePolicy").addEventListener("click", () => drawer.classList.add("hidden"));
}

function refreshUI() {
  const player = getPlayer(economy);
  const scene = SCENES[game.location];
  document.querySelector("#dayLabel").textContent = `Day ${economy.day}`;
  document.querySelector("#clockLabel").textContent = formatClock(game.clock);
  document.querySelector("#cashLabel").textContent = money(player.cash);
  document.querySelector("#priceLabel").textContent = economy.stats.priceIndex.toFixed(0);
  document.querySelector("#unemploymentLabel").textContent = `${Math.round(economy.stats.unemployment * 100)}%`;
  document.querySelector("#sceneTitle").textContent = scene.title;
  document.querySelector("#sceneSubtitle").textContent = scene.subtitle;
  document.querySelectorAll("[data-speed]").forEach(button => button.classList.toggle("active", Number(button.dataset.speed) === game.speed && !game.paused));
  document.querySelector("[data-command='pause']").textContent = game.paused ? "▶" : "Ⅱ";
  document.querySelector("#portraits").innerHTML = game.characters.map(character => `
    <button class="portrait ${character.id === game.activeId ? "active" : ""}" data-character="${character.id}">
      <span class="mini-avatar" style="--person:${character.color}">${character.name[0]}</span>
      <span><strong>${character.name}</strong><small>${character.location} · ${character.queue[0]?.label ?? "free"}</small></span>
    </button>
  `).join("");
  document.querySelectorAll("[data-character]").forEach(button => button.addEventListener("click", () => switchCharacter(button.dataset.character)));
  const character = activeCharacter(game);
  document.querySelector("#needs").innerHTML = needBar("Hunger", character.needs.hunger, "#f6bd60") + needBar("Energy", character.needs.energy, "#43aa8b") + needBar("Fun", character.needs.joy, "#f94144");
  const firm = economy.firms.find(item => item.id === character.jobFirmId);
  document.querySelector("#jobCard").innerHTML = `<small>Occupation</small><strong>${firm?.name ?? "Unemployed"}</strong><span>${firm ? `${money(character.wage)}/week` : "Visit a workplace to apply"}</span>`;
  document.querySelector(".map-button span").textContent = game.location === "city" ? "Go home" : "City map";
  refreshQueue();
  refreshIntel();
}

function refreshQueue() {
  const queue = document.querySelector("#queue");
  const person = activeCharacter(game);
  if (!person.queue.length) {
    const background = game.characters.find(item => item.id !== person.id && item.queue.length);
    queue.innerHTML = background ? `<span class="queue-empty">${background.name}: ${background.queue[0].label}</span>` : `<span class="queue-empty">No actions queued</span>`;
    return;
  }
  queue.innerHTML = person.queue.map((item, index) => `<div class="queue-item ${index === 0 ? "current" : ""}"><span>${index + 1}</span><strong>${item.label}</strong><i style="--progress:${Math.round(item.progress * 100)}%"></i></div>`).join("");
}
function refreshIntel() {
  document.querySelectorAll("[data-panel]").forEach(button => button.classList.toggle("active", button.dataset.panel === panelMode));
  const content = document.querySelector("#intelContent");
  if (panelMode === "economy") {
    content.innerHTML = `
      <div class="market-ticker">${Object.values(economy.goods).map(good => `<div><span>${good.name}</span><strong>${money(good.price)}</strong><small>Demand ${good.demand.toFixed(0)}</small></div>`).join("")}</div>
      ${metric("GDP today", economy.stats.gdp, 160)}
      ${metric("Average wage", economy.stats.averageWage, 35)}
      ${metric("Poverty", economy.stats.povertyRate * 100, 100)}
      <div class="policy-summary"><span>Tax ${Math.round(economy.policy.taxRate * 100)}%</span><span>Services $${economy.policy.publicSpending}</span></div>
    `;
  } else if (panelMode === "news") {
    content.innerHTML = `<div class="news-list">${economy.news.map((item, index) => `<article><time>${index ? "Earlier" : "Now"}</time><p>${item}</p></article>`).join("")}</div>`;
  } else {
    const cards = lessonCards(economy);
    const complete = cards.filter(card => card.done).length;
    content.innerHTML = `
      <div class="goal-progress"><strong>${complete}/${cards.length}</strong><span>principles discovered</span><i style="--progress:${complete / cards.length * 100}%"></i></div>
      <div class="lesson-list">${cards.map(card => `<article class="${card.done ? "done" : ""}"><span>${card.done ? "✓" : card.number}</span><div><strong>${card.title}</strong><p>${card.target}</p><small>${card.hint}</small></div></article>`).join("")}</div>
    `;
  }
}

function drawWorld(now) {
  const canvas = document.querySelector("#world");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  const scene = SCENES[game.location];
  drawBackdrop(ctx, scene);
  for (const item of scene.objects) drawObject(ctx, item, item.id === game.hoverId, now);
  if (scene.kind === "city") drawNpcs(ctx);
  game.characters.filter(person => person.location === game.location).sort((a, b) => a.y - b.y).forEach(person => drawCharacter(ctx, person, person.id === game.activeId, now));
}

function drawBackdrop(ctx, scene) {
  const colors = scene.kind === "city" ? ["#a7c957", "#6a994e"] : scene.kind === "home" ? ["#f1e4c3", "#d9c5a2"] : [scene.accent, "#e8e0d5"];
  const gradient = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  gradient.addColorStop(0, colors[0]);
  gradient.addColorStop(1, colors[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  if (scene.kind === "city") {
    ctx.fillStyle = "#d6d3c9";
    ctx.fillRect(0, 270, WORLD_WIDTH, 90);
    ctx.fillRect(335, 0, 100, WORLD_HEIGHT);
    ctx.strokeStyle = "rgba(255,255,255,.75)";
    ctx.setLineDash([24, 18]);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 315); ctx.lineTo(WORLD_WIDTH, 315); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(385, 0); ctx.lineTo(385, WORLD_HEIGHT); ctx.stroke();
    ctx.setLineDash([]);
    return;
  }
  ctx.fillStyle = "rgba(255,255,255,.3)";
  for (let x = 0; x < WORLD_WIDTH; x += 52) for (let y = 0; y < WORLD_HEIGHT; y += 52) ctx.fillRect(x, y, 50, 50);
  ctx.fillStyle = "#473c33";
  ctx.fillRect(0, 0, WORLD_WIDTH, 28);
  ctx.fillRect(0, 0, 28, WORLD_HEIGHT);
}

function drawObject(ctx, item, hover, now) {
  if (item.destination && game.location === "city") {
    ctx.fillStyle = "rgba(40,35,32,.22)";
    roundRect(ctx, item.x + 12, item.y + 14, item.w, item.h, 12); ctx.fill();
    ctx.fillStyle = item.color;
    roundRect(ctx, item.x, item.y, item.w, item.h, 10); ctx.fill();
    ctx.fillStyle = shade(item.color, -22);
    ctx.fillRect(item.x, item.y + item.h - 28, item.w, 28);
    ctx.fillStyle = "#fff";
    ctx.font = "700 20px Trebuchet MS";
    ctx.fillText(item.label, item.x + 16, item.y + 36);
    ctx.font = "13px Trebuchet MS";
    const meta = item.meta.replace("$PRICE", money(economy.goods.food.price)).replace("$LEISURE", money(economy.goods.leisure.price));
    ctx.fillText(meta, item.x + 16, item.y + 61);
  } else {
    ctx.fillStyle = "rgba(35,30,28,.22)";
    roundRect(ctx, item.x + 8, item.y + 9, item.w, item.h, 12); ctx.fill();
    ctx.fillStyle = objectColor(item.action);
    roundRect(ctx, item.x, item.y, item.w, item.h, 12); ctx.fill();
    ctx.fillStyle = "#2f2925";
    ctx.font = "700 15px Trebuchet MS";
    ctx.fillText(item.label, item.x + 12, item.y + 25);
    ctx.font = "12px Trebuchet MS";
    ctx.fillText(iconFor(item.action), item.x + 12, item.y + 46);
  }
  if (hover) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 5 + Math.sin(now / 180);
    roundRect(ctx, item.x - 4, item.y - 4, item.w + 8, item.h + 8, 14); ctx.stroke();
    ctx.fillStyle = "#202523";
    roundRect(ctx, item.x, item.y - 36, Math.min(210, item.verb.length * 8 + 24), 28, 6); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "700 13px Trebuchet MS";
    ctx.fillText(item.verb, item.x + 10, item.y - 17);
  }
}

function drawCharacter(ctx, person, active, now) {
  const bob = Math.sin(now / 160 + person.x) * (Math.hypot(person.targetX - person.x, person.targetY - person.y) > 3 ? 3 : 1);
  ctx.fillStyle = "rgba(25,30,28,.25)";
  ctx.beginPath(); ctx.ellipse(person.x, person.y + 22, 24, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = person.color;
  roundRect(ctx, person.x - 15, person.y - 12 + bob, 30, 42, 12); ctx.fill();
  ctx.fillStyle = "#7a4b32";
  ctx.beginPath(); ctx.arc(person.x, person.y - 23 + bob, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f2c6a0";
  ctx.beginPath(); ctx.arc(person.x, person.y - 20 + bob, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#272320";
  ctx.fillRect(person.x - 5, person.y - 22 + bob, 3, 3);
  ctx.fillRect(person.x + 4, person.y - 22 + bob, 3, 3);
  if (active) {
    ctx.fillStyle = "#6fd08c";
    ctx.beginPath(); ctx.moveTo(person.x, person.y - 68 + bob); ctx.lineTo(person.x - 10, person.y - 50 + bob); ctx.lineTo(person.x, person.y - 38 + bob); ctx.lineTo(person.x + 10, person.y - 50 + bob); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
  }
  if (person.busy) {
    ctx.fillStyle = "#fff";
    roundRect(ctx, person.x - 46, person.y - 92, 92, 24, 12); ctx.fill();
    ctx.fillStyle = "#272320"; ctx.font = "11px Trebuchet MS"; ctx.textAlign = "center"; ctx.fillText(person.busy, person.x, person.y - 76); ctx.textAlign = "left";
  }
}

function drawNpcs(ctx) {
  const colors = ["#90be6d", "#f9844a", "#577590", "#f9c74f", "#43aa8b"];
  colors.forEach((color, index) => {
    const t = (game.npcPhase + index * 0.19) % 1;
    const horizontal = index % 2 === 0;
    const x = horizontal ? 40 + t * 920 : 383;
    const y = horizontal ? 302 + (index % 3) * 18 : 40 + t * 540;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f2c6a0";
    ctx.beginPath(); ctx.arc(x, y - 10, 6, 0, Math.PI * 2); ctx.fill();
  });
}

function loadEconomy() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    return saved?.economy ?? createInitialState();
  } catch {
    return createInitialState();
  }
}

function loadGame(state) {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    const loaded = saved?.game ?? createGameState(state);
    loaded.schemaVersion = 3;
    loaded.characters.forEach((person, index) => {
      person.location ??= loaded.location ?? "home";
      person.queue ??= (loaded.queue ?? []).filter(item => item.characterId === person.id);
      person.needs.energy ??= person.needs.comfort ?? (index ? 70 : 76);
      person.jobFirmId ??= null;
      person.wage ??= 0;
      person.employedDays ??= 0;
    });
    delete loaded.queue;
    loaded.location = activeCharacter(loaded).location;
    return loaded;
  } catch {
    return createGameState(state);
  }
}
function saveGame() {
  localStorage.setItem(SAVE_KEY, JSON.stringify({ economy, game }));
  announce("Game saved.");
}

function resetGame() {
  localStorage.removeItem(SAVE_KEY);
  economy = createInitialState();
  game = createGameState(economy);
  travelTo("home");
  announce("New household started.");
}

function announce(message) {
  economy.news.unshift(message);
  economy.news = economy.news.slice(0, 8);
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  refreshIntel();
}

function needBar(label, value, color) {
  return `<div class="need"><div><span>${label}</span><strong>${Math.round(value)}</strong></div><i style="--value:${value}%;--need:${color}"></i></div>`;
}

function metric(label, value, max) {
  return `<div class="metric"><div><span>${label}</span><strong>${Math.round(value)}</strong></div><i style="--value:${clamp(value / max * 100, 3, 100)}%"></i></div>`;
}

function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * WORLD_WIDTH / rect.width, y: (event.clientY - rect.top) * WORLD_HEIGHT / rect.height };
}

function durationLabel(minutes) {
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60 ? `${minutes % 60}m` : ""}`.trim();
  return `${minutes}m`;
}

function iconFor(action) {
  return ({ cook: "MEAL", sleep: "REST", relax: "TV", study: "BOOK", travel: "GO", park: "PARK", "shop-food": "BASKET", job: "JOB", work: "SHIFT", coffee: "CUP", movie: "TICKET", borrow: "LOAN", save: "SAVE", policy: "POLICY" })[action] ?? "USE";
}

function objectColor(action) {
  return ({ sleep: "#9b8bd4", cook: "#f6bd60", relax: "#84a59d", study: "#5c7cfa", travel: "#e9ecef", park: "#90be6d", "shop-food": "#f6bd60", job: "#b8c0ff", work: "#43aa8b", coffee: "#c89f7a", movie: "#f28482", borrow: "#cdb4db", save: "#a2d2ff", policy: "#adb5bd" })[action] ?? "#ddd";
}

function shade(hex, amount) {
  const number = parseInt(hex.slice(1), 16);
  const r = clamp((number >> 16) + amount, 0, 255);
  const g = clamp(((number >> 8) & 0xff) + amount, 0, 255);
  const b = clamp((number & 0xff) + amount, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function roundRect(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

function money(value) {
  return `$${Number(value).toFixed(value < 20 ? 2 : 0)}`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}
