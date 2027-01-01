/*
 * The towns of a country, under the field that names the country (ADR 0071,
 * pages/town-picker.tsx). The server draws them out of sight for a search that
 * does not name it. Here they come out as the country becomes a chip, a town
 * typed where the country is asked for ticks itself, and one press ticks a
 * whole area. Without a script they show after a save that names the country.
 */
import { normalize } from './countries.mjs';

/** Whether a line of the country field names the country: its flag, or a spelling the save resolves to it. */
export function namesCountry(lines, flag, spellings) {
  return lines.split('\n').some((line) => line.includes(flag) || spellings.includes(normalize(line)));
}

/** Wire every `[data-towns]` list on the page. */
export function mountTownPickers(doc = document) {
  doc.querySelectorAll('[data-towns]').forEach(mount);
}

function mount(list) {
  const { flag, spellings } = JSON.parse(list.dataset.towns);
  const countries = list.form.elements.countries;
  countries.addEventListener('change', () => {
    list.hidden = !namesCountry(countries.value, flag, spellings);
  });
  list.form.addEventListener('country-picked', (e) => {
    const town = [...list.querySelectorAll('input')].find((box) => normalize(box.parentElement.textContent) === normalize(e.detail));
    if (town && !town.checked) town.click();
  });
  list.querySelectorAll('[data-town-area]').forEach(mountArea);
}

function mountArea(area) {
  const boxes = [...area.querySelectorAll('input')];
  const button = area.querySelector('button');
  const all = () => boxes.every((box) => box.checked);
  const word = () => {
    button.textContent = all() ? button.dataset.untickAll : button.dataset.tickAll;
  };
  button.addEventListener('click', () => {
    const on = !all();
    for (const box of boxes) box.checked = on;
    word();
  });
  area.addEventListener('change', word);
  word();
  button.parentElement.hidden = false;
}
