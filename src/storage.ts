import { z } from "zod";
import { WorldSchema, MAX_HISTORY, type World } from "./simulation.ts";

export const SAVE_KEY = "spoonworld.save.v1";

export const MAX_SAVE_BYTES = 400000;

const SaveSchema = z.object({
  world: WorldSchema,
  history: z.array(WorldSchema).max(MAX_HISTORY),
});

// Local recovery can salvage the active bowl. File imports must validate every snapshot.
const LocalSaveSchema = SaveSchema.extend({
  history: z
    .array(WorldSchema.nullable().catch(null))
    .max(MAX_HISTORY)
    .transform((history) => history.filter((world) => world !== null)),
});

export type SaveData = z.infer<typeof SaveSchema>;

export type LoadResult =
  | (SaveData & { status: "loaded" })
  | { status: "empty" }
  | { status: "invalid" };

export type SaveStorage = Pick<Storage, "getItem" | "setItem">;

function readSave(raw: string, schema: z.ZodType<SaveData>): SaveData {
  if (raw.length > MAX_SAVE_BYTES || new TextEncoder().encode(raw).byteLength > MAX_SAVE_BYTES) {
    throw new Error("This world file is too large or unreadable.");
  }

  return schema.parse(JSON.parse(raw));
}

export function parseSave(raw: string): SaveData {
  return readSave(raw, SaveSchema);
}

export function serializeSave(world: World, history: World[]): string {
  return JSON.stringify({ world, history: history.slice(-MAX_HISTORY) });
}

export function loadSave(storage: SaveStorage | null): LoadResult {
  try {
    if (!storage) {
      throw new Error("Storage is unavailable.");
    }

    const raw = storage.getItem(SAVE_KEY);

    return raw ? { ...readSave(raw, LocalSaveSchema), status: "loaded" } : { status: "empty" };
  } catch {
    return { status: "invalid" };
  }
}

export function saveWorld(storage: SaveStorage | null, world: World, history: World[]): boolean {
  try {
    if (!storage) {
      return false;
    }

    storage.setItem(SAVE_KEY, serializeSave(world, history));

    return true;
  } catch {
    return false;
  }
}
