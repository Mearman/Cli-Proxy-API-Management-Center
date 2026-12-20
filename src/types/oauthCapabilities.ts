/** What a client can be granted, and the stored credentials an account alias can pin. */

export type OAuthCapabilityAccess = 'read' | 'write' | 'destructive';

export interface OAuthCapability {
  id: string;
  provider: string;
  summary: string;
  access: OAuthCapabilityAccess;
}

/** A family of grants named at run time, such as one tool of one connector. */
export interface OAuthCapabilityPattern {
  prefix: string;
  provider: string;
  summary: string;
  access: OAuthCapabilityAccess;
}

/** A stored credential with the identity that an alias must repeat. Never carries the credential. */
export interface OAuthStoredAccount {
  credentialId: string;
  provider: string;
  label: string;
  subject: string;
  organization: string;
  disabled: boolean;
}

export interface OAuthCapabilityCatalogue {
  capabilities: OAuthCapability[];
  patterns: OAuthCapabilityPattern[];
  accounts: OAuthStoredAccount[];
}
