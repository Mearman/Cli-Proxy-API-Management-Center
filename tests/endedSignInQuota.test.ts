import { expect, spyOn, test } from 'bun:test';
import type { TFunction } from 'i18next';
import { apiCallApi } from '@/services/api';
import { normalizeCredentialRecovery } from '@/services/api/credentialRecovery';
import { QUOTA_ADAPTERS } from '@/features/quota/providers';

const t = ((key: string) => key) as unknown as TFunction;
const file = (renewal: string) => ({
  name: 'fixture.json',
  type: 'claude',
  authIndex: '7',
  recovery: normalizeCredentialRecovery({ requires_sign_in: true, renewal_state: renewal }),
});

test('an ended sign-in is named as the reason and the provider is not asked', async () => {
  const request = spyOn(apiCallApi, 'request').mockRejectedValue(new Error('asked'));
  try {
    await expect(
      QUOTA_ADAPTERS.claude.fetchQuota(file('expired_sign_in_required'), t)
    ).rejects.toThrow('recovery.expired_sign_in_required');
    expect(request).not.toHaveBeenCalled();
    // The access token still works until it expires, so the usage read is still worth making.
    await expect(QUOTA_ADAPTERS.claude.fetchQuota(file('sign_in_required'), t)).rejects.toThrow(
      'asked'
    );
  } finally {
    request.mockRestore();
  }
});

test('the end of the sign-in is read from the credential', () => {
  expect(normalizeCredentialRecovery({ sign_in_expires_at: '2030-01-02T03:04:05Z' })?.endsAt).toBe(
    '2030-01-02T03:04:05Z'
  );
});
