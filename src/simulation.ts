import { z } from "zod";

export const WORLD_VERSION = 1 as const;

export const MAX_HISTORY = 12;

const TICK_CYCLE_LENGTH = 1_000_000_000;

const RESIDENT_COUNT = 12;

const MAX_DOSES = 1_000_000;

const MAX_WORLD_EVENTS = 6;

const MAX_UNKNOWN_NOTES = 32;

export type IngredientId = "herbs" | "water" | "salt" | "chili" | "sugar" | "lemon" | "soda";

export type Glyph = "leaf" | "drop" | "salt" | "chili" | "cube" | "lemon" | "jar";

export const GUIDE = [
  {
    id: "grove",
    title: "The herb woods",
    clue: "A place to put down roots",
    hint: "A few leaves, a drink, and room to take root.",
    recipe: "Herbs + damp soil",
    text: "Herbs root in moist ground. Little sproutlings gather where the canopy is kind.",
    glyph: "leaf",
  },
  {
    id: "sailors",
    title: "The brine brigade",
    clue: "A well-seasoned sea",
    hint: "Some little folk prefer their sea well seasoned.",
    recipe: "Sea salt → briny water",
    text: "Salty water welcomes kelp and shell boats. Land plants prefer a lighter pinch.",
    glyph: "salt",
  },
  {
    id: "rain",
    title: "A cloud with a kitchen",
    clue: "Weather from the pantry",
    hint: "What happens to water when the kitchen warms?",
    recipe: "Chili + water → rain",
    text: "Warm, damp air makes a soft rain. The shower waters every patch in the bowl.",
    glyph: "drop",
  },
  {
    id: "glow",
    title: "The lantern meadow",
    clue: "A meadow with its own lights",
    hint: "Give a growing meadow something sweet.",
    recipe: "Herbs + sugar",
    text: "Sweet flowering herbs attract glowbugs. Their lanterns float above the growing meadow.",
    glyph: "cube",
  },
  {
    id: "ferry",
    title: "The bubble ferry",
    clue: "Something lighter than air",
    hint: "A sour fruit. A quiet powder. Something lighter than air.",
    recipe: "Lemon + baking soda, on one patch",
    text: "Acidity and baking soda make fizz. The sproutlings turn the bubbles into tiny flying ferries.",
    glyph: "lemon",
  },
] as const;

export type GuideId = (typeof GUIDE)[number]["id"];

const GUIDE_IDS: ReadonlySet<string> = new Set(GUIDE.map((entry) => entry.id));

// A later version may save notes this one has not heard of. Keep them, so its worlds survive a
// round trip, but bound them so undo history stays under the save limit.
const DiscoveredSchema = z
  .array(z.string().min(1).max(40))
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate notes.")
  .refine(
    (ids) => ids.filter((id) => !GUIDE_IDS.has(id)).length <= MAX_UNKNOWN_NOTES,
    "Too many unknown notes.",
  );

const ResidentModeSchema = z.enum(["flying", "sailing", "nesting", "wandering"]);

const level = z.number().min(0).max(100);

const CellSchema = z.object({
  id: z.int(),
  q: z.int(),
  r: z.int(),
  land: z.boolean(),
  variant: z.int(),
  herbs: level,
  moisture: level,
  salt: level,
  sugar: level,
  acid: level,
  soda: level,
  flowers: level,
});

const ResidentSchema = z.object({
  id: z.int(),
  cell: z.int(),
  mood: ResidentModeSchema,
});

const WorldEventSchema = z.object({
  tick: z.int().min(0),
  text: z.string().max(180),
});

const WorldFieldsSchema = z.object({
  version: z.literal(WORLD_VERSION),
  seed: z.string().max(40),
  tick: z
    .int()
    .min(0)
    .max(TICK_CYCLE_LENGTH - 1),
  heat: level,
  humidity: level,
  salinity: level,
  fizz: level,
  cells: z.array(CellSchema).length(61),
  residents: z.array(ResidentSchema).length(RESIDENT_COUNT),
  discovered: DiscoveredSchema,
  doses: z.int().min(0).max(MAX_DOSES),
  events: z.array(WorldEventSchema).max(MAX_WORLD_EVENTS),
});

