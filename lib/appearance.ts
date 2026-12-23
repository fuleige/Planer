import type { ThemeMode } from '@/lib/planner-types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MORNING = 7 * HOUR;
const EVENING = 19 * HOUR;

// Use the same fixed UTC+8 clock for the server render and the live browser timer.
export function appearanceAt(mode: ThemeMode, now = Date.now()) {
  if (mode !== 'auto') return { dark: mode === 'dark', nextChangeMs: null };
  const time = (now + 8 * HOUR) % DAY;
  const next = time < MORNING ? MORNING : time < EVENING ? EVENING : DAY + MORNING;
  return { dark: time < MORNING || time >= EVENING, nextChangeMs: next - time };
}
