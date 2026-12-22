import { useTranslation } from 'react-i18next';
import type { FleetActivity } from '@/services/api/fleet';
import { formatCompactNumber } from '@/utils/format';
import styles from './fleet.module.scss';

interface FleetActivityPanelProps {
  activity: FleetActivity | null;
  error: string;
  language: string;
}

export function FleetActivityPanel({ activity, error, language }: FleetActivityPanelProps) {
  const { t } = useTranslation();
  if (error) return <p className={styles.partial}>{error}</p>;
  if (!activity) return <p className={styles.note}>{t('common.loading')}</p>;

  const peak = Math.max(1, ...activity.buckets.map((bucket) => bucket.requests));
  const figures: Array<[string, number]> = [
    [t('fleet.requests'), activity.totals.requests],
    [t('fleet.failed'), activity.totals.failed],
    [t('fleet.tokens'), activity.totals.totalTokens],
  ];

  return (
    <>
      {activity.errors.length > 0 && (
        <p className={styles.partial} role="status">
          {t('fleet.partial', { details: activity.errors.join('; ') })}
        </p>
      )}
      <dl className={styles.figures}>
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatCompactNumber(value)}</dd>
          </div>
        ))}
      </dl>
      {activity.buckets.length === 0 ? (
        <p className={styles.note}>{t('fleet.no_activity')}</p>
      ) : (
        <ul className={styles.bars} aria-label={t('fleet.requests_over_time')}>
          {activity.buckets.map((bucket) => {
            const label = t('fleet.bucket', {
              time: new Date(bucket.start).toLocaleString(language),
              requests: bucket.requests,
              failed: bucket.failed,
            });
            return (
              <li key={bucket.start} title={label} aria-label={label}>
                <span style={{ height: `${(bucket.requests / peak) * 100}%` }}>
                  {bucket.failed > 0 && (
                    <i style={{ height: `${(bucket.failed / bucket.requests) * 100}%` }} />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {activity.models.length > 0 && (
        <div className={styles.scroller}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('fleet.model')}</th>
                <th scope="col">{t('fleet.requests')}</th>
                <th scope="col">{t('fleet.failed')}</th>
                <th scope="col">{t('fleet.tokens')}</th>
              </tr>
            </thead>
            <tbody>
              {[...activity.models]
                .sort((a, b) => b.requests - a.requests)
                .map((model) => (
                  <tr key={`${model.provider}/${model.model}`}>
                    <th scope="row">
                      {model.model} <span className={styles.muted}>{model.provider}</span>
                    </th>
                    <td>{model.requests.toLocaleString(language)}</td>
                    <td>{model.failed.toLocaleString(language)}</td>
                    <td>{formatCompactNumber(model.totalTokens)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
