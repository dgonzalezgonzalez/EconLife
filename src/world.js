export const WORLD_WIDTH = 1000;
export const WORLD_HEIGHT = 620;

const homeObjects = [
  object("fridge", "Fridge", 175, 135, 82, 68, "cook", "Cook meal", 45, { good: "food", hunger: 36 }),
  object("bed", "Bed", 735, 130, 150, 92, "sleep", "Sleep", 480, { energy: 82 }),
  object("sofa", "Sofa", 420, 345, 155, 82, "relax", "Watch TV", 90, { joy: 34 }),
  object("desk", "Desk", 735, 365, 125, 70, "study", "Study economics", 120, { skill: 0.08, comfort: -10, joy: -8 }),
  object("door", "Front door", 455, 72, 90, 42, "travel", "Go to city", 20, { destination: "city" })
];

const cityObjects = [
  building("market", "Harvest Market", 110, 110, 190, 145, "#f6bd60", "Groceries • $PRICE", "market"),
  building("cafe", "Daily Grind", 390, 85, 185, 135, "#84a59d", "Jobs • coffee", "cafe"),
  building("power", "Volt Works", 690, 105, 190, 145, "#277da1", "Jobs • energy", "power"),
  building("cinema", "Neon Cinema", 125, 370, 205, 150, "#f28482", "Leisure • $LEISURE", "cinema"),
  building("bank", "Civic Bank", 410, 385, 180, 135, "#9b5de5", "Save • borrow", "bank"),
  building("hall", "City Hall", 700, 360, 190, 150, "#577590", "Policy • indicators", "hall"),
  object("park", "River Park", 445, 250, 120, 75, "park", "Relax in park", 60, { joy: 25 })
];

export const SCENES = {
  home: scene("Rivera Apartment", "Maple Court • Studio 4B", "home", homeObjects),
  city: scene("Bellweather", "A small city with very real prices", "city", cityObjects),
  market: venue("Harvest Market", "Food prices follow shelves and demand", "#f6bd60", [
    object("aisle", "Fresh aisle", 360, 210, 200, 95, "shop-food", "Buy groceries", 25, { good: "food", hunger: 24 }),
    object("job-board", "Hiring board", 690, 150, 120, 80, "job", "Apply for stock clerk", 40, { firm: "f1" }),
    exitObject()
  ]),
  cafe: venue("Daily Grind", "Wages depend on skill and firm cash", "#84a59d", [
    object("counter", "Coffee counter", 350, 195, 210, 90, "coffee", "Buy coffee", 30, { good: "food", comfort: 18 }),
    object("register", "Manager", 690, 150, 110, 80, "job", "Apply for barista", 40, { firm: "f4" }),
    object("shift", "Staff door", 690, 355, 110, 90, "work", "Work shift", 480, { work: true }),
    exitObject()
  ]),
  power: venue("Volt Works", "Productivity turns labor into supply", "#277da1", [
    object("manager", "Supervisor", 240, 155, 120, 80, "job", "Apply for technician", 40, { firm: "f2" }),
    object("turbine", "Workshop", 560, 210, 200, 120, "work", "Work shift", 480, { work: true }),
    exitObject()
  ]),
  cinema: venue("Neon Cinema", "Fun has a price and an opportunity cost", "#f28482", [
    object("screen", "Screen one", 360, 145, 230, 130, "movie", "Watch a movie", 110, { good: "leisure", joy: 48 }),
    object("manager", "Box office", 690, 350, 120, 80, "job", "Apply for usher", 40, { firm: "f3" }),
    exitObject()
  ]),
  bank: venue("Civic Bank", "Credit moves spending through time", "#9b5de5", [
    object("loan", "Loan desk", 260, 175, 150, 85, "borrow", "Borrow $50", 30, { borrow: 50 }),
    object("deposit", "Deposit desk", 590, 175, 150, 85, "save", "Save $25", 30, { save: 25 }),
    exitObject()
  ]),
  hall: venue("City Hall", "Taxes fund services and alter incentives", "#577590", [
    object("policy", "Council desk", 380, 160, 220, 100, "policy", "Open policy controls", 10, { policy: true }),
    exitObject()
  ])
};

function scene(title, subtitle, kind, objects) {
  return { title, subtitle, kind, objects };
}

function venue(title, subtitle, accent, objects) {
  return { title, subtitle, kind: "venue", accent, objects };
}

function object(id, label, x, y, w, h, action, verb, minutes, effect) {
  return { id, label, x, y, w, h, action, verb, minutes, effect };
}

function building(id, label, x, y, w, h, color, meta, destination) {
  return { id, label, x, y, w, h, color, meta, destination, action: "travel", verb: `Enter ${label}`, minutes: 20, effect: { destination } };
}

function exitObject() {
  return object("exit", "Street", 435, 485, 130, 65, "travel", "Return to city", 20, { destination: "city" });
}

export function createGameState(economy) {
  const base = economy.households.find(item => item.id === economy.playerId).needs;
  return {
    schemaVersion: 3,
    activeId: "alex",
    clock: 8 * 60,
    paused: false,
    speed: 1,
    location: "home",
    hoverId: null,
    selectedObjectId: null,
    characters: [
      character("alex", "Alex", "#ffd166", 410, 260, base),
      character("sam", "Sam", "#ef476f", 510, 285, { hunger: base.hunger - 8, comfort: base.comfort + 6, joy: base.joy + 3 })
    ],
    npcPhase: 0
  };
}

function character(id, name, color, x, y, needs) {
  return {
    id, name, color, x, y, targetX: x, targetY: y,
    location: "home", queue: [],
    needs: { energy: id === "alex" ? 76 : 70, ...needs },
    skill: id === "alex" ? 0.96 : 1.08,
    jobFirmId: null, wage: 0, employedDays: 0,
    busy: null
  };
}

export function activeCharacter(game) {
  return game.characters.find(character => character.id === game.activeId);
}

export function sceneObject(game, id) {
  return SCENES[game.location]?.objects.find(item => item.id === id);
}

export function hitObject(game, x, y) {
  return [...(SCENES[game.location]?.objects ?? [])].reverse().find(item =>
    x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h
  );
}

export function formatClock(minutes) {
  const hour = Math.floor((minutes % 1440) / 60);
  const minute = Math.floor(minutes % 60).toString().padStart(2, "0");
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${minute} ${suffix}`;
}
