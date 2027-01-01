import { expect, test } from "vitest";
import { createGame } from "@/game.ts";
import { createWorld } from "@/simulation.ts";
import { parseSave, SAVE_KEY } from "@/storage.ts";

function memoryStorage() {
  const map = new Map<string, string>();

  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

test("sprinkle reports a field note only when it is first discovered", () => {
  const game = createGame(memoryStorage());

  expect(game.sprinkle()?.id).toBe("grove");
  expect(game.sprinkle()).toBeUndefined();
});

test("one pinch allows one undo, and reset recenters a selected patch", () => {
  const game = createGame(memoryStorage());

  game.sprinkle(12);
  expect(game.getState().target).toBe(12);
  expect(game.undo()).toBe(true);
  expect(game.undo()).toBe(false);

  game.setTarget(12);
  game.reset();
  const { world, target } = game.getState();
  expect(world.cells[target]).toMatchObject({ q: 0, r: 0 });
});

test("the last sprinkle keeps its immediate readings through growth and undo", () => {
  const game = createGame(memoryStorage());

  game.selectIngredient("sugar");
  game.sprinkle(12);
  game.tick();
  game.selectIngredient("water");
  game.sprinkle(20);
  game.undo();

  expect(game.getState().world.cells[12].sugar).toBeLessThan(34);
  expect(game.getState().lastSprinkle).toMatchObject({
    ingredient: "sugar",
    tick: 0,
    before: { id: 12, sugar: 0 },
    after: { id: 12, sugar: 34 },
  });
  game.undo();
  expect(game.getState().lastSprinkle).toBeNull();
});

test("a fresh bowl clears the comparison and undo brings it back only in this session", () => {
  const storage = memoryStorage();
  const game = createGame(storage);

  game.sprinkle();
  game.reset();
  expect(game.getState().lastSprinkle).toBeNull();
  game.undo();
  expect(game.getState().lastSprinkle?.ingredient).toBe("herbs");
  expect(createGame(storage).getState().lastSprinkle).toBeNull();
});

test("undo after import restores the previous bowl before using the exported history", () => {
  const source = createGame(memoryStorage());
  const beforePinch = source.getState().world;

  source.sprinkle();
  const target = createGame(memoryStorage());
  target.changeSeed("wild-thyme");
  const previous = target.getState().world;

  target.importSave(source.exportSave());
  expect(target.getState().world).toEqual(source.getState().world);
  target.undo();
  expect(target.getState().world).toEqual(previous);
  target.undo();
  expect(target.getState().world).toEqual(beforePinch);
});

test("loading skips damaged undo snapshots without losing the bowl or granting notes", () => {
  const storage = memoryStorage();
  const game = createGame(storage);
  const initial = game.getState().world;
  game.sprinkle();
  const grove = game.getState().world;
  game.sprinkle();
  const active = game.getState().world;

  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      world: active,
      history: [
        initial,
        { ...grove, discovered: undefined },
        { ...grove, discovered: ["rain", "rain"] },
        { ...grove, discovered: [null] },
        grove,
      ],
    }),
  );

  const restored = createGame(storage);
  expect(restored.getState().world).toEqual(active);
  expect(restored.undo()).toBe(true);
  expect(restored.getState().world).toEqual(grove);
  expect(restored.undo()).toBe(true);
  expect(restored.getState().world).toEqual(initial);
  expect(restored.undo()).toBe(false);
});

test("field notes from a later version survive loading, play, undo, export and import", () => {
  const initial = { ...createWorld(), discovered: ["mangrove"] };
  const active = { ...initial, discovered: ["mangrove", "rain", "tidepool"] };
  const storage = memoryStorage();
  storage.setItem(SAVE_KEY, JSON.stringify({ world: active, history: [initial] }));

  const game = createGame(storage);
  expect(game.loadStatus).toBe("loaded");
  expect(game.getState().world).toEqual(active);

  expect(game.sprinkle()?.id).toBe("grove");
  const played = game.getState().world;
  expect(played.discovered).toEqual(["mangrove", "rain", "tidepool", "grove"]);
  expect(createGame(storage).getState().world).toEqual(played);

  const target = createGame(memoryStorage());
  target.importSave(game.exportSave());
  expect(target.getState().world).toEqual(played);
  expect(parseSave(target.exportSave()).world).toEqual(played);

  const restored = createGame(storage);
  restored.undo();
  expect(restored.getState().world).toEqual(active);
  restored.undo();
  expect(restored.getState().world).toEqual(initial);
  expect(createGame(storage).getState().world).toEqual(initial);
});

test("ticks advance the world, persist every fifth tick, and notify subscribers", () => {
  const storage = memoryStorage();
  const game = createGame(storage);
  const observedTicks: number[] = [];
  const unsubscribe = game.subscribe(() => observedTicks.push(game.getState().world.tick));

  for (let i = 0; i < 4; i++) {
    game.tick();
  }

  expect(storage.getItem(SAVE_KEY)).toBeNull();
  game.tick();
  expect(parseSave(storage.getItem(SAVE_KEY) ?? "").world.tick).toBe(5);
  unsubscribe();
  game.tick();
  expect(observedTicks).toEqual([1, 2, 3, 4, 5]);
});

test("closing an idle second tab keeps what was played in the other tab", () => {
  const storage = memoryStorage();
  const idle = createGame(storage);
  idle.persist();
  const played = createGame(storage);
  played.sprinkle();

  idle.persist();

  expect(createGame(storage).getState().world).toEqual(played.getState().world);
  // The idle tab still saves once something changes in it.
  idle.sprinkle(12);
  expect(createGame(storage).getState().world).toEqual(idle.getState().world);
});
