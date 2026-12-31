import { beforeAll, expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { CLAUDE_CONFIG } from '@/features/quota/providers/claude/data';
import { useQuotaStore } from '@/stores/useQuotaStore';
import { QUOTA_CLASS_KEYS } from '@/features/quota/types';
import type { AuthFileItem } from '@/types';

// Bun does not compile SCSS modules, and QuotaCard validates its class names on import.
const classNames = Object.fromEntries(QUOTA_CLASS_KEYS.map((key) => [key, key]));
mock.module('@/features/quota/components/QuotaBody.module.scss', () => ({ default: classNames }));
const { QuotaCard } = await import('@/features/quota/components/QuotaCard');

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

test('a rate-limited card still shows the last usage, reset time and when it was read', () => {
  const store = useQuotaStore.getState();
  store.setClaudeQuota({
    'c.json': CLAUDE_CONFIG.buildSuccessState({
      windows: [{ id: 'five-hour', label: '5h limit', usedPercent: 40, resetLabel: '04-05 06:07' }],
      dollarWindows: [],
      observedAt: '2026-01-01T00:00:00Z',
    }),
  });
  store.setClaudeQuota({ 'c.json': CLAUDE_CONFIG.buildErrorState('Rate limited', 429) });
  const file = { name: 'c.json', type: 'claude' } as AuthFileItem;

  const markup = renderToStaticMarkup(
    createElement(QuotaCard, {
      entry: { type: 'claude', file },
      quota: useQuotaStore.getState().claudeQuota['c.json'],
      resolvedTheme: 'light',
      canRefresh: true,
      resetting: false,
      glance: false,
      onRefresh: () => {},
      onReset: () => {},
    } as unknown as Parameters<typeof QuotaCard>[0])
  );

  expect(markup).toContain('Rate limited');
  expect(markup).toContain('Showing last successful check:');
  expect(markup).toContain('5h limit');
  expect(markup).toContain('04-05 06:07');
});
