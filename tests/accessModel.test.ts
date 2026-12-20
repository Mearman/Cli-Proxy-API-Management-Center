import { describe, expect, test } from 'bun:test';
import {
  accessProblems,
  capabilityFamilies,
  describeAccessChanges,
  openAccessDocument,
  readAccessState,
  readClientKeys,
  removeAccount,
  removeClient,
  serializeAccessDocument,
  setAccount,
  setCapabilities,
} from '../src/features/access/model';
import type { OAuthCapabilityCatalogue } from '../src/types/oauthCapabilities';

const SOURCE = `# fleet config
port: 8317
access:
  api-keys:
    - key-ops
    - key-ci
  oauth-capability-accounts:
    work:
      provider: claude
      credential-id: claude-work # pinned by the installer
      subject: acc-work
      organization: org-work
  oauth-capability-grants:
    - client-key: key-ops
      accounts:
        work:
          - claude.cloud.sessions.list
          - claude.cloud.sessions.read
`;

const CATALOGUE: OAuthCapabilityCatalogue = {
  capabilities: [
    { id: 'claude.cloud.sessions.list', provider: 'claude', summary: 'List', access: 'read' },
    { id: 'claude.cloud.sessions.read', provider: 'claude', summary: 'Read', access: 'read' },
    {
      id: 'claude.cloud.sessions.delete',
      provider: 'claude',
      summary: 'Delete',
      access: 'destructive',
    },
    { id: 'claude.voice.transcribe', provider: 'claude', summary: 'Voice', access: 'write' },
    { id: 'codex.account.usage', provider: 'codex', summary: 'Usage', access: 'read' },
  ],
  patterns: [
    { prefix: 'claude.connectors', provider: 'claude', summary: 'Connectors', access: 'write' },
  ],
  accounts: [
    {
      credentialId: 'claude-work',
      provider: 'claude',
      label: 'Work',
      subject: 'acc-work',
      organization: 'org-work',
      disabled: false,
    },
  ],
};

const open = (source = SOURCE) => openAccessDocument(source);

describe('reading the access configuration', () => {
  test('reads accounts, grants and the configured client keys', () => {
    const draft = open();
    const state = readAccessState(draft);
    expect(state.accounts).toEqual([
      {
        alias: 'work',
        provider: 'claude',
        credentialId: 'claude-work',
        subject: 'acc-work',
        organization: 'org-work',
      },
    ]);
    expect(state.grants).toEqual({
      'key-ops': { work: ['claude.cloud.sessions.list', 'claude.cloud.sessions.read'] },
    });
    expect(readClientKeys(draft)).toEqual(['key-ops', 'key-ci']);
  });

  test('reads client keys from the legacy top-level list too', () => {
    expect(readClientKeys(open('api-keys:\n  - old-key\n'))).toEqual(['old-key']);
  });

  test('grants at the top level, the old layout, are not read: the management API never serves it', () => {
    expect(
      readAccessState(
        open('oauth-capability-grants:\n  - client-key: k\n    accounts: { a: [x] }\n')
      )
    ).toEqual({ accounts: [], grants: {} });
  });

  test('merges duplicate entries for one client the way the proxy does', () => {
    const state = readAccessState(
      open(`access:
  oauth-capability-grants:
    - client-key: k
      accounts: { a: [x.one] }
    - client-key: k
      accounts: { a: [x.two], b: [x.three] }
`)
    );
    expect(state.grants).toEqual({ k: { a: ['x.one', 'x.two'], b: ['x.three'] } });
  });

  test('an empty configuration has no accounts and no grants', () => {
    expect(readAccessState(open('port: 1\n'))).toEqual({ accounts: [], grants: {} });
  });
});

