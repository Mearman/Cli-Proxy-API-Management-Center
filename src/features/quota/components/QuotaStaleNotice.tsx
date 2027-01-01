import { useTranslation } from 'react-i18next';
import type { RetainedQuota } from '@/types';

/** Says when retained values were read; renders nothing for a current read. */
export function QuotaStaleNotice({
  quota,
  className,
  showObservation = false,
  retryAt,
}: {
  quota: RetainedQuota & { status?: string };
  className: string;
  showObservation?: boolean;
  retryAt?: string;
}) {
  const { t, i18n } = useTranslation();
  if (!quota.stale && !(showObservation && quota.observedAt)) return null;
  const key =
    quota.stale && quota.status === 'error'
      ? 'claude_quota.stale_snapshot'
      : 'claude_quota.saved_snapshot';
  return (
    <div role="status" className={className}>
      {t(key, {
        time: quota.observedAt
          ? new Date(quota.observedAt).toLocaleString(i18n.resolvedLanguage)
          : '--',
      })}
      {quota.stale && retryAt && (
        <>
          {' '}
          {t('claude_quota.next_check', {
            time: new Date(retryAt).toLocaleString(i18n.resolvedLanguage),
          })}
        </>
      )}
    </div>
  );
}
