import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState } from "../src/economy.js";
import { SCENES, activeCharacter, createGameState, formatClock, hitObject } from "../src/world.js";

test("game starts with two controllable household members at home", () => {
  const game = createGameState(createInitialState());
  assert.equal(game.characters.length, 2);
  assert.equal(activeCharacter(game).name, "Alex");
  assert.equal(game.location, "home");
});

test("every scene object exposes a real interaction contract", () => {
  for (const scene of Object.values(SCENES)) {
    assert.ok(scene.objects.length > 0);
    for (const object of scene.objects) {
      assert.ok(object.id && object.verb && object.action);
      assert.ok(object.minutes > 0);
      assert.ok(object.w > 0 && object.h > 0);
    }
  }
});

test("world hit testing resolves interactive objects", () => {
  const game = createGameState(createInitialState());
  const fridge = SCENES.home.objects.find(item => item.id === "fridge");
  assert.equal(hitObject(game, fridge.x + 5, fridge.y + 5).id, "fridge");
  assert.equal(hitObject(game, 980, 600), undefined);
});

test("clock presents readable game time", () => {
  assert.equal(formatClock(480), "8:00 AM");
  assert.equal(formatClock(13 * 60 + 5), "1:05 PM");
});

test("household members own independent queues, locations, jobs, and energy", () => {
  const game = createGameState(createInitialState());
  const [alex, sam] = game.characters;
  alex.queue.push({ label: "Sleep" });
  alex.location = "home";
  alex.jobFirmId = "f2";
  sam.queue.push({ label: "Study" });
  sam.location = "city";
  sam.jobFirmId = "f4";
  assert.equal(alex.queue.length, 1);
  assert.equal(sam.queue.length, 1);
  assert.notEqual(alex.location, sam.location);
  assert.notEqual(alex.jobFirmId, sam.jobFirmId);
  assert.ok(Number.isFinite(alex.needs.energy));
  assert.ok(Number.isFinite(sam.needs.energy));
});
