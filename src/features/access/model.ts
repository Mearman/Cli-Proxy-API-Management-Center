/**
 * The access configuration: which stored OAuth credential each account alias pins, and which
 * capabilities each client key holds on each alias.
 *
 * Everything here edits the parsed YAML document and leaves every other key, comment and
 * document in the file alone. Nothing here talks to the network.
 */

import { isMap, isScalar, isSeq, type YAMLMap, type YAMLSeq } from 'yaml';
import {
  parseConfigDocument,
  serializeConfigHead,
  splitConfigStream,
} from '@/services/api/configYaml';
import type { OAuthCapability, OAuthCapabilityCatalogue } from '@/types/oauthCapabilities';

// The proxy's v8 layout keeps both keys under access:, beside the client keys. The management API
// always hands the page that layout, whatever layout the file on disk was written in.
const ACCOUNTS_PATH = ['access', 'oauth-capability-accounts'];
const GRANTS_PATH = ['access', 'oauth-capability-grants'];

type ConfigDocument = ReturnType<typeof parseConfigDocument>;

export interface AccessDocument {
  doc: ConfigDocument;
  /** The first document of the stream as read, which keeps its byte-order mark. */
  first: string;
  /** Later documents of the stream, written back untouched. */
  tail: string;
}

export interface AccessAccount {
  alias: string;
  provider: string;
  credentialId: string;
  subject: string;
  organization: string;
}

export interface AccessState {
  accounts: AccessAccount[];
  /** Capabilities by client key, then by account alias, merged across duplicate entries. */
  grants: Record<string, Record<string, string[]>>;
}

export function openAccessDocument(source: string): AccessDocument {
  const { first, tail } = splitConfigStream(source);
  const doc = parseConfigDocument(first);
  if (doc.errors.length) throw new Error(`Invalid configuration YAML: ${doc.errors[0].message}`);
  return { doc, first, tail };
}

