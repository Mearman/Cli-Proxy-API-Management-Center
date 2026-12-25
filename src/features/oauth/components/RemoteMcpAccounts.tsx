import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type {
  RemoteMcpAccount,
  RemoteMcpOverview,
  RemoteMcpServerCheck,
} from '@/services/api/remoteMcp';
import styles from './RemoteMcp.module.scss';

export interface RemoteMcpAccountsProps {
  overview: RemoteMcpOverview;
  /** Server checks by credential id, for the accounts checked so far. */
  checks: Record<string, RemoteMcpServerCheck[]>;
  checking: string[];
  /** The authorization server whose sign-in is starting or waiting. */
  busy?: string;
  /** Servers deselected for the next sign-in, by authorization server. */
  excluded: Record<string, string[]>;
  onToggle: (oauth: string, server: string) => void;
  onSignIn: (oauth: string) => void;
  onCheck: (account: RemoteMcpAccount) => void;
}

/** The signed-in accounts, their server checks and one sign-in button per authorization server. */
export function RemoteMcpAccounts({
  overview,
  checks,
  checking,
  busy,
  excluded,
  onToggle,
  onSignIn,
  onCheck,
}: RemoteMcpAccountsProps) {
  const { t } = useTranslation();
  return (
    <>
      {overview.accounts.length === 0 ? (
        <p className={styles.muted}>{t('remote_mcp.empty')}</p>
      ) : (
        <ul className={styles.accounts}>
          {overview.accounts.map((account) => (
            <li key={account.credentialId} className={styles.account}>
              <div className={styles.row}>
                <strong>{account.email}</strong>
                <span className={styles.muted}>{account.oauth}</span>
                {account.disabled && (
                  <span className={styles.warning}>{t('remote_mcp.disabled')}</span>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  loading={checking.includes(account.credentialId)}
                  onClick={() => onCheck(account)}
                >
                  {t('remote_mcp.check')}
                </Button>
              </div>
              <p className={styles.muted}>
                {t('remote_mcp.servers', { servers: account.servers.join(', ') })}
              </p>
              {account.notConsented.length > 0 && (
                <p className={styles.warning}>
                  {t('remote_mcp.not_consented', { servers: account.notConsented.join(', ') })}
                </p>
              )}
              {checks[account.credentialId] && (
                <ul className={styles.checks}>
                  {checks[account.credentialId].map((check) => (
                    <li key={check.server}>
                      <code>{check.server}</code> {check.result}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {overview.signIn.map((server) => {
        const skipped = excluded[server.oauth] ?? [];
        return (
          <fieldset key={server.oauth} className={styles.signIn}>
            <legend>{t('remote_mcp.select')}</legend>
            <div className={styles.row}>
              {server.servers.map((name) => (
                <label key={name} title={server.accountDependent[name]}>
                  <input
                    type="checkbox"
                    checked={!skipped.includes(name)}
                    onChange={() => onToggle(server.oauth, name)}
                  />{' '}
                  {name}
                </label>
              ))}
            </div>
            {Object.entries(server.accountDependent).map(([name, note]) => (
              <p key={name} className={styles.muted}>
                <code>{name}</code>: {note}
              </p>
            ))}
            <div className={styles.row}>
              <Button
                disabled={
                  !server.ready || busy !== undefined || skipped.length >= server.servers.length
                }
                loading={busy === server.oauth}
                onClick={() => onSignIn(server.oauth)}
              >
                {t('remote_mcp.sign_in', { provider: server.oauth })}
              </Button>
              {!server.ready && (
                <span className={styles.warning}>
                  {t('remote_mcp.not_ready', { variables: server.variables.join(', ') })}
                </span>
              )}
            </div>
          </fieldset>
        );
      })}
    </>
  );
}
