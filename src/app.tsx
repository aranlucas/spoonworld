import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { describeWorld, foundNotes, GUIDE, INGREDIENTS, type World } from "./simulation.ts";
import { useWorldClock } from "./use-world-clock.ts";
import type { Game } from "./game.ts";
import type { Sound } from "./audio.ts";
import type { WorldCallbacks, WorldRenderer } from "./renderer.ts";
import { Icon } from "./icon.tsx";
import { WorldSection } from "./components/world-section.tsx";
import { WorldFooter } from "./components/world-footer.tsx";
import { Pantry } from "./components/pantry.tsx";
import { GuideDialog } from "./components/guide-dialog.tsx";
import { SeedDialog } from "./components/seed-dialog.tsx";
import { PatchDialog } from "./components/patch-dialog.tsx";

type Direction = readonly [number, number];

interface Toast {
  text: string;
}

type OpenDialog = "guide" | "seed" | "patch" | null;

const ARROWS = new Map<string, Direction>([
  ["ArrowLeft", [-1, 0]],
  ["ArrowRight", [1, 0]],
  ["ArrowUp", [0, -1]],
  ["ArrowDown", [0, 1]],
] as const);

const targetDescription = (world: World, target: number) => {
  const c = world.cells[target];

  return `onto ${c.land ? "a meadow" : "a sea"} patch (${c.q}, ${c.r}) · or tap the bowl`;
};

interface AppProps {
  game: Game;
  sound: Sound;
}

const INVALID_SAVE =
  "The previous save could not be read. A fresh bowl is ready; you can import a backup.";

