/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import { countrySpellings, flagOf } from '../../countries';
import { t } from '../../i18n/t';
import { townAreas } from '../../towns';
import { Button, Hint, More, PillCheckbox } from '../ui';

/**
 * The towns a search may keep to in a country that has a list of them (ADR
 * 0071), under the field that names the country, in the same form. Out of
 * sight until the search names it; public/towns.mjs brings it out as the
 * country becomes a chip, and the button that ticks a whole area with it. The
 * words are New Caledonia's: it is the one country with a list.
 */
export const TownPicker: FC<{ country: 'NC'; countries: readonly string[]; picked: readonly string[]; class?: string }> = ({
  country,
  countries,
  picked,
  class: className,
}) => (
  <fieldset
    class={className}
    hidden={!countries.includes(country)}
    data-towns={JSON.stringify({ flag: flagOf(country), spellings: [country.toLowerCase(), ...countrySpellings(country)] })}
  >
    <legend class="text-label text-ink">{t('settings.towns')}</legend>
    <Hint>{t('settings.towns.hint')}</Hint>
    <More class="mt-1">{t('settings.towns.more')}</More>
    {townAreas(country).map(({ id, towns }) => (
      <fieldset class="mt-2" data-town-area>
        <legend id={`towns-${id}`} class="text-note text-ink-muted">
          {t(`place.townArea.${id}`)}
        </legend>
        <div class="mt-1 flex flex-wrap items-center gap-1.5">
          {/* Named outright: a reader that skips the wrapping label read the stored code (#643). */}
          {towns.map(({ code, name }) => (
            <PillCheckbox name="towns" value={code} checked={picked.includes(code)} aria-label={name} translate="no">
              <span translate="no">{name}</span>
            </PillCheckbox>
          ))}
          {/* A Button's own display beats [hidden], so the wrapper is what the script shows. */}
          <span hidden>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-describedby={`towns-${id}`}
              data-tick-all={t('settings.towns.all')}
              data-untick-all={t('settings.towns.none')}
            >
              {t('settings.towns.all')}
            </Button>
          </span>
        </div>
      </fieldset>
    ))}
  </fieldset>
);
