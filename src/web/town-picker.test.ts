import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, countrySpellings, flagOf } from '../countries';
import { countryChip } from '../i18n/places';
import { LOCALES, PSEUDO_LOCALE, withLocale, type Locale } from '../i18n/locale';

// The browser copy ships as a static ES module; node loads it the same way.
// @ts-expect-error — plain JS with no declaration file.
const towns = import('./public/towns.mjs') as Promise<{
  namesCountry: (lines: string, flag: string, spellings: readonly string[]) => boolean;
}>;

/*
 * The list of towns shows while the country field names the country, and the
 * save keeps the towns while it resolves to it. A list shown for one and
 * dropped by the other would lose what the person ticked (ADR 0071).
 */
test('the list shows for the country as a chip and as it is typed, and for no other', async () => {
  const { namesCountry } = await towns;
  const shows = (lines: string) => namesCountry(lines, flagOf('NC'), countrySpellings('NC'));
  for (const locale of (Object.keys(LOCALES) as Locale[]).filter((l) => l !== PSEUDO_LOCALE)) {
    for (const { code } of COUNTRIES) {
      assert.equal(shows(withLocale(locale, () => `${countryChip('PL')}\n${countryChip(code)}`)), code === 'NC', `${locale} ${code}`);
    }
  }
  for (const typed of ['Nouvelle-Calédonie', ' nouvelle caledonie ', 'Nouméa', 'Païta']) assert.equal(shows(typed), true, typed);
  for (const typed of ['', 'Calédonie', 'Normandie']) assert.equal(shows(typed), false, typed);
});