export type ResidentMode = z.infer<typeof ResidentModeSchema>;

export type Cell = z.infer<typeof CellSchema>;

export type Resident = z.infer<typeof ResidentSchema>;

export type WorldEvent = z.infer<typeof WorldEventSchema>;

export type World = z.infer<typeof WorldFieldsSchema>;

function matchesSeed(world: World): boolean {
  const template = createWorld(world.seed).cells;

  return (
    world.cells.every(
      (c, i) =>
        c.id === i &&
        c.q === template[i].q &&
        c.r === template[i].r &&
        c.land === template[i].land &&
        c.variant === template[i].variant,
    ) && world.residents.every((r, i) => r.id === i && world.cells[r.cell]?.land)
  );
}

export const WorldSchema = WorldFieldsSchema.refine(matchesSeed, "World does not match its seed.");

export interface Ingredient {
  id: IngredientId;
  name: string;
  note: string;
  color: string;
  glyph: Glyph;
  effect: string;
}

export interface GuideEntry {
  id: GuideId;
  title: string;
  clue: string;
  hint: string;
  recipe: string;
  text: string;
  glyph: Glyph;
}

export interface Weather {
  name: string;
  symbol: string;
  text: string;
}

export interface HexPosition {
  q: number;
  r: number;
}

export const INGREDIENTS: readonly Ingredient[] = [
  {
    id: "herbs",
    name: "Herbs",
    note: "Seed a little forest",
    color: "#678447",
    glyph: "leaf",
    effect: "Plants roots. Damp, mild ground grows a grove.",
  },
  {
    id: "water",
    name: "Water",
    note: "Cool & soften",
    color: "#4c8c97",
    glyph: "drop",
    effect: "Cools the bowl, moistens roots, and dilutes salt.",
  },
  {
    id: "salt",
    name: "Sea salt",
    note: "A tide of tiny sailors",
    color: "#809aaa",
    glyph: "salt",
    effect: "Makes briny seas. Too much makes forests thirsty.",
  },
  {
    id: "chili",
    name: "Chili",
    note: "Turn up the weather",
    color: "#c65e43",
    glyph: "chili",
    effect: "Warms the air. A wet, warm bowl makes rain.",
  },
  {
    id: "sugar",
    name: "Sugar",
    note: "Sweeten a habitat",
    color: "#bd944c",
    glyph: "cube",
    effect: "Feeds meadow flowers. Herbs and sugar invite glowbugs.",
  },
  {
    id: "lemon",
    name: "Lemon",
    note: "A bright little twist",
    color: "#b89932",
    glyph: "lemon",
    effect: "Adds a little acidity. Try it near another pantry powder.",
  },
  {
    id: "soda",
    name: "Baking soda",
    note: "A pinch of possibility",
    color: "#9684a6",
    glyph: "jar",
    effect: "Waits in the soil. Something sour may wake it up.",
  },
];

export const clamp = (n: number, min = 0, max = 100): number => Math.max(min, Math.min(max, n));