export function serializeAccessDocument(draft: AccessDocument): string {
  return serializeConfigHead(draft.doc, draft.first) + draft.tail;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A map key is a scalar node when parsed and a plain value when added with `set`. */
const keyText = (key: unknown): string => text(isScalar(key) ? key.value : key);

function mapAt(doc: ConfigDocument, path: string[]): YAMLMap | null {
  const node = doc.getIn(path, true);
  return isMap(node) ? node : null;
}

function seqAt(doc: ConfigDocument, path: string[]): YAMLSeq | null {
  const node = doc.getIn(path, true);
  return isSeq(node) ? node : null;
}

function stringItems(seq: YAMLSeq | null): string[] {
  if (!seq) return [];
  const items: string[] = [];
  for (const item of seq.items) {
    const value = isScalar(item) ? item.value : null;
    if (typeof value === 'string') items.push(value);
  }
  return items;
}

/** The client keys the proxy accepts, from the current layout and the legacy top-level list. */
export function readClientKeys(draft: AccessDocument): string[] {
  const keys = stringItems(seqAt(draft.doc, ['access', 'api-keys']));
  return keys.length ? keys : stringItems(seqAt(draft.doc, ['api-keys']));
}

function grantEntries(doc: ConfigDocument): YAMLMap[] {
  const seq = seqAt(doc, GRANTS_PATH);
  return seq ? seq.items.filter((item): item is YAMLMap => isMap(item)) : [];
}

function entryClient(entry: YAMLMap): string {
  return text(entry.get('client-key'));
}

function entryAccounts(entry: YAMLMap): YAMLMap | null {
  const accounts = entry.get('accounts', true);
  return isMap(accounts) ? accounts : null;
}

export function readAccessState(draft: AccessDocument): AccessState {
  const accounts: AccessAccount[] = [];
  const configured = mapAt(draft.doc, ACCOUNTS_PATH);
  for (const pair of configured?.items ?? []) {
    const alias = keyText(pair.key);
    if (!alias || !isMap(pair.value)) continue;
    accounts.push({
      alias,
      provider: text(pair.value.get('provider')),
      credentialId: text(pair.value.get('credential-id')),
      subject: text(pair.value.get('subject')),
      organization: text(pair.value.get('organization')),
    });
  }
  const grants: AccessState['grants'] = {};
  for (const entry of grantEntries(draft.doc)) {
    const client = entryClient(entry);
    if (!client) continue;
    for (const pair of entryAccounts(entry)?.items ?? []) {
      const alias = keyText(pair.key);
      if (!alias) continue;
      const merged = ((grants[client] ??= {})[alias] ??= []);
      for (const capability of stringItems(isSeq(pair.value) ? pair.value : null)) {
        if (!merged.includes(capability)) merged.push(capability);
      }
    }
  }
  return { accounts, grants };
}

function ensureMap(doc: ConfigDocument, path: string[]): YAMLMap {
  const existing = mapAt(doc, path);
  if (existing) return existing;
  doc.setIn(path, doc.createNode({}));
  return doc.getIn(path, true) as YAMLMap;
}

function ensureGrantSeq(doc: ConfigDocument): YAMLSeq {
  const existing = seqAt(doc, GRANTS_PATH);
  if (existing) return existing;
  ensureMap(doc, GRANTS_PATH.slice(0, -1));
  doc.setIn(GRANTS_PATH, doc.createNode([]));
  return doc.getIn(GRANTS_PATH, true) as YAMLSeq;
}

/** Removes the empty access: block that deleting the last key may leave behind. */
function pruneAccess(doc: ConfigDocument): void {
  const access = mapAt(doc, ['access']);
  if (access && access.items.length === 0) doc.delete('access');
}

/** Drops grant entries left without an alias, then the whole list when it is empty. */
function pruneGrants(doc: ConfigDocument): void {
  const seq = seqAt(doc, GRANTS_PATH);
  if (!seq) return;
  seq.items = seq.items.filter((item) => {
    if (!isMap(item)) return true;
    const accounts = entryAccounts(item);
    return Boolean(entryClient(item)) && accounts !== null && accounts.items.length > 0;
  });
  if (seq.items.length === 0) {
    doc.deleteIn(GRANTS_PATH);
    pruneAccess(doc);
  }
}

function pruneAccounts(doc: ConfigDocument): void {
  const accounts = mapAt(doc, ACCOUNTS_PATH);
  if (accounts && accounts.items.length === 0) {
    doc.deleteIn(ACCOUNTS_PATH);
    pruneAccess(doc);
  }
}

export function setAccount(draft: AccessDocument, account: AccessAccount): void {
  const accounts = ensureMap(draft.doc, ACCOUNTS_PATH);
  const fields: Record<string, string> = {
    provider: account.provider,
    'credential-id': account.credentialId,
    subject: account.subject,
  };
  const existing = accounts.get(account.alias, true);
  if (isMap(existing)) {
    for (const [key, value] of Object.entries(fields)) existing.set(key, value);
    if (account.organization) existing.set('organization', account.organization);
    else existing.delete('organization');
    return;
  }
  if (account.organization) fields.organization = account.organization;
  accounts.set(account.alias, draft.doc.createNode(fields));
}

/** Removes the alias and every grant on it, since a grant on an unpinned alias grants nothing. */
export function removeAccount(draft: AccessDocument, alias: string): void {
  mapAt(draft.doc, ACCOUNTS_PATH)?.delete(alias);
  pruneAccounts(draft.doc);
  for (const entry of grantEntries(draft.doc)) entryAccounts(entry)?.delete(alias);
  pruneGrants(draft.doc);
}

/**
 * Sets exactly the capabilities a client holds on one alias. An empty list withdraws the alias
 * from the client. Duplicate entries for the client are folded into the first.
 */
export function setCapabilities(
  draft: AccessDocument,
  clientKey: string,
  alias: string,
  capabilities: readonly string[]
): void {
  const { doc } = draft;
  const entries = grantEntries(doc).filter((entry) => entryClient(entry) === clientKey);
  const [target, ...duplicates] = entries;
  for (const duplicate of duplicates) entryAccounts(duplicate)?.delete(alias);
  const wanted = [...new Set(capabilities)].sort();
  if (wanted.length === 0) {
    if (target) entryAccounts(target)?.delete(alias);
  } else if (target) {
    let accounts = entryAccounts(target);
    if (!accounts) {
      target.set('accounts', doc.createNode({}));
      accounts = entryAccounts(target);
    }
    accounts?.set(alias, doc.createNode(wanted));
  } else {
    ensureGrantSeq(doc).add(
      doc.createNode({ 'client-key': clientKey, accounts: { [alias]: wanted } })
    );
  }
  pruneGrants(doc);
}

export function removeClient(draft: AccessDocument, clientKey: string): void {
  const seq = seqAt(draft.doc, GRANTS_PATH);
  if (seq) {
    seq.items = seq.items.filter((item) => !(isMap(item) && entryClient(item) === clientKey));
  }
  pruneGrants(draft.doc);
}

export type AccessProblemKind =
  | 'unknown-capability'
  | 'provider-mismatch'
  | 'unpinned-alias'
  | 'unknown-client'
  | 'credential-missing'
  | 'credential-disabled'
  | 'identity-mismatch';

export interface AccessProblem {
  kind: AccessProblemKind;
  /** The capability, alias or client key the problem is about. */
  subject: string;
  client?: string;
  alias?: string;
}

const inPattern = (capability: string, prefix: string) =>
  capability === prefix || capability.startsWith(`${prefix}/`);

/**
 * What the proxy would silently ignore: it treats a name it does not know, an alias it cannot
 * match to a stored credential and a client key it does not accept as granting nothing.
 */
export function accessProblems(
  state: AccessState,
  clientKeys: readonly string[],
  catalogue: OAuthCapabilityCatalogue
): AccessProblem[] {
  const problems: AccessProblem[] = [];
  const known = new Set(catalogue.capabilities.map((capability) => capability.id));
  const providerOf = new Map(state.accounts.map((account) => [account.alias, account.provider]));
  for (const account of state.accounts) {
    const stored = catalogue.accounts.find(
      (candidate) =>
        candidate.credentialId === account.credentialId && candidate.provider === account.provider
    );
    if (!stored)
      problems.push({ kind: 'credential-missing', subject: account.alias, alias: account.alias });
    else if (stored.disabled)
      problems.push({ kind: 'credential-disabled', subject: account.alias, alias: account.alias });
    else if (stored.subject !== account.subject || stored.organization !== account.organization)
      problems.push({ kind: 'identity-mismatch', subject: account.alias, alias: account.alias });
  }
  for (const [client, aliases] of Object.entries(state.grants)) {
    if (!clientKeys.includes(client))
      problems.push({ kind: 'unknown-client', subject: client, client });
    for (const [alias, capabilities] of Object.entries(aliases)) {
      const provider = providerOf.get(alias);
      if (provider === undefined)
        problems.push({ kind: 'unpinned-alias', subject: alias, client, alias });
      for (const capability of capabilities) {
        const listed =
          known.has(capability) ||
          catalogue.patterns.some((pattern) => inPattern(capability, pattern.prefix));
        if (!listed) {
          problems.push({ kind: 'unknown-capability', subject: capability, client, alias });
        } else if (provider !== undefined && capability.split('.')[0] !== provider) {
          problems.push({ kind: 'provider-mismatch', subject: capability, client, alias });
        }
      }
    }
  }
  return problems;
}

export type AccessChange =
  | { kind: 'account-added' | 'account-removed' | 'account-changed'; alias: string }
  | { kind: 'granted' | 'withdrawn'; client: string; alias: string; capability: string };

export function describeAccessChanges(before: AccessState, after: AccessState): AccessChange[] {
  const changes: AccessChange[] = [];
  const byAlias = (accounts: AccessAccount[]) => new Map(accounts.map((a) => [a.alias, a]));
  const was = byAlias(before.accounts);
  const now = byAlias(after.accounts);
  for (const alias of now.keys())
    if (!was.has(alias)) changes.push({ kind: 'account-added', alias });
  for (const alias of was.keys())
    if (!now.has(alias)) changes.push({ kind: 'account-removed', alias });
  for (const [alias, account] of now) {
    const previous = was.get(alias);
    if (previous && JSON.stringify(previous) !== JSON.stringify(account)) {
      changes.push({ kind: 'account-changed', alias });
    }
  }
  const clients = [
    ...new Set([...Object.keys(before.grants), ...Object.keys(after.grants)]),
  ].sort();
  for (const client of clients) {
    const aliases = [
      ...new Set([
        ...Object.keys(before.grants[client] ?? {}),
        ...Object.keys(after.grants[client] ?? {}),
      ]),
    ].sort();
    for (const alias of aliases) {
      const old = new Set(before.grants[client]?.[alias] ?? []);
      const next = new Set(after.grants[client]?.[alias] ?? []);
      for (const capability of [...next].sort()) {
        if (!old.has(capability)) changes.push({ kind: 'granted', client, alias, capability });
      }
      for (const capability of [...old].sort()) {
        if (!next.has(capability)) changes.push({ kind: 'withdrawn', client, alias, capability });
      }
    }
  }
  return changes;
}

export interface CapabilityFamily {
  provider: string;
  name: string;
  capabilities: OAuthCapability[];
}

/** Groups by provider and the part of the name before its last segment, in catalogue order. */
export function capabilityFamilies(capabilities: readonly OAuthCapability[]): CapabilityFamily[] {
  const families = new Map<string, CapabilityFamily>();
  for (const capability of capabilities) {
    const segments = capability.id.split('.').slice(1);
    const name = segments.length > 1 ? segments.slice(0, -1).join('.') : (segments[0] ?? '');
    const key = `${capability.provider}/${name}`;
    const family = families.get(key) ?? { provider: capability.provider, name, capabilities: [] };
    family.capabilities.push(capability);
    families.set(key, family);
  }
  return [...families.values()];
}
