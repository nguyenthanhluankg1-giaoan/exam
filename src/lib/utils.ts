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

  // Try random Fisher-Yates shuffles to get a full derangement (0 items at original index)
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = shuffleOnce(items);
    if (candidate.every((val, idx) => val.trim() !== normalized[idx])) {
      return candidate;
    }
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

