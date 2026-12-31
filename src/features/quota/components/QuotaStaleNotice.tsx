import { useTranslation } from 'react-i18next';
import type { RetainedQuota } from '@/types';

/** Says when retained values were read; renders nothing for a current read. */
export function QuotaStaleNotice({
  quota,
  className,
}: {
  quota: RetainedQuota & { status?: string };
  className: string;
}) {
  const { t, i18n } = useTranslation();
  if (!quota.stale) return null;
  const key =
    quota.status === 'error' ? 'claude_quota.stale_snapshot' : 'claude_quota.saved_snapshot';
  return (
    <div role="status" className={className}>
      {t(key, {
        time: quota.observedAt
          ? new Date(quota.observedAt).toLocaleString(i18n.resolvedLanguage)
          : '--',
      })}
    </div>
  );
}
