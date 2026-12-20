import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import type { OAuthCapabilityCatalogue } from '@/types/oauthCapabilities';
import type { AccessAccount } from '../model';
import styles from '../AccessPage.module.scss';

const ALIAS = /^[a-z0-9][a-z0-9_-]{0,47}$/;

interface AccountsCardProps {
  accounts: readonly AccessAccount[];
  catalogue: OAuthCapabilityCatalogue;
  onPin: (account: AccessAccount) => void;
  onUnpin: (alias: string) => void;
}

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

export function AccountsCard({ accounts, catalogue, onPin, onUnpin }: AccountsCardProps) {
  const { t } = useTranslation();
  const pinned = useMemo(
    () => new Set(accounts.map((account) => `${account.provider}/${account.credentialId}`)),
    [accounts]
  );
  const free = catalogue.accounts.filter(
    (stored) => !pinned.has(`${stored.provider}/${stored.credentialId}`)
  );
  const [credential, setCredential] = useState('');
  const [alias, setAlias] = useState('');
  const selected = free.find(
    (stored) => `${stored.provider}/${stored.credentialId}` === credential
  );
  const taken = accounts.some((account) => account.alias === alias);
  const invalid = alias !== '' && !ALIAS.test(alias);
  const error = taken
    ? t('access.accounts_alias_taken')
    : invalid
      ? t('access.accounts_alias_invalid')
      : undefined;

  const choose = (value: string) => {
    setCredential(value);
    const stored = free.find(
      (candidate) => `${candidate.provider}/${candidate.credentialId}` === value
    );
    if (stored && alias === '')
      setAlias(slug(stored.label || `${stored.provider}-${stored.subject}`));
  };
  const pin = () => {
    if (!selected || !alias || taken || invalid) return;
    onPin({
      alias,
      provider: selected.provider,
      credentialId: selected.credentialId,
      subject: selected.subject,
      organization: selected.organization,
    });
    setCredential('');
    setAlias('');
  };
  const label = (stored: OAuthCapabilityCatalogue['accounts'][number]) =>
    `${stored.provider} · ${stored.label || stored.subject}${stored.disabled ? ` (${t('access.accounts_disabled')})` : ''}`;

  return (
    <Card title={t('access.accounts_title')}>
      <p className={styles.hint}>{t('access.accounts_description')}</p>
      {accounts.length === 0 ? (
        <p className={styles.empty}>{t('access.accounts_empty')}</p>
      ) : (
        <ul className={styles.rows}>
          {accounts.map((account) => (
            <li key={account.alias} className={styles.row}>
              <span className={styles.alias}>{account.alias}</span>
              <span className={styles.provider}>{account.provider}</span>
              <span className={styles.identity} title={account.credentialId}>
                {account.subject}
              </span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('access.accounts_remove', { alias: account.alias })}
                onClick={() => onUnpin(account.alias)}
              >
                {t('access.accounts_remove', { alias: account.alias })}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {free.length === 0 ? (
        <p className={styles.empty}>{t('access.accounts_none_left')}</p>
      ) : (
        <div className={styles.pinForm}>
          <Select
            value={credential}
            options={free.map((stored) => ({
              value: `${stored.provider}/${stored.credentialId}`,
              label: label(stored),
            }))}
            onChange={choose}
            placeholder={t('access.accounts_credential')}
            ariaLabel={t('access.accounts_credential')}
          />
          <Input
            value={alias}
            onChange={(event) => setAlias(event.target.value)}
            placeholder={t('access.accounts_alias_placeholder')}
            aria-label={t('access.accounts_alias')}
            error={error}
          />
          <Button onClick={pin} disabled={!selected || !alias || taken || invalid}>
            {t('access.accounts_pin')}
          </Button>
        </div>
      )}
    </Card>
  );
}
