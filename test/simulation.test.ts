import { describe, expect, test } from "vitest";
import {
  createWorld,
  addIngredient,
  stepWorld,
  weather,
  validateWorld,
  INGREDIENTS,
  random,
  hashSeed,
  type IngredientId,
  type World,
} from "@/simulation.ts";
import { MAX_SAVE_BYTES, parseSave, serializeSave, saveWorld, loadSave } from "@/storage.ts";

describe("simulation", () => {
  test("Unicode seed hashes remain compatible with saved worlds", () => {
    expect(hashSeed("🌿")).toBe(948053755);
    expect(hashSeed("🌿thyme")).toBe(2443961704);
  });
  test("seeded terrain and inhabitants reproduce; distinct seeds vary", () => {
    expect(createWorld("thyme")).toEqual(createWorld("thyme"));
    expect(createWorld("thyme").cells).not.toEqual(createWorld("salt").cells);
  });

  test("fixed clock is independent of batch size", () => {
    let a = createWorld("test");

    for (let i = 0; i < 100; i++) {
      a = stepWorld(a);
    }

    expect(a).toEqual(stepWorld(createWorld("test"), 100));
  });

  test("actions do not mutate their input; effects remain local", () => {
    const before = createWorld();
    const copy = structuredClone(before);

    const after = addIngredient(before, "herbs", 30);

    expect(before).toEqual(copy);
    expect(after.cells[30].herbs).toBeGreaterThan(before.cells[30].herbs);
    expect(after.cells[0].herbs).toBe(before.cells[0].herbs);
    // SAFETY: deliberately bypasses the type to exercise the runtime guard.
    expect(() => addIngredient(before, "unknown" as IngredientId, 30)).toThrow(
      "Choose a pantry ingredient and a world patch.",
    );
    expect(() => addIngredient(before, "salt", 900)).toThrow(
      "Choose a pantry ingredient and a world patch.",
    );
  });

  test("all five discoverable combinations produce causal effects", () => {
    let w = addIngredient(createWorld(), "herbs", 30);

    expect(w.discovered).toContain("grove");
    w = addIngredient(addIngredient(w, "salt", 30), "salt", 30);
    expect(w.discovered).toContain("sailors");
    w = addIngredient(addIngredient(w, "water", 30), "chili", 30);
    w = addIngredient(w, "chili", 30);
    expect(w.discovered).toContain("rain");
    w = addIngredient(w, "sugar", 30);
    expect(w.discovered).toContain("glow");
    w = addIngredient(addIngredient(w, "lemon", 30), "soda", 30);
    expect(w.fizz).toBeGreaterThan(10);
    expect(w.discovered).toContain("ferry");
    w = stepWorld(w);
    expect(w.residents.every((r) => r.mood === "flying")).toBe(true);
  });

  test("water dilutes salt, restores a stressed grove, and cools a hot bowl", () => {
    let w = addIngredient(createWorld(), "herbs", 30);

    for (let i = 0; i < 3; i++) {
      w = addIngredient(w, "salt", 30);
    }

    expect(stepWorld(w, 20).cells[30].herbs).toBeLessThan(w.cells[30].herbs);

    for (let i = 0; i < 3; i++) {
      w = addIngredient(w, "water", 30);
    }

    expect(stepWorld(w, 20).cells[30].herbs).toBeGreaterThan(w.cells[30].herbs);
    expect(w.salinity).toBeLessThan(30);
    expect(w.heat).toBeLessThan(26);
  });

  test("sweet herbs flower on land but not on the open sea", () => {
    const world = createWorld();
    const sea = world.cells.findIndex((c) => !c.land);

    const grow = (id: number) =>
      stepWorld(addIngredient(addIngredient(world, "herbs", id), "sugar", id), 20);

    expect(grow(30).cells[30].flowers).toBeGreaterThan(5);
    expect(grow(sea).cells[sea].flowers).toBe(0);
  });

  test("long randomized simulation stays finite and bounded", () => {
    let w = createWorld("stress");
    const rng = random(hashSeed("actions"));

    for (let i = 0; i < 3000; i++) {
      w = addIngredient(w, INGREDIENTS[Math.floor(rng() * 7)].id, Math.floor(rng() * 61));
      w = stepWorld(w, 3);
      expect(validateWorld(w), `Invalid world at action ${i}`).toBe(true);
    }

    // 3,000 full save validations take ~1s locally but much longer on shared CI runners.
  }, 30_000);
});

