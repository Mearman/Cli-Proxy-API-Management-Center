/**
 * Quota cache that survives route switches.
 */

import { create } from 'zustand';
import { optionalLocalStorage } from '@/services/storage/optionalLocalStorage';
import { getQuotaCacheFileName } from '@/utils/quota/identity';
import type {
  AntigravityQuotaState,
  ClaudeQuotaState,
  CodexCreditOverageEntry,
  CodexCreditOverageOperation,
  CodexQuotaState,
  DevinQuotaState,
  KimiQuotaState,
  CopilotQuotaState,
  GoogleUltraQuotaState,
  MetaQuotaState,
  PluginQuotaState,
  RetainedQuota,
  XaiQuotaState,
} from '@/types';

type QuotaUpdater<T> = T | ((prev: T) => T);

const QUOTA_MAP_KEYS = [
  'antigravityQuota',
  'claudeQuota',
  'codexQuota',
  'devinQuota',
  'kimiQuota',
  'copilotQuota',
  'googleUltraQuota',
  'metaQuota',
  'pluginQuota',
  'xaiQuota',
] as const;

type QuotaHistory = Partial<Pick<QuotaStoreState, (typeof QUOTA_MAP_KEYS)[number]>>;

type CachedQuota = RetainedQuota & {
  status: string;
  error?: string;
  errorStatus?: number;
  validation?: { url?: string };
};

const historyStorageKey = (scope: string) => `cli-proxy-quota-history:${scope}`;

const readQuotaHistory = (scope: string): QuotaHistory => {
  const raw = optionalLocalStorage.getItem(historyStorageKey(scope));
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    // Only this module writes the key, so an object has the shape it was saved with.
    return typeof parsed === 'object' && parsed !== null ? (parsed as QuotaHistory) : {};
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    optionalLocalStorage.removeItem(historyStorageKey(scope));
    return {};
  }
};

/** Only successful reads are saved; they restore as stale, without the later failure. */
const serialiseQuotaHistory = (state: QuotaStoreState): string =>
  JSON.stringify(
    Object.fromEntries(
      QUOTA_MAP_KEYS.map((key) => [
        key,
        Object.fromEntries(
          Object.entries<CachedQuota>(state[key])
            .filter(([, quota]) => quota.observedAt)
            .map(([name, quota]) => [
              name,
              {
                ...quota,
                status: 'success',
                stale: true,
                error: undefined,
                errorStatus: undefined,
                validation: undefined,
              },
            ])
        ),
      ])
    )
  );

/** A loading or failed read keeps the values of the last successful one. */
const retainQuota = <T extends CachedQuota>(
  previous: Record<string, T>,
  next: Record<string, T>
): Record<string, T> => {
  let retained = next;
  for (const [key, quota] of Object.entries(next)) {
    const last = previous[key];
    if (!last?.observedAt || quota === last || quota.observedAt) continue;
    if (quota.status !== 'loading' && quota.status !== 'error') continue;
    if (retained === next) retained = { ...next };
    retained[key] = {
      ...last,
      status: quota.status,
      error: quota.error,
      errorStatus: quota.errorStatus,
      // Belongs to the latest failure, so an earlier one must not linger.
      validation: quota.validation,
      stale: quota.status === 'error' || last.stale,
    };
  }
  return retained;
};

