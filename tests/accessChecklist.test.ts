import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import '../src/i18n/index';
import i18n from '../src/i18n';
import { CapabilityChecklist } from '../src/features/access/components/CapabilityChecklist';
import type { OAuthCapabilityCatalogue } from '../src/types/oauthCapabilities';

const catalogue: OAuthCapabilityCatalogue = {
  capabilities: [
    {
      id: 'claude.cloud.sessions.list',
      provider: 'claude',
      summary: 'List sessions',
      access: 'read',
    },
    {
      id: 'claude.cloud.sessions.delete',
      provider: 'claude',
      summary: 'Delete sessions',
      access: 'destructive',
    },
    { id: 'codex.account.usage', provider: 'codex', summary: 'Codex usage', access: 'read' },
  ],
  patterns: [
    { prefix: 'claude.connectors', provider: 'claude', summary: 'Connectors', access: 'write' },
  ],
  accounts: [],
};

const render = (granted: string[]) =>
  renderToStaticMarkup(
    createElement(CapabilityChecklist, {
      provider: 'claude',
      catalogue,
      granted,
      onChange: () => undefined,
    })
  );

describe('the capability checklist', () => {
  test('offers only the alias provider capabilities, each with its access level', async () => {
    await i18n.changeLanguage('en');
    const html = render([]);
    expect(html).toContain('claude.cloud.sessions.list: List sessions');
    expect(html).toContain('claude.cloud.sessions.delete: Delete sessions');
    expect(html).not.toContain('codex.account.usage');
    expect(html).toContain('destructive');
  });

  test('ticks what is granted and lists pattern members and unknown names as removable chips', async () => {
    await i18n.changeLanguage('en');
    const html = render([
      'claude.cloud.sessions.list',
      'claude.connectors/abc/list_labels',
      'claude.cloud.sesions.read',
    ]);
    expect(html.match(/checked=""/g)?.length).toBe(1);
    expect(html).toContain('claude.connectors/abc/list_labels');
    expect(html).toContain('claude.cloud.sesions.read');
  });

  test('shows the pattern form for a provider with patterns, and not for one without', async () => {
    await i18n.changeLanguage('en');
    expect(render([])).toContain('claude.connectors/&lt;connector id&gt;/&lt;tool&gt;');
    const codex = renderToStaticMarkup(
      createElement(CapabilityChecklist, {
        provider: 'codex',
        catalogue,
        granted: [],
        onChange: () => undefined,
      })
    );
    expect(codex).not.toContain('claude.connectors');
  });
});