describe("storage", () => {
  test("version one saves preserve all field-note identifiers in discovery order", () => {
    const discovered = ["ferry", "rain", "glow", "grove", "sailors"];

    const raw = JSON.stringify({
      world: { ...createWorld("portable"), version: 1, discovered },
      history: [],
    });

    expect(parseSave(raw).world.discovered).toEqual(discovered);
  });

  test("a bowl full of later field notes can still discover ours and reload", () => {
    const later = Array.from({ length: 32 }, (_, i) => `later-${i}`.padEnd(40, "🌿"));
    let world: World = { ...createWorld(), discovered: later };
    const history: World[] = [];

    for (const { id } of INGREDIENTS) {
      history.push(world);
      world = addIngredient(world, id, 30);
    }

    while (history.length < 12) {
      history.push(world);
    }

    expect(world.discovered.slice(0, 32)).toEqual(later);
    expect(world.discovered).toContain("grove");
    expect(parseSave(serializeSave(world, history))).toEqual({ world, history });
  });

  test("simulation limits preserve the latest events and history across tick wrap", () => {
    const previous = {
      ...createWorld("portable"),
      tick: 999_999_999,
      doses: 1_000_000,
      events: Array.from({ length: 6 }, (_, index) => ({
        tick: 999_999_998 - index,
        text: `Earlier observation ${index + 1}`,
      })),
    };

    const next = addIngredient(previous, "water", 30);
    expect(next.doses).toBe(1_000_000);
    expect(next.events[0].tick).toBe(999_999_999);
    expect(next.events.slice(1)).toEqual(previous.events.slice(0, 5));

    const wrapped = stepWorld(next);
    expect(wrapped.tick).toBe(0);
    expect(parseSave(serializeSave(wrapped, [previous]))).toEqual({
      world: wrapped,
      history: [previous],
    });
  });

  test("the save limit counts UTF-8 bytes and accepts the exact boundary", () => {
    const world = createWorld("café");
    const save = serializeSave(world, []);
    const padding = " ".repeat(MAX_SAVE_BYTES - new Blob([save]).size);
    const atLimit = save + padding;

    expect(parseSave(atLimit).world).toEqual(world);
    expect(() => parseSave(atLimit + " ")).toThrow(/too large/);
  });

  test("corrupt, oversized, future, and out-of-range saves are rejected", () => {
    const w = createWorld();

    expect(() => parseSave("{oops")).toThrow(Error);
    expect(() => parseSave(serializeSave(w, []).padEnd(400_001))).toThrow(Error);
    expect(() => parseSave("null")).toThrow(Error);

    const invalid = [
      { ...w, version: 99 },
      { ...w, heat: null },
      { ...w, discovered: "grove" },
      { ...w, discovered: [7] },
      { ...w, discovered: [""] },
      { ...w, discovered: ["x".repeat(41)] },
      { ...w, discovered: ["grove", "grove"] },
      { ...w, discovered: ["mangrove", "mangrove"] },
      { ...w, discovered: Array.from({ length: 33 }, (_, i) => `later-${i}`) },
      { ...w, cells: [] },
      { ...w, cells: w.cells.map((c) => ({ ...c, land: !c.land })) },
      { ...w, residents: w.residents.slice(0, -1) },
      { ...w, tick: 1_000_000_000 },
      { ...w, doses: -1 },
      { ...w, doses: 1_000_001 },
      { ...w, events: [{ tick: 0, text: "x".repeat(181) }] },
      { ...w, events: Array.from({ length: 7 }, () => w.events[0]) },
    ];

    for (const world of invalid) {
      expect(() => parseSave(JSON.stringify({ world, history: [] }))).toThrow(Error);
    }

    expect(() =>
      parseSave(JSON.stringify({ world: w, history: Array.from({ length: 13 }, () => w) })),
    ).toThrow(Error);
  });

  test("unavailable or denied storage is reported as unreadable", () => {
    const denied = {
      getItem(): string | null {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      },
    };

    expect(loadSave(denied).status).toBe("invalid");
    expect(loadSave(null).status).toBe("invalid");
    expect(saveWorld(null, createWorld(), [])).toBe(false);
  });
});

// Boundary fixtures express the documented weather contract, independently of the predicates.
test.each([
  { heat: 42, humidity: 58, raining: true, weatherName: "Kitchen rain" },
  { heat: 41.99, humidity: 58, raining: false, weatherName: "Soft & sunny" },
  { heat: 42, humidity: 57.99, raining: false, weatherName: "Spicy winds" },
])(
  "rain discovery, weather and watering agree at $heat/$humidity",
  ({ heat, humidity, raining, weatherName }) => {
    const world = { ...createWorld(), heat, humidity };
    const after = stepWorld(world);

    expect(weather(world).name).toBe(weatherName);
    expect(after.cells[30].moisture > world.cells[30].moisture).toBe(raining);
    // Discovery runs after the air relaxes, so use a pinch to observe the exact boundary.
    expect(addIngredient(world, "herbs", 30).discovered.includes("rain")).toBe(raining);
  },
);