describe('editing keeps everything else in the file', () => {
  test('granting a capability keeps comments, order and unrelated keys', () => {
    const draft = open();
    setCapabilities(draft, 'key-ops', 'work', [
      'claude.cloud.sessions.read',
      'claude.cloud.sessions.list',
      'claude.cloud.sessions.delete',
    ]);
    const out = serializeAccessDocument(draft);
    expect(out.startsWith('# fleet config')).toBe(true);
    expect(out).toContain('# pinned by the installer');
    expect(out).toContain('port: 8317');
    expect(readAccessState(open(out)).grants['key-ops']?.work).toEqual([
      'claude.cloud.sessions.delete',
      'claude.cloud.sessions.list',
      'claude.cloud.sessions.read',
    ]);
  });

  test('a new client gets its own grant entry', () => {
    const draft = open();
    setCapabilities(draft, 'key-ci', 'work', ['claude.cloud.sessions.list']);
    expect(readAccessState(open(serializeAccessDocument(draft))).grants).toEqual({
      'key-ops': { work: ['claude.cloud.sessions.list', 'claude.cloud.sessions.read'] },
      'key-ci': { work: ['claude.cloud.sessions.list'] },
    });
  });

  test('granting nothing removes the alias, then the client, then the key', () => {
    const draft = open();
    setCapabilities(draft, 'key-ops', 'work', []);
    const out = serializeAccessDocument(draft);
    expect(out).not.toContain('oauth-capability-grants');
    expect(out).toContain('oauth-capability-accounts');
    expect(out).toContain('api-keys');
  });

  test('editing one client collapses its duplicate entries into one', () => {
    const draft = open(`access:
  oauth-capability-grants:
    - client-key: k
      accounts: { a: [x.one] }
    - client-key: k
      accounts: { a: [x.two] }
`);
    setCapabilities(draft, 'k', 'a', ['x.three']);
    expect(readAccessState(open(serializeAccessDocument(draft))).grants).toEqual({
      k: { a: ['x.three'] },
    });
    expect(serializeAccessDocument(draft).match(/client-key/g)?.length).toBe(1);
  });

  test('removing a client keeps the other clients', () => {
    const draft = open();
    setCapabilities(draft, 'key-ci', 'work', ['claude.cloud.sessions.list']);
    removeClient(draft, 'key-ops');
    expect(readAccessState(draft).grants).toEqual({
      'key-ci': { work: ['claude.cloud.sessions.list'] },
    });
  });

  test('adding an account creates the map and removing it prunes every grant', () => {
    const draft = open('port: 1\n');
    setAccount(draft, {
      alias: 'a',
      provider: 'codex',
      credentialId: 'codex-a',
      subject: 'a@example.com',
      organization: 'ws',
    });
    setCapabilities(draft, 'k', 'a', ['codex.account.usage']);
    expect(readAccessState(draft).accounts[0]?.alias).toBe('a');
    expect(serializeAccessDocument(draft)).toContain('access:\n  oauth-capability-accounts:');
    removeAccount(draft, 'a');
    expect(serializeAccessDocument(draft)).toBe('port: 1\n');
  });

  test('re-pinning an alias updates it in place and keeps its comment', () => {
    const draft = open();
    setAccount(draft, {
      alias: 'work',
      provider: 'claude',
      credentialId: 'claude-other',
      subject: 'acc-other',
      organization: 'org-other',
    });
    const out = serializeAccessDocument(draft);
    expect(out).toContain('claude-other');
    expect(out).toContain('# pinned by the installer');
    expect(readAccessState(draft).accounts).toHaveLength(1);
  });

  test('a document that does not parse is rejected', () => {
    expect(() => open('a: [unclosed')).toThrow();
  });
});