export function hashSeed(seed: string): number {
  let hash = 2166136261;

  for (const c of seed) {
    // Keep the original UTF-16 hash so saved Unicode seeds reproduce their worlds.
    // eslint-disable-next-line unicorn/prefer-code-point
    hash ^= c.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function random(seed: number): () => number {
  let a = seed >>> 0;

  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWorld(requestedSeed = "little-soup"): World {
  const seed = requestedSeed.trim().slice(0, 40) || "little-soup";
  const rng = random(hashSeed(seed));
  const cells: Cell[] = [];

  for (let r = -4; r <= 4; r++) {
    for (let q = -4; q <= 4; q++) {
      const radius = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

      if (radius > 4) {
        continue;
      }

      cells.push({
        id: cells.length,
        q,
        r,
        land: radius <= 2 || (radius === 3 && rng() > 0.24),
        variant: Math.floor(rng() * 4),
        herbs: radius < 2 ? 20 + rng() * 15 : rng() * 12,
        moisture: 52 + rng() * 10,
        salt: 0,
        sugar: 0,
        acid: 0,
        soda: 0,
        flowers: 0,
      });
    }
  }

  const land = cells.filter((c) => c.land);

  const residents = Array.from({ length: RESIDENT_COUNT }, (_, id): Resident => ({
    id,
    cell: land[Math.floor(rng() * land.length)].id,
    mood: "wandering",
  }));

  return {
    version: WORLD_VERSION,
    seed,
    tick: 0,
    heat: 26,
    humidity: 54,
    salinity: 8,
    fizz: 0,
    cells,
    residents,
    discovered: [],
    doses: 0,
    events: [
      {
        tick: 0,
        text: "A small world wakes up. Every pinch changes something.",
      },
    ],
  };
}

export const hexDistance = (a: HexPosition, b: HexPosition): number =>
  Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

function record(world: World, text: string) {
  world.events.unshift({ tick: world.tick, text });
  world.events = world.events.slice(0, MAX_WORLD_EVENTS);
}

export const isDry = (cell: Cell): boolean => cell.moisture <= 25;

export const isSalty = (cell: Cell): boolean => cell.salt >= 65;

export const isBriny = (world: World): boolean => world.salinity >= 30;

export const isRaining = (world: World): boolean => world.heat >= 42 && world.humidity >= 58;

export const hasBubbleFerries = (world: World): boolean => world.fizz > 10;

/** The field notes this version can show; `discovered` may also hold a later version's ids. */
export const foundNotes = (world: World): GuideEntry[] =>
  GUIDE.filter((entry) => world.discovered.includes(entry.id));

function discover(world: World) {
  const conditions: Record<GuideId, boolean> = {
    grove: world.cells.some((c) => c.land && c.herbs >= 45 && c.moisture >= 30 && c.salt < 65),
    sailors: isBriny(world),
    rain: isRaining(world),
    glow: world.cells.some((c) => c.land && c.herbs >= 35 && c.sugar >= 20 && c.moisture > 25),
    ferry: hasBubbleFerries(world),
  };

  for (const entry of GUIDE) {
    if (conditions[entry.id] && !world.discovered.includes(entry.id)) {
      world.discovered.push(entry.id);
      record(world, `Field note found: ${entry.title}.`);
    }
  }
}

export function addIngredient(previous: World, ingredient: IngredientId, cellId: number): World {
  if (!INGREDIENTS.some((i) => i.id === ingredient) || !previous.cells[cellId]) {
    throw new Error("Choose a pantry ingredient and a world patch.");
  }

  const world = structuredClone(previous);
  const target = world.cells[cellId];
  world.doses = Math.min(world.doses + 1, MAX_DOSES);

  for (const c of world.cells) {
    const distance = hexDistance(c, target);

    if (distance > 1) {
      continue;
    }

    const weight = distance === 0 ? 1 : 0.38;

    if (ingredient === "herbs") {
      c.herbs = clamp(c.herbs + 42 * weight);
    }

    if (ingredient === "water") {
      c.moisture = clamp(c.moisture + 30 * weight);
      c.salt = clamp(c.salt - 18 * weight);
    }

    if (ingredient === "salt") {
      c.salt = clamp(c.salt + 36 * weight);
    }

    if (ingredient === "sugar") {
      c.sugar = clamp(c.sugar + 34 * weight);
    }

    if (ingredient === "lemon") {
      c.acid = clamp(c.acid + 40 * weight);
    }

    if (ingredient === "soda") {
      c.soda = clamp(c.soda + 40 * weight);
    }

    const reaction = Math.min(c.acid, c.soda);

    if (reaction >= 4) {
      c.acid -= reaction;
      c.soda -= reaction;
      world.fizz = clamp(world.fizz + reaction * 1.5);
    }
  }

  if (ingredient === "water") {
    world.heat = clamp(world.heat - 7);
    world.humidity = clamp(world.humidity + 16);
    world.salinity = clamp(world.salinity - 8);
  }

  if (ingredient === "salt") {
    world.salinity = clamp(world.salinity + 14);
  }

  if (ingredient === "chili") {
    world.heat = clamp(world.heat + 21);
    world.humidity = clamp(world.humidity + 2);
  }

  const messages: Record<IngredientId, string> = {
    herbs: "Little roots reach into the soil.",
    water: "A cool splash. The roots drink; the brine softens.",
    salt: "The sea grows briny. Shell boats catch the tide.",
    chili: "Warm air rises. The wind begins to turn.",
    sugar: "Something sweet settles in the meadow.",
    lemon: "A bright squeeze waits in the soil.",
    soda: "A quiet powder, full of possibility.",
  };

  record(world, messages[ingredient]);
  discover(world);

  return world;
}

export function weather(world: World): Weather {
  if (hasBubbleFerries(world)) {
    return {
      name: "Bubble breeze",
      symbol: "◌",
      text: "The sproutlings are catching a lift.",
    };
  }

  if (isRaining(world)) {
    return {
      name: "Kitchen rain",
      symbol: "☂",
      text: "Warm air turns moisture into gentle rain.",
    };
  }

  if (world.heat >= 42) {
    return {
      name: "Spicy winds",
      symbol: "〰",
      text: "Warm air is drying the meadow.",
    };
  }

  if (isBriny(world)) {
    return {
      name: "Briny & bright",
      symbol: "≈",
      text: "Shell boats explore the salty shallows.",
    };
  }

  return {
    name: "Soft & sunny",
    symbol: "☀",
    text: "A lovely day for little experiments.",
  };
}

export function residentMode(world: World, resident: Resident): ResidentMode {
  return hasBubbleFerries(world)
    ? "flying"
    : isBriny(world) && resident.id % 3 === 0
      ? "sailing"
      : world.cells[resident.cell].herbs > 45
        ? "nesting"
        : "wandering";
}

export function stepWorld(previous: World, steps = 1): World {
  if (!Number.isInteger(steps) || steps < 0 || steps > 10000) {
    throw new Error("Invalid simulation step count.");
  }

  const world = structuredClone(previous);

  for (let i = 0; i < steps; i++) {
    world.tick = (world.tick + 1) % TICK_CYCLE_LENGTH;
    const rain = isRaining(world);
    world.heat += (26 - world.heat) * 0.002;
    world.humidity += (54 - world.humidity) * 0.003;
    world.fizz = clamp(world.fizz - 0.4);

    for (const c of world.cells) {
      c.moisture = clamp(c.moisture + (rain ? 0.55 : -0.08 - Math.max(0, world.heat - 40) * 0.012));

      if (c.land && c.herbs > 3) {
        c.herbs = clamp(c.herbs + (!isDry(c) && !isSalty(c) ? 0.13 : -0.18));
      }

      c.sugar = clamp(c.sugar - 0.025);
      c.flowers = clamp(
        c.flowers + (c.herbs > 35 && c.sugar > 15 && c.moisture > 25 ? 0.5 : -0.12),
      );
      c.acid = clamp(c.acid - 0.015);
      c.soda = clamp(c.soda - 0.015);
    }

    for (const resident of world.residents) {
      const here = world.cells[resident.cell];
      resident.mood = residentMode(world, resident);

      if (world.tick % 8 === resident.id % 8) {
        const neighbours = world.cells.filter((c) => c.land && hexDistance(c, here) <= 1);

        neighbours.sort(
          (a, b) => b.herbs + b.moisture - b.salt - (a.herbs + a.moisture - a.salt) || a.id - b.id,
        );
        resident.cell = neighbours.length
          ? neighbours[(world.tick + resident.id) % Math.min(neighbours.length, 3)].id
          : resident.cell;
      }
    }

    discover(world);
  }

  return world;
}

export function describeWorld(world: World): string {
  const forests = world.cells.filter((c) => c.land && c.herbs >= 45).length;
  const blooms = world.cells.filter((c) => c.flowers > 5).length;

  return `${world.residents.length} sproutlings. ${forests} wooded patches. ${blooms} flowering patches. ${weather(world).name}. ${foundNotes(world).length} of ${GUIDE.length} field notes found.`;
}

export const validateWorld = (value: unknown): value is World =>
  WorldSchema.safeParse(value).success;
