import { useCallback, useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { fleetApi } from '@/services/api/fleet';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useFleetQuery } from './useFleet';
import styles from './fleet.module.scss';

const PAGE_SIZE = 500;
const WINDOWS = ['1h', '6h', '24h', '7d'];

/** The application logs of one instance or the whole fleet, oldest first within the window. */
export function FleetLogsView({ host }: { host: string }) {
  const { t } = useTranslation();
  const [since, setSince] = useState('1h');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  // The cursors of the pages opened so far, tied to the query that produced them.
  const queryKey = `${host}|${since}|${q}`;
  const [paging, setPaging] = useState<{ key: string; cursors: string[] }>({
    key: queryKey,
    cursors: [''],
  });
  const cursors = paging.key === queryKey ? paging.cursors : [''];
  const after = cursors[cursors.length - 1];

  const load = useCallback(
    (signal: AbortSignal) => fleetApi.logs({ host, since, limit: PAGE_SIZE, q, after }, signal),
    [host, since, q, after]
  );
  const { data, error, refresh } = useFleetQuery(load);
  useHeaderRefresh(refresh);

  return (
    <Card>
      <div className={styles.toolbar}>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('fleet.search')}
          aria-label={t('fleet.search')}
        />
        <Select
          value={since}
          onChange={setSince}
          ariaLabel={t('fleet.window')}
          options={WINDOWS.map((value) => ({ value, label: value }))}
        />
        <Button
          variant="secondary"
          disabled={cursors.length === 1}
          onClick={() => setPaging({ key: queryKey, cursors: cursors.slice(0, -1) })}
        >
          {t('fleet.previous_page')}
        </Button>
        <Button
          variant="secondary"
          disabled={!data?.hasMore || !data.nextCursor}
          onClick={() =>
            data && setPaging({ key: queryKey, cursors: [...cursors, data.nextCursor] })
          }
        >
          {t('fleet.next_page')}
        </Button>
      </div>
      {error && <p className={styles.partial}>{error}</p>}
      {data && data.errors.length > 0 && (
        <p className={styles.partial} role="status">
          {t('fleet.partial', { details: data.errors.join('; ') })}
        </p>
      )}
      {!data && !error && <p className={styles.note}>{t('common.loading')}</p>}
      {data && data.entries.length === 0 && <p className={styles.note}>{t('fleet.no_logs')}</p>}
      {data && data.entries.length > 0 && (
        <ol className={styles.logs}>
          {data.entries.map((entry, index) => (
            <li
              key={`${entry.host}-${entry.timestamp}-${index}`}
              className={
                entry.level === 'error'
                  ? styles.logError
                  : entry.level === 'warning' || entry.level === 'warn'
                    ? styles.logWarn
                    : undefined
              }
            >
              <span className={styles.logHost}>{entry.host}</span>
              <span className={styles.logLine}>{entry.line}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
