import { useTranslation } from 'react-i18next';
import { Select } from '@/components/ui/Select';
import type { FleetInstance } from '@/services/api/fleet';
import { ALL_SCOPE, LOCAL_SCOPE } from './model';
import styles from './fleet.module.scss';

interface FleetScopeSelectProps {
  scope: string;
  instances: FleetInstance[];
  onChange: (scope: string) => void;
}

export function FleetScopeSelect({ scope, instances, onChange }: FleetScopeSelectProps) {
  const { t } = useTranslation();
  return (
    <Select
      value={scope}
      onChange={onChange}
      ariaLabel={t('fleet.scope_label')}
      dropdownMinWidth={220}
      fullWidth={false}
      className={styles.scope}
      options={[
        { value: LOCAL_SCOPE, label: t('fleet.scope_local') },
        { value: ALL_SCOPE, label: t('fleet.scope_all') },
        ...instances.map((instance) => ({ value: instance.host, label: instance.host })),
      ]}
    />
  );
}
