import { useEffect, useRef, useState } from "react";
import { registerSW } from "virtual:pwa-register";
import type { Game } from "../game.ts";
import { MAX_SAVE_BYTES } from "../storage.ts";
import { Icon } from "../icon.tsx";

interface WorldFooterProps {
  game: Game;
  seed: string;
  saving: boolean;
  notify: (text: string) => void;
  onOpenSeed: () => void;
}

export function WorldFooter({ game, seed, saving, notify, onOpenSeed }: WorldFooterProps) {
  const importFile = useRef<HTMLInputElement>(null);
  const [offline, setOffline] = useState("Local & private");

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      registerSW({
        immediate: true,
        onRegisteredSW: () => {
          navigator.serviceWorker.ready
            .then(() => setOffline("Offline ready"))
            .catch(() => setOffline("Offline cache unavailable"));
        },
        onRegisterError: () => setOffline("Offline cache unavailable"),
      });
    }
  }, []);

  const exportWorld = () => {
    const url = URL.createObjectURL(new Blob([game.exportSave()], { type: "application/json" }));
    const a = document.createElement("a");

    a.href = url;
    a.download = `spoonworld-${seed.replaceAll(/[^a-z0-9-]/gi, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("World exported, field notes and undo history included.");
  };

  const importWorld = async (input: HTMLInputElement) => {
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    try {
      if (file.size > MAX_SAVE_BYTES) {
        notify("That save is too large. Your bowl is safe.");

        return;
      }

      game.importSave(await file.text());
      notify("World imported. Undo returns to the previous bowl.");
    } catch {
      notify("That file is not a valid Spoonworld save. Your bowl is safe.");
    } finally {
      input.value = "";
    }
  };

  return (
    <footer>
      <div className="seed-line">
        WORLD SEED{" "}
        <button type="button" id="seed-open" onClick={onOpenSeed}>
          <span id="seed-name">{seed}</span> <Icon name="leaf" />
        </button>
      </div>
      <div className="save-line">
        <span id="save-status" className={saving ? "" : "save-failed"}>
          {saving ? "● Saved on this device" : "○ Save unavailable · export to keep"}
        </span>
        <button
          type="button"
          id="save-retry"
          hidden={saving}
          onClick={() =>
            notify(
              game.persist()
                ? "Your world is saved on this device."
                : "Saving is still unavailable. Export keeps a portable copy.",
            )
          }
        >
          Retry save
        </button>
        <span id="offline-status">{offline}</span>
        <button type="button" id="export" onClick={exportWorld}>
          Export
        </button>
        <button type="button" id="import" onClick={() => importFile.current?.click()}>
          Import
        </button>
        <input
          ref={importFile}
          id="import-file"
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            importWorld(event.currentTarget).catch(() =>
              notify("The selected file could not be read."),
            );
          }}
        />
      </div>
    </footer>
  );
}
