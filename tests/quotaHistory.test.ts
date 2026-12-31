import { beforeEach, describe, expect, test } from 'bun:test';
import { ANTIGRAVITY_CONFIG } from '../src/features/quota/providers/antigravity/data';
import { CODEX_CONFIG } from '../src/features/quota/providers/codex/data';
import { CLAUDE_CONFIG } from '../src/features/quota/providers/claude/data';
import { useQuotaStore } from '../src/stores/useQuotaStore';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  },
});

const store = () => useQuotaStore.getState();
const codexWindows = [{ id: 'five-hour', label: '5h', usedPercent: 40, resetLabel: 'soon' }];
const codexSuccess = () =>
  CODEX_CONFIG.buildSuccessState({ windows: codexWindows, planType: 'plus' } as never);
const rateLimited = () => CODEX_CONFIG.buildErrorState('Rate limited', 429);

/** A page reload: the in-memory store is empty until the session is restored. */
const reload = (apiBase: string) => {
  store().detachQuotaHistory();
  store().clearQuotaCache();
  store().restoreQuotaHistory(apiBase);
};

beforeEach(() => {
  storage.clear();
  store().detachQuotaHistory();
  store().clearQuotaCache();
});

describe('quota history across a rate-limited refresh', () => {
  test('a 429 keeps the last known windows and marks them stale', () => {
    const good = codexSuccess();
    store().setCodexQuota({ 'a.json': good });
    store().setCodexQuota({ 'a.json': CODEX_CONFIG.buildLoadingState() });
    store().setCodexQuota({ 'a.json': rateLimited() });

    expect(store().codexQuota['a.json']).toMatchObject({
      status: 'error',
      errorStatus: 429,
      stale: true,
      windows: codexWindows,
      observedAt: good.observedAt,
    });
  });

  test('the last known values survive a reload and a 429 after it', () => {
    store().restoreQuotaHistory('http://one');
    const good = codexSuccess();
    store().setCodexQuota({ 'a.json': good });
    store().setClaudeQuota({
      'c.json': CLAUDE_CONFIG.buildSuccessState({
        windows: [],
        dollarWindows: [],
        observedAt: '2026-01-01T00:00:00Z',
      }),
    });

    reload('http://one');
    expect(store().codexQuota['a.json']).toMatchObject({
      status: 'success',
      stale: true,
      windows: codexWindows,
    });
    store().setCodexQuota({ 'a.json': rateLimited() });
    reload('http://one');

    expect(store().codexQuota['a.json']).toMatchObject({
      stale: true,
      windows: codexWindows,
      observedAt: good.observedAt,
    });
    expect(store().claudeQuota['c.json'].observedAt).toBe('2026-01-01T00:00:00Z');
  });

  test('history is scoped to its server and dropped with its credential', () => {
    store().restoreQuotaHistory('http://one');
    store().setCodexQuota({ 'a.json': codexSuccess() });

    reload('http://two');
    expect(store().codexQuota).toEqual({});

    reload('http://one');
    store().clearQuotaCache(['a.json']);
    reload('http://one');
    expect(store().codexQuota).toEqual({});
  });

  test('Claude values restored after a reload survive a 429', () => {
    store().restoreQuotaHistory('http://one');
    const windows = [{ id: 'five-hour', label: '5h', usedPercent: 40, resetLabel: 'soon' }];
    store().setClaudeQuota({
      'c.json': CLAUDE_CONFIG.buildSuccessState({
        windows,
        dollarWindows: [],
        observedAt: '2026-01-01T00:00:00Z',
      }),
    });

    reload('http://one');
    store().setClaudeQuota({ 'c.json': CLAUDE_CONFIG.buildLoadingState() });
    store().setClaudeQuota({ 'c.json': CLAUDE_CONFIG.buildErrorState('Rate limited', 429) });

    expect(store().claudeQuota['c.json']).toMatchObject({
      status: 'error',
      stale: true,
      windows,
      observedAt: '2026-01-01T00:00:00Z',
    });
  });

  test('clearing every cache mid-session erases the history and keeps recording', () => {
    store().restoreQuotaHistory('http://one');
    store().setCodexQuota({ 'a.json': codexSuccess() });
    store().clearQuotaCache();
    reload('http://one');
    expect(store().codexQuota).toEqual({});

    store().setCodexQuota({ 'b.json': codexSuccess() });
    reload('http://one');
    expect(Object.keys(store().codexQuota)).toEqual(['b.json']);
  });

  test('a validation link belongs only to the failure that reported it', () => {
    store().setAntigravityQuota({
      'g.json': ANTIGRAVITY_CONFIG.buildSuccessState({ groups: [] } as never),
    });
    store().setAntigravityQuota({
      'g.json': { status: 'error', groups: [], validation: { url: 'https://example.com' } },
    });
    expect(store().antigravityQuota['g.json'].validation?.url).toBe('https://example.com');
    store().setAntigravityQuota({ 'g.json': ANTIGRAVITY_CONFIG.buildErrorState('Rate limited') });
    expect(store().antigravityQuota['g.json'].validation).toBeUndefined();
  });
});
