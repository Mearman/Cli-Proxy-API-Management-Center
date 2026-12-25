import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RemoteMcpAccounts } from '@/features/oauth/components/RemoteMcpAccounts';
import '@/i18n';
import { normalizeRemoteMcpOverview } from '@/services/api/remoteMcp';

const response = {
  sign_in: [
    {
      oauth: 'google',
      servers: ['chat', 'gmail'],
      account_dependent: { chat: 'needs a Workspace account' },
      ready: false,
      variables: ['CLIENT_ID'],
    },
  ],
  accounts: [
    {
      credential_id: 'mcp-google-a.json',
      oauth: 'google',
      email: 'a@example.com',
      disabled: false,
      servers: ['gmail'],
      not_consented: ['drive'],
    },
  ],
};

describe('remote MCP accounts', () => {
  test('reads the proxy answer and refuses a malformed one', () => {
    const overview = normalizeRemoteMcpOverview(response);
    expect(overview.accounts[0].credentialId).toBe('mcp-google-a.json');
    expect(overview.accounts[0].notConsented).toEqual(['drive']);
    expect(() => normalizeRemoteMcpOverview({ sign_in: [] })).toThrow('accounts');
  });

  test('lists each account with its checks and blocks sign-in without the OAuth client', () => {
    const html = renderToStaticMarkup(
      createElement(RemoteMcpAccounts, {
        overview: normalizeRemoteMcpOverview(response),
        checks: { 'mcp-google-a.json': [{ server: 'gmail', result: 'ok (called list_labels)' }] },
        checking: [],
        excluded: { google: ['chat'] },
        onToggle: () => {},
        onSignIn: () => {},
        onCheck: () => {},
      })
    );
    expect(html).toContain('a@example.com');
    expect(html).toContain('ok (called list_labels)');
    expect(html).toContain('CLIENT_ID');
    expect(html).toContain('disabled=""');
    expect(html).toContain('needs a Workspace account');
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });
});
