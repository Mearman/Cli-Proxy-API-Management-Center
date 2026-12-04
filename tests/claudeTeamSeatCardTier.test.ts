import { describe, expect, test } from 'bun:test';
import { resolveClaudeCardTier } from '@/features/quota/cardTier';

describe('Claude Team seat card tier', () => {
  test.each([
    ['plan_team', 'standard'],
    ['plan_team_standard', 'standard'],
    ['plan_team_premium', 'premium'],
  ] as const)('%s uses the %s card', (planType, expected) => {
    expect(resolveClaudeCardTier(planType)).toBe(expected);
  });
});