interface QuotaStoreState {
  cacheGeneration: number;
  fileGenerations: Record<string, number>;
  antigravityQuota: Record<string, AntigravityQuotaState>;
  claudeQuota: Record<string, ClaudeQuotaState>;
  codexQuota: Record<string, CodexQuotaState>;
  /**
   * Account-level, keyed by codexCreditOverageKey(). Survives per-file invalidation
   * because removing one credential does not change the account setting.
   */
  codexCreditOverage: Record<string, CodexCreditOverageEntry>;
  /** A quota refresh must not release a pending or ambiguous mutation; auth resets it. */
  codexCreditOverageOperations: Record<string, CodexCreditOverageOperation>;
  devinQuota: Record<string, DevinQuotaState>;
  kimiQuota: Record<string, KimiQuotaState>;
  copilotQuota: Record<string, CopilotQuotaState>;
  googleUltraQuota: Record<string, GoogleUltraQuotaState>;
  metaQuota: Record<string, MetaQuotaState>;
  pluginQuota: Record<string, PluginQuotaState>;
  xaiQuota: Record<string, XaiQuotaState>;
  setCodexCreditOverage: (key: string, entry: CodexCreditOverageEntry | undefined) => void;
  setCodexCreditOverageOperation: (
    accountId: string,
    operation: CodexCreditOverageOperation | undefined
  ) => void;
  clearCodexCreditOverageOperations: () => void;
  setAntigravityQuota: (updater: QuotaUpdater<Record<string, AntigravityQuotaState>>) => void;
  setClaudeQuota: (updater: QuotaUpdater<Record<string, ClaudeQuotaState>>) => void;
  setCodexQuota: (updater: QuotaUpdater<Record<string, CodexQuotaState>>) => void;
  setDevinQuota: (updater: QuotaUpdater<Record<string, DevinQuotaState>>) => void;
  setKimiQuota: (updater: QuotaUpdater<Record<string, KimiQuotaState>>) => void;
  setCopilotQuota: (updater: QuotaUpdater<Record<string, CopilotQuotaState>>) => void;
  setGoogleUltraQuota: (updater: QuotaUpdater<Record<string, GoogleUltraQuotaState>>) => void;
  setMetaQuota: (updater: QuotaUpdater<Record<string, MetaQuotaState>>) => void;
  setPluginQuota: (updater: QuotaUpdater<Record<string, PluginQuotaState>>) => void;
  setXaiQuota: (updater: QuotaUpdater<Record<string, XaiQuotaState>>) => void;
  clearQuotaCache: (names?: string[]) => void;
  /** Server whose history is being recorded; null while no session is bound. */
  historyScope: string | null;
  /** Stop recording, so a following clear keeps the saved history (login and logout). */
  detachQuotaHistory: () => void;
  /** Load `scope`'s last successful reads as stale entries, then keep them saved. */
  restoreQuotaHistory: (scope: string) => void;
}

const resolveUpdater = <T>(updater: QuotaUpdater<T>, prev: T): T => {
  if (typeof updater === 'function') {
    return (updater as (value: T) => T)(prev);
  }
  return updater;
};

