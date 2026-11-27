export function safeNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function safeFixed(value: unknown, digits = 1, fallback = 0): string {
  return safeNumber(value, fallback).toFixed(digits);
}

export function safeLocaleInt(value: unknown, fallback = 0): string {
  return Math.trunc(safeNumber(value, fallback)).toLocaleString();
}

export function formatBytes(bytes: number): string {
  const safe = Math.max(0, safeNumber(bytes, 0));
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < 1024 * 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
