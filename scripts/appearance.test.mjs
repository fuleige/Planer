import { strict as assert } from 'node:assert';
import test from 'node:test';
import { appearanceAt } from '../lib/appearance.ts';

test('自动外观以东八区 07:00 和 19:00 为界，跨午夜仍算夜间', () => {
  for (const [utc, dark, next] of [
    ['2026-12-22T10:59:59.999Z', false, 1],
    ['2026-12-22T11:00:00.000Z', true, 12 * 3600000],
    ['2026-12-22T16:00:00.000Z', true, 7 * 3600000],
    ['2026-12-22T22:59:59.999Z', true, 1],
    ['2026-12-22T23:00:00.000Z', false, 12 * 3600000],
  ]) {
    assert.deepEqual(appearanceAt('auto', Date.parse(utc)), { dark, nextChangeMs: next }, utc);
  }
});

test('手动外观不会在下个时间点自动切换', () => {
  for (const hour of [0, 7, 12, 19]) {
    const now = Date.UTC(2026, 11, 22, hour - 8);
    assert.deepEqual(appearanceAt('light', now), { dark: false, nextChangeMs: null });
    assert.deepEqual(appearanceAt('dark', now), { dark: true, nextChangeMs: null });
  }
});