export const useQuotaStore = create<QuotaStoreState>((set) => ({
  cacheGeneration: 0,
  historyScope: null,
  fileGenerations: {},
  antigravityQuota: {},
  claudeQuota: {},
  codexQuota: {},
  codexCreditOverage: {},
  codexCreditOverageOperations: {},
  devinQuota: {},
  kimiQuota: {},
  copilotQuota: {},
  googleUltraQuota: {},
  metaQuota: {},
  pluginQuota: {},
  xaiQuota: {},
  setCodexCreditOverage: (key, entry) =>
    set((state) => {
      if (state.codexCreditOverage[key] === entry) return state;
      const codexCreditOverage = { ...state.codexCreditOverage };
      if (entry) {
        codexCreditOverage[key] = entry;
      } else {
        delete codexCreditOverage[key];
      }
      return { codexCreditOverage };
    }),
  setCodexCreditOverageOperation: (accountId, operation) =>
    set((state) => {
      const codexCreditOverageOperations = { ...state.codexCreditOverageOperations };
      if (operation) {
        codexCreditOverageOperations[accountId] = operation;
      } else {
        delete codexCreditOverageOperations[accountId];
      }
      return { codexCreditOverageOperations };
    }),
  clearCodexCreditOverageOperations: () => set({ codexCreditOverageOperations: {} }),
  setAntigravityQuota: (updater) =>
    set((state) => ({
      antigravityQuota: retainQuota(
        state.antigravityQuota,
        resolveUpdater(updater, state.antigravityQuota)
      ),
    })),
  setClaudeQuota: (updater) =>
    set((state) => ({
      claudeQuota: retainQuota(state.claudeQuota, resolveUpdater(updater, state.claudeQuota)),
    })),
  setCodexQuota: (updater) =>
    set((state) => ({
      codexQuota: retainQuota(state.codexQuota, resolveUpdater(updater, state.codexQuota)),
    })),
  setDevinQuota: (updater) =>
    set((state) => ({
      devinQuota: retainQuota(state.devinQuota, resolveUpdater(updater, state.devinQuota)),
    })),
  setKimiQuota: (updater) =>
    set((state) => ({
      kimiQuota: retainQuota(state.kimiQuota, resolveUpdater(updater, state.kimiQuota)),
    })),
  setCopilotQuota: (updater) =>
    set((state) => ({
      copilotQuota: retainQuota(state.copilotQuota, resolveUpdater(updater, state.copilotQuota)),
    })),
  setGoogleUltraQuota: (updater) =>
    set((state) => ({
      googleUltraQuota: retainQuota(
        state.googleUltraQuota,
        resolveUpdater(updater, state.googleUltraQuota)
      ),
    })),
  setMetaQuota: (updater) =>
    set((state) => ({
      metaQuota: retainQuota(state.metaQuota, resolveUpdater(updater, state.metaQuota)),
    })),
  setPluginQuota: (updater) =>
    set((state) => ({
      pluginQuota: retainQuota(state.pluginQuota, resolveUpdater(updater, state.pluginQuota)),
    })),
  setXaiQuota: (updater) =>
    set((state) => ({
      xaiQuota: retainQuota(state.xaiQuota, resolveUpdater(updater, state.xaiQuota)),
    })),
  detachQuotaHistory: () => set({ historyScope: null }),
  restoreQuotaHistory: (scope) =>
    set((state) => {
      const history = readQuotaHistory(scope);
      const restored: Partial<QuotaStoreState> = { historyScope: scope };
      for (const key of QUOTA_MAP_KEYS) {
        Object.assign(restored, { [key]: { ...history[key], ...state[key] } });
      }
      return restored;
    }),
  clearQuotaCache: (names) =>
    set((state) => {
      if (names) {
        if (names.length === 0) return state;
        const fileGenerations = { ...state.fileGenerations };
        names.forEach((name) => {
          fileGenerations[name] = (fileGenerations[name] ?? 0) + 1;
        });
        const invalidatedNames = new Set(names);
        const omitNames = <T>(cache: Record<string, T>): Record<string, T> => {
          const keysToDelete = Object.keys(cache).filter((key) =>
            invalidatedNames.has(getQuotaCacheFileName(key))
          );
          if (keysToDelete.length === 0) return cache;
          const next = { ...cache };
          keysToDelete.forEach((key) => delete next[key]);
          return next;
        };
        return {
          fileGenerations,
          antigravityQuota: omitNames(state.antigravityQuota),
          claudeQuota: omitNames(state.claudeQuota),
          codexQuota: omitNames(state.codexQuota),
          devinQuota: omitNames(state.devinQuota),
          kimiQuota: omitNames(state.kimiQuota),
          copilotQuota: omitNames(state.copilotQuota),
          googleUltraQuota: omitNames(state.googleUltraQuota),
          metaQuota: omitNames(state.metaQuota),
          pluginQuota: omitNames(state.pluginQuota),
          xaiQuota: omitNames(state.xaiQuota),
        };
      }
      return {
        cacheGeneration: state.cacheGeneration + 1,
        fileGenerations: {},
        antigravityQuota: {},
        claudeQuota: {},
        codexQuota: {},
        codexCreditOverage: {},
        devinQuota: {},
        kimiQuota: {},
        copilotQuota: {},
        googleUltraQuota: {},
        metaQuota: {},
        pluginQuota: {},
        xaiQuota: {},
      };
    }),
}));

useQuotaStore.subscribe((state, previous) => {
  const scope = state.historyScope;
  if (!scope || QUOTA_MAP_KEYS.every((key) => state[key] === previous[key])) return;
  optionalLocalStorage.setItem(historyStorageKey(scope), serialiseQuotaHistory(state));
});

export const captureQuotaCacheGeneration = (name?: string) => {
  const { cacheGeneration, fileGenerations } = useQuotaStore.getState();
  return { cacheGeneration, fileGenerations, name };
};

export const commitIfQuotaCacheCurrent = (
  generation: ReturnType<typeof captureQuotaCacheGeneration>,
  commit: () => void,
  name: string | undefined = generation.name
): boolean => {
  const current = useQuotaStore.getState();
  if (current.cacheGeneration !== generation.cacheGeneration) return false;
  // File-scoped requests survive mutations to unrelated credentials.
  if (name !== undefined) {
    if ((current.fileGenerations[name] ?? 0) !== (generation.fileGenerations[name] ?? 0)) {
      return false;
    }
  } else if (current.fileGenerations !== generation.fileGenerations) {
    return false;
  }
  commit();
  return true;
};
