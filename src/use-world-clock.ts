import { useEffect, useEffectEvent, type RefObject } from "react";
import type { Game } from "./game.ts";
import type { WorldRenderer } from "./renderer.ts";

export function useWorldClock(
  game: Game,
  renderer: RefObject<WorldRenderer | null>,
  dialogOpen: boolean,
) {
  const isDialogOpen = useEffectEvent(() => dialogOpen);

  useEffect(() => {
    game.persist();

    let last = performance.now();
    let accumulator = 0;

    let frame = requestAnimationFrame(function clock(now) {
      const elapsed = Math.min(250, now - last);

      last = now;

      if (!game.getState().paused && !document.hidden && !isDialogOpen()) {
        accumulator += elapsed;
      }

      if (accumulator >= 1000) {
        accumulator -= 1000;
        game.tick();
      }

      frame = requestAnimationFrame(clock);
    });

    const onVisibility = () => {
      last = performance.now();
      accumulator = 0;
      renderer.current?.pause(document.hidden);

      if (document.hidden) {
        game.persist();
      }
    };

    const onPageHide = () => game.persist();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [game, renderer]);
}
