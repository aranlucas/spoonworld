import { describe, expect, test } from "vitest";
import { ZodError } from "zod";
import {
  createWorld,
  addIngredient,
  stepWorld,
  weather,
  validateWorld,
  INGREDIENTS,
  GUIDE,
  random,
  hashSeed,
  MAX_HISTORY,
  type IngredientId,
} from "@/simulation.ts";
import { parseSave, serializeSave, saveWorld, loadSave, SAVE_KEY } from "@/storage.ts";

describe("simulation", () => {
  test("Unicode seed hashes remain compatible with saved worlds", () => {
    expect(hashSeed("🌿")).toBe(948053755);
    expect(hashSeed("🌿thyme")).toBe(2443961704);
  });
  test("seeded terrain and inhabitants reproduce; distinct seeds vary", () => {
    expect(createWorld("thyme")).toEqual(createWorld("thyme"));
    expect(createWorld("thyme").cells).not.toEqual(createWorld("salt").cells);
    expect(createWorld().cells).toHaveLength(61);
    expect(createWorld().residents).toHaveLength(12);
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
    expect(w.discovered).toHaveLength(GUIDE.length);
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

  test("long randomized simulation stays finite and bounded", () => {
    let w = createWorld("stress");
    const rng = random(hashSeed("actions"));

    for (let i = 0; i < 3000; i++) {
      w = addIngredient(w, INGREDIENTS[Math.floor(rng() * 7)].id, Math.floor(rng() * 61));
      w = stepWorld(w, 3);
      expect(validateWorld(w), `Invalid world at action ${i}`).toBe(true);
    }

    expect(serializeSave(w, []).length).toBeLessThan(18000);
    // 3,000 full save validations take ~1s locally but much longer on shared CI runners.
  }, 30_000);
});

describe("storage", () => {
  test("full save and undo history round-trip exactly", () => {
    const previous = createWorld("portable");
    const next = stepWorld(addIngredient(previous, "herbs", 30), 10);

    expect(parseSave(serializeSave(next, [previous]))).toEqual({
      world: next,
      history: [previous],
    });
    expect(createWorld(next.seed)).toEqual(previous);
  });

  test("version one saves preserve all field-note identifiers in discovery order", () => {
    const discovered = ["ferry", "rain", "glow", "grove", "sailors"];

    const raw = JSON.stringify({
      world: { ...createWorld("portable"), version: 1, discovered },
      history: [],
    });

    expect(parseSave(raw).world.discovered).toEqual(discovered);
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

  test("corrupt, oversized, future, and out-of-range saves are rejected", () => {
    const w = createWorld();

    expect(() => parseSave("{oops")).toThrow(SyntaxError);
    expect(() => parseSave("x".repeat(400001))).toThrow(
      "This world file is too large or unreadable.",
    );
    expect(() => parseSave("null")).toThrow(ZodError);

    const invalid = [
      { ...w, version: 99 },
      { ...w, heat: Infinity },
      { ...w, discovered: ["fake"] },
      { ...w, discovered: ["grove", "grove"] },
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
      expect(() => parseSave(JSON.stringify({ world, history: [] }))).toThrow(ZodError);
    }

    expect(() =>
      parseSave(
        JSON.stringify({ world: w, history: Array.from({ length: MAX_HISTORY + 1 }, () => w) }),
      ),
    ).toThrow(ZodError);
  });

  test("storage access and quota failures are recoverable", () => {
    const w = createWorld();

    const fail = {
      getItem(): string | null {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("quota");
      },
    };

    expect(loadSave(fail).status).toBe("invalid");
    expect(loadSave(null).status).toBe("invalid");
    expect(saveWorld(fail, w, [])).toBe(false);

    const map = new Map<string, string>();

    const working = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };

    expect(loadSave(working).status).toBe("empty");
    expect(saveWorld(working, w, [])).toBe(true);
    expect(loadSave(working)).toMatchObject({ status: "loaded", world: w });
    map.set(SAVE_KEY, "oops");
    expect(loadSave(working).status).toBe("invalid");
  });
});

// Boundary fixtures express the documented weather contract, independently of the predicates.
test.each([
  { heat: 42, humidity: 58, raining: true },
  { heat: 41.99, humidity: 58, raining: false },
  { heat: 42, humidity: 57.99, raining: false },
])(
  "rain discovery, weather and watering agree at $heat/$humidity",
  ({ heat, humidity, raining }) => {
    const world = { ...createWorld(), heat, humidity };
    const after = stepWorld(world);

    expect(weather(world).name).toBe(
      raining ? "Kitchen rain" : heat >= 42 ? "Spicy winds" : "Soft & sunny",
    );
    expect(after.cells[30].moisture > world.cells[30].moisture).toBe(raining);
    // Discovery runs after the air relaxes, so use a pinch to observe the exact boundary.
    expect(addIngredient(world, "herbs", 30).discovered.includes("rain")).toBe(raining);
  },
);
