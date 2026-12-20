import { describe, expect, test } from 'bun:test';
import { normalizeOAuthCapabilities } from '../src/services/api/oauthCapabilities';

const RESPONSE = {
  capabilities: [
    { id: 'claude.cloud.sessions.list', provider: 'claude', summary: 'List', access: 'read' },
  ],
  patterns: [
    { prefix: 'claude.connectors', provider: 'claude', summary: 'Connectors', access: 'write' },
  ],
  accounts: [
    {
      credential_id: 'claude-a',
      provider: 'claude',
      label: 'Max',
      subject: 'acc',
      organization: 'org',
      disabled: false,
    },
  ],
};

describe('reading the capability catalogue', () => {
  test('maps the proxy fields', () => {
    expect(normalizeOAuthCapabilities(RESPONSE).accounts[0]).toEqual({
      credentialId: 'claude-a',
      provider: 'claude',
      label: 'Max',
      subject: 'acc',
      organization: 'org',
      disabled: false,
    });
  });

  test('an unknown access level is an error, never a quiet downgrade', () => {
    const response = {
      ...RESPONSE,
      capabilities: [{ ...RESPONSE.capabilities[0], access: 'admin' }],
    };
    expect(() => normalizeOAuthCapabilities(response)).toThrow('unknown access level');
  });

  test('a missing list is an error', () => {
    expect(() => normalizeOAuthCapabilities({ ...RESPONSE, accounts: null })).toThrow(
      'no accounts list'
    );
    expect(() => normalizeOAuthCapabilities('nope')).toThrow('not an object');
  });
});

describe('asking an older proxy', () => {
  test('a missing endpoint is reported as an unsupported proxy, other failures pass through', async () => {
    const { apiClient } = await import('../src/services/api/client');
    const { oauthCapabilitiesApi, OAuthCapabilitiesUnsupportedError } =
      await import('../src/services/api/oauthCapabilities');
    const original = apiClient.get;
    try {
      apiClient.get = (async () => {
        throw Object.assign(new Error('not found'), { status: 404 });
      }) as typeof apiClient.get;
      await expect(oauthCapabilitiesApi.get()).rejects.toBeInstanceOf(
        OAuthCapabilitiesUnsupportedError
      );
      apiClient.get = (async () => {
        throw Object.assign(new Error('boom'), { status: 500 });
      }) as typeof apiClient.get;
      await expect(oauthCapabilitiesApi.get()).rejects.toThrow('boom');
    } finally {
      apiClient.get = original;
    }
  });
});
