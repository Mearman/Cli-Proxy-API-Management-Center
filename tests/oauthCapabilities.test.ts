import { describe, expect, test } from 'bun:test';
import { normalizeOAuthCapabilities } from '../src/services/api/oauthCapabilities';

const RESPONSE = {
  capabilities: [
    { id: 'claude.cloud.sessions.list', provider: 'claude', summary: 'List', access: 'read' },
  ],
  patterns: [{ prefix: 'claude.connectors', provider: 'claude', summary: 'Connectors', access: 'write' }],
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
    const response = { ...RESPONSE, capabilities: [{ ...RESPONSE.capabilities[0], access: 'admin' }] };
    expect(() => normalizeOAuthCapabilities(response)).toThrow('unknown access level');
  });

  test('a missing list is an error', () => {
    expect(() => normalizeOAuthCapabilities({ ...RESPONSE, accounts: null })).toThrow('no accounts list');
    expect(() => normalizeOAuthCapabilities('nope')).toThrow('not an object');
  });
});
