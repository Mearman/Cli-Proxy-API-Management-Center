import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  remoteMcpApi,
  type RemoteMcpAccount,
  type RemoteMcpConsent,
  type RemoteMcpOverview,
  type RemoteMcpServerCheck,
} from '@/services/api/remoteMcp';
import { oauthApi } from '@/services/api/oauth';
import { useNotificationStore } from '@/stores';
import { getErrorMessage } from '@/utils/helpers';
import { CopyButton } from './CopyButton';
import { RemoteMcpAccounts } from './RemoteMcpAccounts';
import styles from './RemoteMcp.module.scss';

const POLL_INTERVAL_MS = 2000;

/**
 * Remote MCP (Google) sign-in. The browser is redirected back to the proxy; on another machine that
 * page fails to load and its address is pasted here instead.
 */
export function RemoteMcpSection() {
  const { t } = useTranslation();
  const headingId = useId();
  const notify = useNotificationStore((state) => state.showNotification);
  const [overview, setOverview] = useState<RemoteMcpOverview | null>(null);
  const [checks, setChecks] = useState<Record<string, RemoteMcpServerCheck[]>>({});
  const [checking, setChecking] = useState<string[]>([]);
  const [starting, setStarting] = useState<string>();
  const [pending, setPending] = useState<(RemoteMcpConsent & { oauth: string }) | null>(null);
  const [callback, setCallback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [excluded, setExcluded] = useState<Record<string, string[]>>({});
  // Kept on the page, not only in a toast, because it says what to deselect.
  const [failure, setFailure] = useState('');

  const fail = useCallback(
    (error: unknown) => notify(getErrorMessage(error), 'error'),
    [notify]
  );

  const reload = useCallback(async () => {
    const next = await remoteMcpApi.overview();
    setOverview(next);
    return next;
  }, []);

  useEffect(() => {
    reload().catch(fail);
  }, [reload, fail]);

  const check = useCallback(
    async (credentialId: string) => {
      setChecking((ids) => [...ids, credentialId]);
      try {
        const result = await remoteMcpApi.check(credentialId);
        setChecks((all) => ({ ...all, [credentialId]: result }));
      } catch (error: unknown) {
        fail(error);
      } finally {
        setChecking((ids) => ids.filter((id) => id !== credentialId));
      }
    },
    [fail]
  );

  useEffect(() => {
    if (!pending) return undefined;
    let active = true;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const answer = await oauthApi.getAuthStatus(pending.state);
        if (!active) return;
        if (answer.status === 'wait') {
          timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
          return;
        }
        setPending(null);
        if (answer.status === 'error') {
          setFailure(answer.error ?? '');
          return;
        }
        notify(t('remote_mcp.signed_in'), 'success');
        const next = await reload();
        // The server checks are what tell a working sign-in from a stored one.
        next?.accounts
          .filter((account) => account.oauth === pending.oauth)
          .forEach((account) => void check(account.credentialId));
      } catch (error: unknown) {
        if (!active) return;
        fail(error);
        timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
      }
    };
    timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [pending, reload, check, fail, notify, t]);

  if (!overview || (overview.signIn.length === 0 && overview.accounts.length === 0)) return null;

  const signIn = async (oauth: string) => {
    setStarting(oauth);
    setCallback('');
    setFailure('');
    const skipped = excluded[oauth] ?? [];
    const servers =
      overview.signIn
        .find((server) => server.oauth === oauth)
        ?.servers.filter((name) => !skipped.includes(name)) ?? [];
    try {
      setPending({ ...(await remoteMcpApi.signIn(oauth, servers)), oauth });
    } catch (error: unknown) {
      fail(error);
    } finally {
      setStarting(undefined);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      if (!pending) return;
      await remoteMcpApi.submitCallback(pending.state, callback.trim());
      setCallback('');
    } catch (error: unknown) {
      fail(error);
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = () => {
    if (pending) oauthApi.cancelSession(pending.state).catch(fail);
    setPending(null);
  };

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 className={styles.title} id={headingId}>
        {t('remote_mcp.title')}
      </h2>
      <RemoteMcpAccounts
        overview={overview}
        checks={checks}
        checking={checking}
        busy={starting ?? pending?.oauth}
        excluded={excluded}
        onToggle={(oauth, name) =>
          setExcluded((all) => {
            const skipped = all[oauth] ?? [];
            return {
              ...all,
              [oauth]: skipped.includes(name)
                ? skipped.filter((other) => other !== name)
                : [...skipped, name],
            };
          })
        }
        onSignIn={(oauth) => void signIn(oauth)}
        onCheck={(account: RemoteMcpAccount) => void check(account.credentialId)}
      />
      {failure && (
        <p className={styles.warning} role="alert">
          {failure}
        </p>
      )}
      {pending && (
        <div className={styles.pending}>
          {pending.warnings.map((warning) => (
            <p key={warning} className={styles.warning}>
              {warning}
            </p>
          ))}
          <div className={styles.row}>
            <a href={pending.url} target="_blank" rel="noopener noreferrer">
              {t('remote_mcp.open_link')}
            </a>
            <CopyButton value={pending.url} label={t('remote_mcp.copy_link')} />
          </div>
          <Input
            label={t('remote_mcp.callback_label')}
            note={t('remote_mcp.callback_note')}
            value={callback}
            onChange={(event) => setCallback(event.target.value)}
          />
          <div className={styles.row}>
            <Button disabled={!callback.trim()} loading={submitting} onClick={() => void submit()}>
              {t('remote_mcp.submit')}
            </Button>
            <Button variant="ghost" onClick={cancel}>
              {t('remote_mcp.cancel')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
