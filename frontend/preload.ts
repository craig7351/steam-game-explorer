import { useEffect } from "react";
import type { Game } from "./model";

// Keep a small decoded working set. Never preload video segments.
const ready = new Map<string, HTMLImageElement>();
export function warm(src?: string) {
  if (!src || ready.has(src) || document.hidden) return;
  const img = new Image();
  img.decoding = "async";
  img.fetchPriority = "low";
  img.src = src;
  ready.set(src, img);
  void img.decode().catch(() => ready.delete(src));
  if (ready.size > 12) ready.delete(ready.keys().next().value!);
}
export function useNearby(games: Game[], index: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const id = window.setTimeout(() => {
      for (const offset of [1, -1, 2]) {
        const nearby = games[index + offset]?.images;
        warm(nearby?.shot0 ?? nearby?.header0);
      }
    }, 240);
    return () => clearTimeout(id);
  }, [games, index, enabled]);
}
