import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectionCheckbox } from '@/components/ui/SelectionCheckbox';
import type { OAuthCapability, OAuthCapabilityCatalogue } from '@/types/oauthCapabilities';
import { capabilityFamilies } from '../model';
import styles from '../AccessPage.module.scss';

interface CapabilityChecklistProps {
  provider: string;
  catalogue: OAuthCapabilityCatalogue;
  granted: readonly string[];
  onChange: (next: string[]) => void;
}

const humanise = (family: string) => family.replace(/[._-]/g, ' ');

/** One alias's capabilities, grouped by family, with presets and pattern grants. */
export function CapabilityChecklist({
  provider,
  catalogue,
  granted,
  onChange,
}: CapabilityChecklistProps) {
  const { t } = useTranslation();
  const families = useMemo(
    () => capabilityFamilies(catalogue.capabilities.filter((item) => item.provider === provider)),
    [catalogue.capabilities, provider]
  );
  const patterns = catalogue.patterns.filter((pattern) => pattern.provider === provider);
  const listed = useMemo(
    () => new Set(catalogue.capabilities.map((capability) => capability.id)),
    [catalogue.capabilities]
  );
  // Names the catalogue does not list as capabilities: pattern members, and typos to be fixed.
  const others = granted.filter((id) => !listed.has(id));
  const grantedSet = new Set(granted);

  const toggle = (capability: OAuthCapability, on: boolean) =>
    onChange(on ? [...granted, capability.id] : granted.filter((id) => id !== capability.id));
  const preset = (access: OAuthCapability['access'][]) =>
    onChange([
      ...others,
      ...catalogue.capabilities
        .filter((item) => item.provider === provider && access.includes(item.access))
        .map((item) => item.id),
    ]);

  return (
    <div className={styles.checklist}>
      <div className={styles.presets}>
        <button type="button" className={styles.link} onClick={() => preset(['read'])}>
          {t('access.preset_read')}
        </button>
        <button type="button" className={styles.link} onClick={() => onChange(others)}>
          {t('access.preset_none')}
        </button>
      </div>
      {families.map((family) => (
        <fieldset key={family.name} className={styles.family}>
          <legend className={styles.familyName}>{humanise(family.name)}</legend>
          <div className={styles.capabilities}>
            {family.capabilities.map((capability) => (
              <div key={capability.id} className={styles.capability} title={capability.summary}>
                <SelectionCheckbox
                  checked={grantedSet.has(capability.id)}
                  onChange={(on) => toggle(capability, on)}
                  ariaLabel={`${capability.id}: ${capability.summary}`}
                  label={
                    <span className={styles.capabilityLabel}>
                      <span className={styles.capabilityId}>
                        {capability.id.slice(provider.length + 1 + family.name.length + 1) ||
                          capability.id}
                      </span>
                      <span className={`${styles.access} ${styles[`access_${capability.access}`]}`}>
                        {t(`access.access_${capability.access}`)}
                      </span>
                    </span>
                  }
                />
                <span className={styles.summary}>{capability.summary}</span>
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      <PatternGrants
        patterns={patterns.map((pattern) => pattern.prefix)}
        others={others}
        onChange={(next) => onChange([...granted.filter((id) => listed.has(id)), ...next])}
      />
    </div>
  );
}

interface PatternGrantsProps {
  patterns: string[];
  others: string[];
  onChange: (next: string[]) => void;
}

function PatternGrants({ patterns, others, onChange }: PatternGrantsProps) {
  const { t } = useTranslation();
  if (patterns.length === 0 && others.length === 0) return null;
  const add = (form: HTMLFormElement) => {
    const input = form.elements.namedItem('pattern');
    if (!(input instanceof HTMLInputElement)) return;
    const value = input.value.trim();
    const valid = patterns.some((prefix) => value === prefix || value.startsWith(`${prefix}/`));
    input.setCustomValidity(valid ? '' : t('access.patterns_invalid'));
    if (!form.reportValidity()) return;
    if (!others.includes(value)) onChange([...others, value]);
    input.value = '';
  };
  return (
    <fieldset className={styles.family}>
      <legend className={styles.familyName}>{t('access.patterns_title')}</legend>
      <ul className={styles.chips}>
        {others.map((id) => (
          <li key={id} className={styles.chip}>
            <code>{id}</code>
            <button
              type="button"
              className={styles.link}
              aria-label={`${t('common.delete')} ${id}`}
              onClick={() => onChange(others.filter((other) => other !== id))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form
        className={styles.patternForm}
        onSubmit={(event) => {
          event.preventDefault();
          add(event.currentTarget);
        }}
      >
        <input
          name="pattern"
          className={styles.textInput}
          placeholder={t('access.patterns_placeholder')}
          aria-label={t('access.patterns_title')}
          onInput={(event) => event.currentTarget.setCustomValidity('')}
        />
        <button type="submit" className={styles.link}>
          {t('access.patterns_add')}
        </button>
      </form>
    </fieldset>
  );
}
