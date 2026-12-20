/**
 * Access: which client keys can use which tools on which stored OAuth accounts.
 *
 * The page edits the grants in the configuration file itself, so there is one source of truth
 * and the file stays valid for anyone who edits it by hand. Every change is a local draft until
 * it is saved as one write, guarded by the file's entity tag so a concurrent edit is never
 * overwritten. The capability names and stored identities come from the proxy, never from the
 * page, so the page cannot offer a name the proxy does not enforce.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import {
  configFileApi,
  oauthCapabilitiesApi,
  OAuthCapabilitiesUnsupportedError,
} from '@/services/api';
import { useNotificationStore } from '@/stores';
import type { OAuthCapabilityCatalogue } from '@/types/oauthCapabilities';
import { getErrorMessage } from '@/utils/helpers';
import {
  accessProblems,
  describeAccessChanges,
  openAccessDocument,
  readAccessState,
  readClientKeys,
  removeAccount,
  removeClient,
  serializeAccessDocument,
  setAccount,
  setCapabilities,
  type AccessChange,
  type AccessDocument,
  type AccessProblem,
} from './model';
import { AccountsCard } from './components/AccountsCard';
import { ClientsCard } from './components/ClientsCard';
import { maskKey } from './maskKey';
import styles from './AccessPage.module.scss';

interface Loaded {
  baseYaml: string;
  etag: string | null;
  encoding: 'utf-16le' | 'utf-16be' | 'utf-8';
  catalogue: OAuthCapabilityCatalogue;
}

const isPreconditionFailed = (error: unknown) =>
  Boolean(error && typeof error === 'object' && 'status' in error && error.status === 412);

export function AccessPage() {
  const { t } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draftYaml, setDraftYaml] = useState('');
  const [error, setError] = useState('');
  const [unsupported, setUnsupported] = useState(false);
  const [saving, setSaving] = useState(false);
  // An older response must never replace a newer one.
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const [snapshot, catalogue] = await Promise.all([
        configFileApi.fetchConfigYamlSnapshot(),
        oauthCapabilitiesApi.get(),
      ]);
      if (id !== requestId.current) return;
      setLoaded({
        baseYaml: snapshot.yaml,
        etag: snapshot.etag,
        encoding: snapshot.encoding,
        catalogue,
      });
      setDraftYaml(snapshot.yaml);
      setError('');
      setUnsupported(false);
    } catch (cause: unknown) {
      if (id !== requestId.current) return;
      if (cause instanceof OAuthCapabilitiesUnsupportedError) setUnsupported(true);
      else setError(getErrorMessage(cause) || t('access.load_failed'));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useHeaderRefresh(load);

  const base = useMemo(() => (loaded ? openAccessDocument(loaded.baseYaml) : null), [loaded]);
  const draft = useMemo(() => {
    try {
      return loaded ? openAccessDocument(draftYaml) : null;
    } catch {
      return null;
    }
  }, [loaded, draftYaml]);

  const baseState = useMemo(() => (base ? readAccessState(base) : null), [base]);
  const state = useMemo(() => (draft ? readAccessState(draft) : null), [draft]);
  const clientKeys = useMemo(() => (draft ? readClientKeys(draft) : []), [draft]);
  const changes: AccessChange[] = useMemo(
    () => (baseState && state ? describeAccessChanges(baseState, state) : []),
    [baseState, state]
  );
  const problems: AccessProblem[] = useMemo(
    () => (loaded && state ? accessProblems(state, clientKeys, loaded.catalogue) : []),
    [loaded, state, clientKeys]
  );
  const dirty = changes.length > 0;

  useUnsavedChangesGuard({
    shouldBlock: dirty,
    dialog: {
      title: t('access.unsaved_title'),
      message: t('access.unsaved_message'),
      confirmText: t('access.unsaved_confirm'),
      cancelText: t('access.unsaved_cancel'),
      variant: 'danger',
    },
  });

  /** Applies one edit to the draft document and keeps the result as the new draft. */
  const edit = useCallback(
    (mutate: (document: AccessDocument) => void) => {
      const document = openAccessDocument(draftYaml);
      mutate(document);
      setDraftYaml(serializeAccessDocument(document));
    },
    [draftYaml]
  );

  const save = useCallback(async () => {
    if (!loaded || !dirty || saving) return;
    setSaving(true);
    try {
      await configFileApi.saveConfigYaml(draftYaml, loaded.etag, loaded.encoding);
      showNotification(t('access.saved'), 'success');
      await load();
    } catch (cause: unknown) {
      if (isPreconditionFailed(cause)) {
        showNotification(t('access.conflict'), 'warning');
        await load();
      } else {
        showNotification(getErrorMessage(cause), 'error');
      }
    } finally {
      setSaving(false);
    }
  }, [loaded, dirty, saving, draftYaml, load, showNotification, t]);

  if (!loaded || !state) {
    return (
      <div className={styles.page}>
        {unsupported ? (
          <EmptyState
            title={t('access.unsupported_title')}
            description={t('access.unsupported_message')}
            action={<Button onClick={() => void load()}>{t('access.reload')}</Button>}
          />
        ) : error ? (
          <EmptyState
            title={t('access.load_failed')}
            description={error}
            action={<Button onClick={() => void load()}>{t('access.reload')}</Button>}
          />
        ) : (
          <Skeleton />
        )}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('access.title')}</h1>
          <p className={styles.subtitle}>{t('access.subtitle')}</p>
        </div>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            onClick={() => setDraftYaml(loaded.baseYaml)}
            disabled={!dirty || saving}
          >
            {t('access.discard')}
          </Button>
          <Button onClick={() => void save()} disabled={!dirty} loading={saving}>
            {saving ? t('access.saving') : t('access.save')}
          </Button>
        </div>
      </header>

      {dirty && <ChangeList changes={changes} />}
      {problems.length > 0 && <ProblemList problems={problems} />}

      <AccountsCard
        accounts={state.accounts}
        catalogue={loaded.catalogue}
        onPin={(account) => edit((document) => setAccount(document, account))}
        onUnpin={(alias) => edit((document) => removeAccount(document, alias))}
      />
      <ClientsCard
        clientKeys={clientKeys}
        state={state}
        catalogue={loaded.catalogue}
        onSet={(client, alias, capabilities) =>
          edit((document) => setCapabilities(document, client, alias, capabilities))
        }
        onRemoveClient={(client) => edit((document) => removeClient(document, client))}
      />
    </div>
  );
}

