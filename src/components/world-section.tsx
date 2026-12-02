import { useState } from "react";
import type { Sound } from "../audio.ts";
import type { WorldCallbacks, WorldRenderer } from "../renderer.ts";
import { weather, type Ingredient, type World } from "../simulation.ts";
import { Icon } from "../icon.tsx";
import { WorldView } from "./world-view.tsx";

interface WorldSectionProps {
  world: World;
  ingredient: Ingredient;
  paused: boolean;
  canUndo: boolean;
  sound: Sound;
  notify: (text: string) => void;
  callbacks: WorldCallbacks;
  onRendererReady: (handle: WorldRenderer | null) => void;
  onInspect: () => void;
  onUndo: () => void;
  onTogglePause: () => void;
  onReset: () => void;
}

const PERIODS = ["morning", "afternoon", "evening", "night"];

export function WorldSection(props: WorldSectionProps) {
  const {
    world,
    ingredient,
    paused,
    canUndo,
    sound,
    notify,
    callbacks,
    onRendererReady,
    onInspect,
    onUndo,
    onTogglePause,
    onReset,
  } = props;

  const [soundOn, setSoundOn] = useState(false);
  const [soundBusy, setSoundBusy] = useState(false);

  const toggleSound = async () => {
    if (soundBusy) {
      return;
    }

    setSoundBusy(true);

    try {
      const enabled = await sound.toggle();

      setSoundOn(enabled);

      if (enabled) {
        sound.play(0);
      }
    } catch {
      setSoundOn(false);
      notify("Sound is unavailable in this browser. The bowl is still playable.");
    } finally {
      setSoundBusy(false);
    }
  };

  const conditions = weather(world);

  const levels = [
    ["heat", "WARMTH", world.heat],
    ["humidity", "MOISTURE", world.humidity],
    ["salt", "BRINE", world.salinity],
  ] as const;

  return (
    <section className="world-section" aria-label="Your tiny world">
      <div className="world-top">
        <span className="world-label">
          <i /> YOUR LITTLE WORLD
        </span>
        <span className="day-label">
          DAY <b id="day">{String(Math.floor(world.tick / 40) + 1).padStart(2, "0")}</b>{" "}
          <span id="day-period">· {PERIODS[Math.floor((world.tick % 40) / 10)]}</span>
        </span>
      </div>
      <WorldView callbacks={callbacks} onReady={onRendererReady} />
      <div className="canvas-prompt">
        <span className="pinch-dot" />
        <span id="canvas-hint">
          Tap a patch to{" "}
          {ingredient.id === "water" ? "splash water" : `sprinkle ${ingredient.name.toLowerCase()}`}
          .
        </span>
        <button type="button" id="inspect" className="patch-link" onClick={onInspect}>
          Read this patch <span aria-hidden="true">↗</span>
        </button>
      </div>
      <div className="world-toolbar">
        <div className="tool-cluster">
          <button
            type="button"
            id="undo"
            className="tool-button"
            title="Undo last pinch (Z)"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Icon name="undo" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            id="pause"
            className="tool-button"
            title="Pause or resume (Space)"
            aria-pressed={paused}
            onClick={onTogglePause}
          >
            <Icon name={paused ? "play" : "pause"} />
            <span>{paused ? "Resume" : "Pause"}</span>
          </button>
          <button
            type="button"
            id="reset"
            className="tool-button"
            title="Reset this seeded world"
            onClick={onReset}
          >
            <Icon name="reset" />
            <span>Reset</span>
          </button>
        </div>
        <button
          type="button"
          id="sound"
          className="tool-button sound-button"
          aria-pressed={soundOn}
          disabled={soundBusy}
          title="Enable gentle sound"
          onClick={() => {
            toggleSound().catch(() => notify("Sound is unavailable in this browser."));
          }}
        >
          <Icon name="sound" />
          <span>Sound {soundOn ? "on" : "off"}</span>
        </button>
      </div>
      <div className="conditions">
        <div className="weather">
          <span id="weather-symbol">{conditions.symbol}</span>
          <div>
            <strong id="weather-name">{conditions.name}</strong>
            <p id="weather-note">{conditions.text}</p>
          </div>
        </div>
        <div className="meters">
          {levels.map(([id, label, value]) => (
            <div key={id} className="meter">
              <span>
                {label} <b id={`${id}-value`}>{Math.round(value)}%</b>
              </span>
              <div>
                <i id={`${id}-bar`} style={{ width: `${value}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
