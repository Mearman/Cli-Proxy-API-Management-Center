import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { OAuthCapabilityCatalogue } from '@/types/oauthCapabilities';
import type { AccessAccount, AccessState } from '../model';
import { maskKey } from '../maskKey';
import { CapabilityChecklist } from './CapabilityChecklist';
import styles from '../AccessPage.module.scss';

interface ClientsCardProps {
  clientKeys: readonly string[];
  state: AccessState;
  catalogue: OAuthCapabilityCatalogue;
  onSet: (client: string, alias: string, capabilities: string[]) => void;
  onRemoveClient: (client: string) => void;
}

export function ClientsCard({
  clientKeys,
  state,
  catalogue,
  onSet,
  onRemoveClient,
}: ClientsCardProps) {
  const { t } = useTranslation();
  const clients = [...new Set([...clientKeys, ...Object.keys(state.grants)])];
  return (
    <Card title={t('access.clients_title')}>
      <p className={styles.hint}>{t('access.clients_description')}</p>
      {clients.length === 0 ? (
        <p className={styles.empty}>{t('access.clients_empty')}</p>
      ) : (
        clients.map((client) => (
          <ClientRow
            key={client}
            client={client}
            accepted={clientKeys.includes(client)}
            accounts={state.accounts}
            grants={state.grants[client] ?? {}}
            catalogue={catalogue}
            onSet={onSet}
            onRemoveClient={onRemoveClient}
          />
        ))
      )}
    </Card>
  );
}

interface ClientRowProps {
  client: string;
  accepted: boolean;
  accounts: readonly AccessAccount[];
  grants: Record<string, string[]>;
  catalogue: OAuthCapabilityCatalogue;
  onSet: ClientsCardProps['onSet'];
  onRemoveClient: ClientsCardProps['onRemoveClient'];
}

function ClientRow({
  client,
  accepted,
  accounts,
  grants,
  catalogue,
  onSet,
  onRemoveClient,
}: ClientRowProps) {
  const { t } = useTranslation();
  const total = Object.values(grants).reduce((sum, list) => sum + list.length, 0);
  return (
    <details className={styles.client} open={total > 0}>
      <summary className={styles.clientSummary}>
        <code className={styles.clientKey}>{maskKey(client)}</code>
        {!accepted && <span className={styles.warn}>{t('access.clients_not_accepted')}</span>}
        <span className={styles.count}>{t('access.clients_summary', { count: total })}</span>
      </summary>
      <div className={styles.clientBody}>
        {accounts.length === 0 && <p className={styles.empty}>{t('access.clients_no_accounts')}</p>}
        {accounts.map((account) => (
          <section key={account.alias} className={styles.aliasBlock}>
            <h4 className={styles.aliasTitle}>
              {account.alias} <span className={styles.provider}>{account.provider}</span>
            </h4>
            <CapabilityChecklist
              provider={account.provider}
              catalogue={catalogue}
              granted={grants[account.alias] ?? []}
              onChange={(next) => onSet(client, account.alias, next)}
            />
          </section>
        ))}
        {total > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onRemoveClient(client)}>
            {t('access.clients_remove')}
          </Button>
        )}
      </div>
    </details>
  );
}
