import { describe, expect, test } from 'bun:test';
import {
  isFleetUnsupported,
  normalizeFleetActivity,
  normalizeFleetInstances,
  normalizeFleetLogs,
} from '../src/services/api/fleet';
import { ALL_SCOPE, LOCAL_SCOPE, instanceStatus, resolveScope } from '../src/features/fleet/model';

const NOW = Date.parse('2026-01-01T01:00:00Z');

const instances = normalizeFleetInstances({
  configured: true,
  errors: ['health/broken.json'],
  instances: [
    {
      host: 'alpha',
      source: 'live',
      catalogs_degraded: true,
      heartbeat: '2026-01-01T00:00:00Z',
      heartbeat_every_seconds: 360,
      in_flight: { total: 2, by_provider: { claude: 2 } },
    },
    {
      host: 'beta',
      source: 'store',
      heartbeat: '2026-01-01T00:55:00Z',
      heartbeat_every_seconds: 360,
      in_flight: null,
    },
    {
      host: 'gamma',
      source: 'store',
      heartbeat: '2026-01-01T00:00:00Z',
      heartbeat_every_seconds: 360,
    },
  ],
});

describe('fleet API', () => {
  test('reads instances, keeping an unrecorded in-flight count as unknown', () => {
    expect(instances.instances.map((entry) => entry.inFlight)).toEqual([2, null, null]);
    expect(instances.errors).toEqual(['health/broken.json']);
  });

  test('reads activity counters and log pages', () => {
    const activity = normalizeFleetActivity({
      configured: true,
      totals: { requests: 3, failed: 1, total_tokens: 40 },
      buckets: [{ start: '2026-01-01T00:00:00Z', requests: 3, failed: 1 }],
      models: [{ provider: 'claude', model: 'm', requests: 3 }],
      instances: [{ host: 'alpha', source: 'live', totals: { requests: 3 } }],
    });
    expect(activity.totals).toEqual({ requests: 3, failed: 1, totalTokens: 40 });
    expect(activity.buckets[0].failed).toBe(1);
    const logs = normalizeFleetLogs({
      configured: true,
      entries: [{ host: 'alpha', level: 'info', line: 'x', source: 'live' }],
      has_more: true,
      next_cursor: 'c',
    });
    expect([logs.hasMore, logs.nextCursor, logs.entries.length]).toEqual([true, 'c', 1]);
  });

  test('treats only a 404 as a proxy without the fleet endpoints', () => {
    expect(isFleetUnsupported(Object.assign(new Error('no'), { status: 404 }))).toBe(true);
    expect(isFleetUnsupported(Object.assign(new Error('down'), { status: 502 }))).toBe(false);
  });
});

describe('fleet model', () => {
  test('a stored instance with late heartbeats is not reporting; the answering one is running', () => {
    expect(instances.instances.map((entry) => instanceStatus(entry, NOW))).toEqual([
      'degraded',
      'ok',
      'stale',
    ]);
  });

  test('the scope falls back to the local view without a fleet or for a vanished instance', () => {
    expect(resolveScope(ALL_SCOPE, [])).toBe(LOCAL_SCOPE);
    expect(resolveScope('gone', instances.instances)).toBe(LOCAL_SCOPE);
    expect(resolveScope('beta', instances.instances)).toBe('beta');
    expect(resolveScope(ALL_SCOPE, instances.instances)).toBe(ALL_SCOPE);
  });
});
