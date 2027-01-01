/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import { formatList } from '../../i18n/format';
import { t } from '../../i18n/t';
import type { LocalSearch } from '../local-sites';
import { Hint } from '../ui';

/** Why most of the job boards stand still: every search looks in a place with job sites of its own (ADR 0070). Nothing on any other install. */
export const LocalSearchLine: FC<{ local: LocalSearch | null; class?: string }> = ({ local, class: extra }) =>
  local && (
    <p data-ui="hint" class={`text-sm text-ink-muted${extra ? ` ${extra}` : ''}`}>
      {t(local.sites.length > 0 ? 'sources.local' : 'sources.localOff', { places: formatList(local.places), sites: formatList(local.sites) })}
    </p>
  );

/** New Caledonia's sites are in French, so the words of the search have to be (ADR 0070). Nothing for a search that does not name the place. */
export const FrenchTitlesHint: FC<{ countries: readonly string[]; class?: string }> = ({ countries, class: extra }) =>
  countries.includes('NC') && <Hint class={extra}>{t('settings.newCaledoniaWords')}</Hint>;
