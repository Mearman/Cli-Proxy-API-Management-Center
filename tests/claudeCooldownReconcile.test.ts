import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import type { TFunction } from 'i18next';
import { CLAUDE_CONFIG } from '@/features/quota/providers/claude/data';
import { apiCallApi } from '@/services/api/apiCall';
import { authFilesApi } from '@/services/api/authFiles';
import fixture from './fixtures/claude-oauth-usage.json';

const file = { name: 'claude-fixture.json', type: 'claude', authIndex: 'synthetic-index' };
const t = ((key: string) => key) as unknown as TFunction;
const spies: { mockRestore: () => void }[] = [];

afterEach(() => spies.splice(0).forEach((spy) => spy.mockRestore()));

const stubUsage = (header: Record<string, string[]> = {}) =>
  spies.push(
    spyOn(apiCallApi, 'request').mockResolvedValue({
      statusCode: 200,
      header,
      body: fixture,
      bodyText: JSON.stringify(fixture),
    })
  );

describe('Claude quota refresh', () => {
  test('asks the server to reconcile the cooldown of the refreshed credential', async () => {
    stubUsage();
    const reconcile = spyOn(authFilesApi, 'reconcileCooldown').mockResolvedValue({ cleared: true });
    spies.push(reconcile);
    await CLAUDE_CONFIG.fetchQuota(file, t);
    expect(reconcile).toHaveBeenCalledWith('synthetic-index');
  });

  test('keeps the shared observation time and skips reconciliation while throttled', async () => {
    const observedAt = '2026-12-31T19:42:16.000Z';
    const retryAt = '2027-01-01T18:45:00.000Z';
    stubUsage({
      'X-Cpa-Quota-Observed-At': [observedAt],
      'X-Cpa-Quota-Retry-At': [retryAt],
      'X-Cpa-Quota-Stale': ['true'],
    });
    const reconcile = spyOn(authFilesApi, 'reconcileCooldown').mockResolvedValue({ cleared: false });
    spies.push(reconcile);
    const data = await CLAUDE_CONFIG.fetchQuota(file, t);
    const state = CLAUDE_CONFIG.buildSuccessState(data);
    expect(state.observedAt).toBe(observedAt);
    expect(state.retryAt).toBe(retryAt);
    expect(state.stale).toBe(true);
    expect(reconcile).not.toHaveBeenCalled();
  });

  test('still shows usage when the server cannot reconcile', async () => {
    stubUsage();
    spies.push(spyOn(authFilesApi, 'reconcileCooldown').mockRejectedValue(new Error('not found')));
    const data = await CLAUDE_CONFIG.fetchQuota(file, t);
    expect(data.windows.length).toBeGreaterThan(0);
  });
});