function ChangeList({ changes }: { changes: AccessChange[] }) {
  const { t } = useTranslation();
  return (
    <section
      className={styles.changes}
      aria-label={t('access.changes_title', { count: changes.length })}
    >
      <h2 className={styles.sectionTitle}>
        {t('access.changes_title', { count: changes.length })}
      </h2>
      <ul>
        {changes.map((change) => {
          const key = `${change.kind}:${'client' in change ? `${change.client}:` : ''}${change.alias}:${'capability' in change ? change.capability : ''}`;
          const values =
            'client' in change
              ? {
                  client: maskKey(change.client),
                  alias: change.alias,
                  capability: change.capability,
                }
              : { alias: change.alias };
          return <li key={key}>{t(`access.change_${change.kind.replace('-', '_')}`, values)}</li>;
        })}
      </ul>
    </section>
  );
}

function ProblemList({ problems }: { problems: AccessProblem[] }) {
  const { t } = useTranslation();
  return (
    <section className={styles.problems} role="status">
      <h2 className={styles.sectionTitle}>{t('access.problems_title')}</h2>
      <ul>
        {problems.map((problem) => (
          <li
            key={`${problem.kind}:${problem.client ?? ''}:${problem.alias ?? ''}:${problem.subject}`}
          >
            {t(`access.problem_${problem.kind.replace(/-/g, '_')}`, {
              subject: problem.subject,
              alias: problem.alias ?? problem.subject,
              client: problem.client ? maskKey(problem.client) : '',
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}
