import { useTranslation } from 'react-i18next';
import type { FleetInstance } from '@/services/api/fleet';
import { instanceStatus } from './model';
import styles from './fleet.module.scss';

const DASH = '—';

interface FleetInstancesPanelProps {
  instances: FleetInstance[];
  errors: string[];
  now: number;
  language: string;
}

export function FleetInstancesPanel({
  instances,
  errors,
  now,
  language,
}: FleetInstancesPanelProps) {
  const { t } = useTranslation();
  const when = (value: string | null) => (value ? new Date(value).toLocaleString(language) : DASH);

  return (
    <>
      {errors.length > 0 && (
        <p className={styles.partial} role="status">
          {t('fleet.partial', { details: errors.join('; ') })}
        </p>
      )}
      <div className={styles.scroller}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('fleet.instance')}</th>
              <th scope="col">{t('fleet.status')}</th>
              <th scope="col">{t('fleet.version')}</th>
              <th scope="col">{t('fleet.in_flight')}</th>
              <th scope="col">{t('fleet.errors')}</th>
              <th scope="col">{t('fleet.last_success')}</th>
              <th scope="col">{t('fleet.source')}</th>
            </tr>
          </thead>
          <tbody>
            {instances.map((instance) => {
              const status = instanceStatus(instance, now);
              return (
                <tr key={instance.host}>
                  <th scope="row">{instance.host}</th>
                  <td>
                    <span className={`${styles.badge} ${styles[status]}`}>
                      {t(`fleet.status_${status}`)}
                    </span>
                  </td>
                  <td className={styles.mono}>{instance.version || DASH}</td>
                  <td>{instance.inFlight ?? DASH}</td>
                  <td title={instance.lastError || undefined}>{instance.errors}</td>
                  <td>{when(instance.lastSuccess)}</td>
                  <td>
                    <span className={`${styles.badge} ${styles[instance.source]}`}>
                      {t(`fleet.source_${instance.source}`)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