export function App(props: AppProps) {
  const { game, sound } = props;
  const state = useSyncExternalStore(game.subscribe, game.getState);
  const { world, history, target, paused, saving } = state;
  const ingredient = INGREDIENTS.find((i) => i.id === state.ingredient) ?? INGREDIENTS[0];
  const [dialog, setDialog] = useState<OpenDialog>(null);

  const [toast, setToast] = useState<Toast | null>(() =>
    game.loadStatus === "invalid" ? { text: INVALID_SAVE } : null,
  );

  const [announcement, setAnnouncement] = useState(() =>
    game.loadStatus === "invalid" ? INVALID_SAVE : "",
  );

  const renderer = useRef<WorldRenderer | null>(null);

  useWorldClock(game, renderer, dialog !== null);

  const notify = useCallback((text: string) => {
    setToast({ text });
    setAnnouncement(text);
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = setTimeout(() => setToast(null), 4500);

    return () => clearTimeout(timer);
  }, [toast]);

  const sprinkle = useCallback(
    (cellId?: number) => {
      const found = game.sprinkle(cellId);
      const { world: next, target: patch, ingredient: id } = game.getState();
      const index = INGREDIENTS.findIndex((i) => i.id === id);

      renderer.current?.sprinkle(patch, INGREDIENTS[index].color);
      sound.play(index);

      if (found) {
        notify(`New field note: ${found.title}.`);
      } else {
        setAnnouncement(next.events[0].text);
      }
    },
    [game, sound, notify],
  );

  const undo = useCallback(() => {
    if (game.undo()) {
      notify("One little step back. Your previous world is restored.");
    }
  }, [game, notify]);

  const togglePause = useCallback(() => {
    notify(
      game.togglePause()
        ? "Ecology paused. You can still sprinkle and explore."
        : "Your world is growing again.",
    );
  }, [game, notify]);

  const openPatch = (cellId = target) => {
    game.setTarget(cellId);
    setDialog("patch");
  };

  const closeDialog = (name: OpenDialog) => () =>
    setDialog((current) => (current === name ? null : current));

  const worldCallbacks = useMemo<WorldCallbacks>(
    () => ({ getWorld: () => game.getState().world, onTap: (cellId) => sprinkle(cellId) }),
    [game, sprinkle],
  );

  const onRendererReady = useCallback((handle: WorldRenderer | null) => {
    renderer.current = handle;
  }, []);

  useEffect(() => renderer.current?.setTarget(target), [target]);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const element = e.target instanceof HTMLElement ? e.target : null;

    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      dialog !== null ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    ) {
      return;
    }

    if (/^[1-7]$/.test(e.key)) {
      game.selectIngredient(INGREDIENTS[Number(e.key) - 1].id);
    }

    if (e.code === "Space" && !["BUTTON", "SUMMARY"].includes(element?.tagName ?? "")) {
      e.preventDefault();

      // Holding the key repeats it, which would flip the pause many times.
      if (!e.repeat) {
        togglePause();
      }
    }

    if (e.key.toLowerCase() === "z") {
      undo();
    }

    if (element?.id !== "world-view") {
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      sprinkle();
    }

    const direction = ARROWS.get(e.key);

    if (direction) {
      e.preventDefault();
      const { world: w, target: t } = game.getState();
      const c = w.cells[t];
      const next = w.cells.find((n) => n.q === c.q + direction[0] && n.r === c.r + direction[1]);

      if (next) {
        game.setTarget(next.id);
        setAnnouncement(targetDescription(w, next.id));
      }
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    window.spoonworld = Object.freeze({
      snapshot: () => structuredClone(game.getState().world),
      debug: () => {
        const s = game.getState();

        return {
          ...(renderer.current?.debug() ?? { particles: 0, canvas: 0, fps: 30, frames: 0 }),
          history: s.history.length,
          cells: s.world.cells.length,
          residents: s.world.residents.length,
          paused: s.paused,
          saving: s.saving,
        };
      },
      selected: () => ({ ingredient: game.getState().ingredient, target: game.getState().target }),
    });
  }, [game]);

  const openGuide = () => setDialog("guide");

  return (
    <>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Spoonworld home">
          <span className="brand-mark">
            <Icon name="spoon" />
          </span>
          Spoonworld
        </a>
        <span className="edition">SMALL WORLDS / BIG POSSIBILITIES</span>
        <button type="button" className="text-button guide-button" onClick={openGuide}>
          <Icon name="book" /> Field guide{" "}
          <span className="guide-count">
            {foundNotes(world).length}/{GUIDE.length}
          </span>
        </button>
      </header>
      <main>
        <div className="intro">
          <div>
            <p className="eyebrow">AN EXPERIMENTAL LITTLE ECOSYSTEM</p>
            <h1>A world by the spoonful.</h1>
          </div>
          <p className="intro-note">
            A pinch. A splash. A happy accident.
            <br />
            See what grows when you follow your curiosity.
          </p>
        </div>
        <div className="workspace">
          <WorldSection
            world={world}
            ingredient={ingredient}
            paused={paused}
            canUndo={history.length > 0}
            sound={sound}
            notify={notify}
            callbacks={worldCallbacks}
            onRendererReady={onRendererReady}
            onInspect={() => openPatch()}
            onUndo={undo}
            onTogglePause={togglePause}
            onReset={() => {
              game.reset();
              notify("A fresh bowl, with the same seed. Undo brings the old one back.");
            }}
          />
          <Pantry
            selected={ingredient}
            targetDescription={targetDescription(world, target)}
            onSelect={game.selectIngredient}
            onSprinkle={() => sprinkle()}
          />
        </div>
        <section className="notebook-preview" aria-label="Latest observation">
          <div className="note-icon">
            <Icon name="book" />
          </div>
          <div className="note-text">
            <span className="eyebrow">NOTES FROM THE BOWL</span>
            <p id="observation">{world.events[0]?.text || "The bowl is quietly growing."}</p>
          </div>
          <button type="button" className="text-button guide-button" onClick={openGuide}>
            Explore the field guide <span>↗</span>
          </button>
        </section>
        <WorldFooter
          game={game}
          seed={world.seed}
          saving={saving}
          notify={notify}
          onOpenSeed={() => setDialog("seed")}
        />
        <p className="closing-note">No right recipe. No wrong turn. Just a little wonder.</p>
        <p id="world-summary" className="sr-only">
          {describeWorld(world)}
        </p>
        <p id="announcement" className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>
      </main>
      <GuideDialog
        open={dialog === "guide"}
        world={world}
        onClose={closeDialog("guide")}
        onVisitPatch={(cellId) => openPatch(cellId)}
      />
      <SeedDialog
        open={dialog === "seed"}
        seed={world.seed}
        onClose={closeDialog("seed")}
        onSubmit={(seed) => {
          game.changeSeed(seed);
          setDialog(null);
          notify(`Hello, ${game.getState().world.seed}. A new little island is ready.`);
        }}
      />
      <PatchDialog
        open={dialog === "patch"}
        world={world}
        lastSprinkle={state.lastSprinkle}
        target={target}
        ingredient={ingredient}
        canUndo={history.length > 0}
        onClose={closeDialog("patch")}
        onTarget={game.setTarget}
        onIngredient={game.selectIngredient}
        onSprinkle={() => sprinkle()}
        onUndo={undo}
      />
      <div id="toast" role="status" aria-live="polite" hidden={!toast}>
        {toast?.text}
      </div>
    </>
  );
}
