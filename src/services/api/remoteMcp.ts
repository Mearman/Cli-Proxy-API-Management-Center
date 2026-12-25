/** Remote MCP accounts: what the proxy can sign in to, the accounts it holds and their server checks. */

import { apiClient } from './client';

export interface RemoteMcpSignInServer {
  oauth: string;
  servers: string[];
  /** For some servers, what about an account decides whether it can consent. */
  accountDependent: Record<string, string>;
  /** Whether the running proxy holds the OAuth client, read from the listed environment variables. */
  ready: boolean;
  variables: string[];
}

export interface RemoteMcpAccount {
  credentialId: string;
  oauth: string;
  email: string;
  disabled: boolean;
  servers: string[];
  notConsented: string[];
}

export interface RemoteMcpOverview {
  signIn: RemoteMcpSignInServer[];
  accounts: RemoteMcpAccount[];
}

export interface RemoteMcpConsent {
  url: string;
  state: string;
  warnings: string[];
}

export interface RemoteMcpServerCheck {
  server: string;
  result: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Remote MCP response is not an object');
  return value;
}

function text(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  if (typeof value !== 'string') throw new Error(`Remote MCP response has no string ${key}`);
  return value;
}

function items(source: Record<string, unknown>, key: string): unknown[] {
  const value = source[key];
  if (!Array.isArray(value)) throw new Error(`Remote MCP response has no ${key} list`);
  return value;
}

const texts = (source: Record<string, unknown>, key: string): string[] =>
  items(source, key).map((value) => {
    if (typeof value !== 'string') throw new Error(`Remote MCP response has a bad ${key} entry`);
    return value;
  });

/** Reads the proxy's answer; the proxy's snake_case field names stop here. */
export function normalizeRemoteMcpOverview(response: unknown): RemoteMcpOverview {
  const body = record(response);
  return {
    signIn: items(body, 'sign_in').map((entry) => {
      const item = record(entry);
      return {
        oauth: text(item, 'oauth'),
        servers: texts(item, 'servers'),
        accountDependent: Object.fromEntries(
          Object.entries(record(item.account_dependent)).map(([name, note]) => [name, String(note)])
        ),
        ready: item.ready === true,
        variables: texts(item, 'variables'),
      };
    }),
    accounts: items(body, 'accounts').map((entry) => {
      const item = record(entry);
      return {
        credentialId: text(item, 'credential_id'),
        oauth: text(item, 'oauth'),
        email: text(item, 'email'),
        disabled: item.disabled === true,
        servers: texts(item, 'servers'),
        notConsented: texts(item, 'not_consented'),
      };
    }),
  };
}

const isNotFound = (error: unknown): boolean =>
  isRecord(error) && 'status' in error && error.status === 404;

export const remoteMcpApi = {
  /** Null from a proxy that predates remote MCP sign-in over the management API. */
  async overview(signal?: AbortSignal): Promise<RemoteMcpOverview | null> {
    try {
      return normalizeRemoteMcpOverview(
        await apiClient.get<unknown>('/remote-mcp/accounts', signal ? { signal } : undefined)
      );
    } catch (error: unknown) {
      if (isNotFound(error)) return null;
      throw error;
    }
  },

  async signIn(oauth: string, servers: string[]): Promise<RemoteMcpConsent> {
    const body = record(await apiClient.post<unknown>('/remote-mcp/sign-in', { oauth, servers }));
    return { url: text(body, 'url'), state: text(body, 'state'), warnings: texts(body, 'warnings') };
  },

  async check(credentialId: string): Promise<RemoteMcpServerCheck[]> {
    const body = record(
      await apiClient.post<unknown>('/remote-mcp/accounts/check', undefined, {
        params: { credential_id: credentialId },
        // Every server is called in turn, which outlasts the client's ordinary timeout.
        timeout: 120_000,
      })
    );
    return items(body, 'servers').map((entry) => {
      const item = record(entry);
      return { server: text(item, 'server'), result: text(item, 'result') };
    });
  },

  /**
   * The pasted address is the callback URL, or the authorization server's error page, which carries no
   * state and never redirects back.
   */
  submitCallback: (state: string, pasted: string) =>
    apiClient.post(
      '/oauth/callback',
      /\/oauth\/error|invalid_scope/.test(pasted)
        ? { state, error: pasted }
        : { redirect_url: pasted }
    ),
};