describe('problems the proxy would never report', () => {
  const problems = (source: string) =>
    accessProblems(readAccessState(open(source)), readClientKeys(open(source)), CATALOGUE).map(
      (problem) => `${problem.kind}:${problem.subject}`
    );
  const base = (grant: string) => `access:
  api-keys: [key-ops]
  oauth-capability-accounts:
    work:
      provider: claude
      credential-id: claude-work
      subject: acc-work
      organization: org-work
  oauth-capability-grants:
    - client-key: key-ops
      accounts:
        work: [${grant}]
`;

  test('a clean configuration has none', () => {
    expect(problems(base('claude.cloud.sessions.list'))).toEqual([]);
  });

  test('a misspelt capability is flagged because the proxy would silently grant nothing', () => {
    expect(problems(base('claude.cloud.sesions.list'))).toEqual([
      'unknown-capability:claude.cloud.sesions.list',
    ]);
  });

  test('a pattern grant is accepted, bare or with a member', () => {
    expect(problems(base('claude.connectors, claude.connectors/abc/list_labels'))).toEqual([]);
    expect(problems(base('claude.connectorsX'))).toEqual(['unknown-capability:claude.connectorsX']);
  });

  test('a capability of another provider on an alias is flagged', () => {
    expect(problems(base('codex.account.usage'))).toEqual([
      'provider-mismatch:codex.account.usage',
    ]);
  });

  test('a grant on an alias that is not pinned is flagged', () => {
    const source = base('claude.cloud.sessions.list').replace(
      '        work: [',
      '        ghost: ['
    );
    expect(problems(source)).toContain('unpinned-alias:ghost');
  });

  test('a client key that is not configured is flagged', () => {
    const source = base('claude.cloud.sessions.list').replace('[key-ops]', '[someone-else]');
    expect(problems(source)).toContain('unknown-client:key-ops');
  });

  test('an alias whose credential is missing, changed or disabled never matches', () => {
    const missing = base('claude.cloud.sessions.list').replace(
      'credential-id: claude-work',
      'credential-id: gone'
    );
    expect(problems(missing)).toContain('credential-missing:work');
    const changed = base('claude.cloud.sessions.list').replace(
      'subject: acc-work',
      'subject: acc-else'
    );
    expect(problems(changed)).toContain('identity-mismatch:work');
    const disabled = accessProblems(
      readAccessState(open(base('claude.cloud.sessions.list'))),
      ['key-ops'],
      { ...CATALOGUE, accounts: [{ ...CATALOGUE.accounts[0]!, disabled: true }] }
    );
    expect(disabled.map((problem) => problem.kind)).toContain('credential-disabled');
  });
});

describe('summarising a change', () => {
  test('lists what was granted, withdrawn, pinned and unpinned', () => {
    const before = readAccessState(open());
    const draft = open();
    setCapabilities(draft, 'key-ops', 'work', [
      'claude.cloud.sessions.list',
      'claude.voice.transcribe',
    ]);
    setAccount(draft, {
      alias: 'extra',
      provider: 'codex',
      credentialId: 'c',
      subject: 's',
      organization: 'o',
    });
    expect(describeAccessChanges(before, readAccessState(draft))).toEqual([
      { kind: 'account-added', alias: 'extra' },
      { kind: 'granted', client: 'key-ops', alias: 'work', capability: 'claude.voice.transcribe' },
      {
        kind: 'withdrawn',
        client: 'key-ops',
        alias: 'work',
        capability: 'claude.cloud.sessions.read',
      },
    ]);
  });

  test('no change is an empty list', () => {
    const state = readAccessState(open());
    expect(describeAccessChanges(state, readAccessState(open()))).toEqual([]);
  });
});

describe('grouping capabilities for display', () => {
  test('groups by provider and family, keeping the catalogue order', () => {
    const families = capabilityFamilies(CATALOGUE.capabilities);
    expect(families.map((family) => `${family.provider}/${family.name}`)).toEqual([
      'claude/cloud.sessions',
      'claude/voice',
      'codex/account',
    ]);
    expect(families[0]?.capabilities.map((capability) => capability.id)).toEqual([
      'claude.cloud.sessions.list',
      'claude.cloud.sessions.read',
      'claude.cloud.sessions.delete',
    ]);
  });
});
