import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function shuffleReorderItems(items: string[]): string[] {
  const n = items.length;
  if (n < 2) return [...items];

  const normalized = items.map((item) => item.trim());
  if (new Set(normalized).size < 2) return [...items];

  const shuffleOnce = (arr: string[]): string[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const isCyclicRotation = (candidate: string[]): boolean => {
    const cNorm = candidate.map((v) => v.trim());
    for (let shift = 1; shift < n; shift++) {
      let matches = true;
      for (let i = 0; i < n; i++) {
        if (cNorm[i] !== normalized[(i + shift) % n]) {
          matches = false;
          break;
        }
      }
      if (matches) return true;
    }
    return false;
  };

  // Try random Fisher-Yates shuffles: prefer non-cyclic derangements when n >= 4
  // so dragging the first correct item to the top doesn't automatically align every other item.
  let firstDerangement: string[] | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const candidate = shuffleOnce(items);
    const isDerangement = candidate.every((val, idx) => val.trim() !== normalized[idx]);
    if (!isDerangement) continue;
    if (!firstDerangement) firstDerangement = candidate;
    if (n < 4 || !isCyclicRotation(candidate)) {
      return candidate;
    }
  }
  if (firstDerangement) {
    return firstDerangement;
  }

  // Fallback: try deterministic cyclic shifts that produce a full derangement
  for (let shift = 1; shift < n; shift++) {
    const rotated = items.map((_, idx) => items[(idx + shift) % n]);
    if (rotated.every((val, idx) => val.trim() !== normalized[idx])) {
      return rotated;
    }
  }

  // Fallback when duplicates prevent a full derangement: swap fixed points with a non-matching item
  const fallback = shuffleOnce(items);
  for (let i = 0; i < n; i++) {
    if (fallback[i].trim() === normalized[i]) {
      const swapIdx = fallback.findIndex(
        (val, j) =>
          j !== i &&
          val.trim() !== normalized[i] &&
          fallback[i].trim() !== normalized[j]
      );
      if (swapIdx >= 0) {
        [fallback[i], fallback[swapIdx]] = [fallback[swapIdx], fallback[i]];
      }
    }
  }

  if (fallback.every((val, idx) => val.trim() === normalized[idx])) {
    const firstDiff = fallback.findIndex((val) => val.trim() !== normalized[0]);
    if (firstDiff > 0) {
      [fallback[0], fallback[firstDiff]] = [fallback[firstDiff], fallback[0]];
    }
  }

  return fallback;
}

/**
 * Generates stable, unique draggableId/key values tied to item content (plus duplicate occurrence index)
 * so @hello-pangea/dnd keeps tracking the exact DOM element during repeated reorders.
 */
export function getStableReorderIds(items: string[], prefix: string): string[] {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const normalized = String(item ?? "");
    const occ = counts.get(normalized) ?? 0;
    counts.set(normalized, occ + 1);
    return `${prefix}::${encodeURIComponent(normalized)}::${occ}`;
  });
}

