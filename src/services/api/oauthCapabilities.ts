/** The capability catalogue and stored OAuth identities that the access page edits against. */

import { apiClient } from './client';
import type {
  OAuthCapability,
  OAuthCapabilityAccess,
  OAuthCapabilityCatalogue,
  OAuthCapabilityPattern,
  OAuthStoredAccount,
} from '@/types/oauthCapabilities';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function field(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  if (typeof value !== 'string')
    throw new Error(`OAuth capabilities response has no string ${key}`);
  return value;
}

function accessOf(source: Record<string, unknown>): OAuthCapabilityAccess {
  const access = source.access;
  if (access === 'read' || access === 'write' || access === 'destructive') return access;
  throw new Error('OAuth capabilities response has an unknown access level');
}

function list(response: Record<string, unknown>, key: string): Record<string, unknown>[] {
  const value = response[key];
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`OAuth capabilities response has no ${key} list`);
  }
  return value;
}

/** Reads the proxy's answer; the proxy's snake_case field names stop here. */
export function normalizeOAuthCapabilities(response: unknown): OAuthCapabilityCatalogue {
  if (!isRecord(response)) throw new Error('OAuth capabilities response is not an object');
  const capabilities: OAuthCapability[] = list(response, 'capabilities').map((item) => ({
    id: field(item, 'id'),
    provider: field(item, 'provider'),
    summary: field(item, 'summary'),
    access: accessOf(item),
  }));
  const patterns: OAuthCapabilityPattern[] = list(response, 'patterns').map((item) => ({
    prefix: field(item, 'prefix'),
    provider: field(item, 'provider'),
    summary: field(item, 'summary'),
    access: accessOf(item),
  }));
  const accounts: OAuthStoredAccount[] = list(response, 'accounts').map((item) => ({
    credentialId: field(item, 'credential_id'),
    provider: field(item, 'provider'),
    label: typeof item.label === 'string' ? item.label : '',
    subject: field(item, 'subject'),
    organization: field(item, 'organization'),
    disabled: item.disabled === true,
  }));
  return { capabilities, patterns, accounts };
}

/** The proxy predates the catalogue endpoint, so nothing can be offered or checked. */
export class OAuthCapabilitiesUnsupportedError extends Error {
  constructor() {
    super('This proxy does not provide the OAuth capability catalogue');
    this.name = 'OAuthCapabilitiesUnsupportedError';
  }
}

const isNotFound = (error: unknown): boolean =>
  error !== null && typeof error === 'object' && 'status' in error && error.status === 404;

export const oauthCapabilitiesApi = {
  async get(): Promise<OAuthCapabilityCatalogue> {
    try {
      return normalizeOAuthCapabilities(await apiClient.get<unknown>('/oauth-capabilities'));
    } catch (error: unknown) {
      if (isNotFound(error)) throw new OAuthCapabilitiesUnsupportedError();
      throw error;
    }
  },
};
