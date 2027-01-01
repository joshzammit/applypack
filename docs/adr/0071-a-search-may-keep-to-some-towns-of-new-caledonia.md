# 0071 — A search may keep to some towns of New Caledonia

**Status:** Accepted (2027-01-01). Extends [0032](./0032-profile-countries-and-the-classifier-place.md) (where a search hunts) and [0070](./0070-new-caledonia-has-its-own-job-sites.md) (the territory's own sites).

## Context

A search says where it hunts in countries and groups. New Caledonia is one country and four hundred kilometres long: a person in Nouméa does not drive to Koné every morning, and the sites of 0070 list both. `onsiteCities` cannot say it. It only lets a city in, and never keeps another one out.

What the three sites say about a place, read on 2027-01-01:

| Site | Where the town is | How often |
|---|---|---|
| job.nc | the list gives the employer's address, not the job's. 15 of 89 titles name a place, and 10 of those differ from the address | "Localisation" is missing on 27 of 45 opened offers |
| province-sud.nc | at the end of the offer's summary, which the list cuts short | 127 of 130 opened offers |
| annonces.nc | the ad's own locality | 59 of 59 ads |

The names are not one per town: an ad says Magenta, Ducos or Médipôle as often as Nouméa or Dumbéa, and a mine in the north is advertised from an office in Païta.

## Decision

1. `src/towns.ts` (pure) holds the 33 communes in four areas (Grand Nouméa, the rest of the South, the North, the Loyalty Islands), each with the quarters, mines and airports ads use for it, and the areas an ad names instead ("VKP", "Province Nord", "Brousse"). A name that is also an ordinary word is left out. The posting parser does not read the table: Mont-Dore is a town of France as well, so a name counts only in a posting already known to be in the country.
2. `Profile.towns` stores the picked communes as codes ("NC-noumea"). Empty is the whole territory, which is what every search stored before this one looks in. A save keeps the towns only while the search names the country.
3. `filter.ts:inAnotherTown` turns a posting away (`place`) when its only country is New Caledonia, it is not remote, its place names towns, and none of them is picked. **A posting that names no town stays**: nobody said where, and the classifier and the person read it. So does one in a city of `onsiteCities`.
4. The rule is code at both ends. The filter asks it before a page is opened and before a row is stored, and `verdict-merge.ts` asks it again over the model's `location_match`, for a posting another search let in or the person brought. The prompt is unchanged.
5. A job's town comes from the surest words first. On job.nc: a town in the title, then the stated "Localisation", then the towns the text names together with the employer's address. In the South Province: the end of the summary. What is stored is `Job.location`, in the table's spelling; no column was added to `Job`.
6. The list of towns shows in the search editor and in the wizard once the country field names New Caledonia. Typing a town there picks the country and ticks the town.

## Alternatives

- **Codes for towns in the gazetteer, beside the countries.** Every reader of `Job.countries` would meet a second kind of code, for one country of the 87 it holds.
- **The three provinces instead of the communes.** The South holds both Nouméa and Bourail, 160 km apart. The areas are there to tick a whole one.
- **Asking the sites for a town.** Each would have to offer it, and would be told where the person looks.

## Consequences

✅ A search of Nouméa, Dumbéa, Païta and Mont-Dore leaves the North's offers out before any AI reads them, and the run says how many.
✅ Another country with a list is a table and a name for its areas.
❌ A job.nc offer with no stated place is judged by every town its text names and by the employer's address, so some postings elsewhere get through. None is turned away for an address alone unless the address is all there is.
❌ Offers stored before this keep the place they were stored with, on job.nc the employer's town.
❌ The table is kept by hand. A quarter missing from it reads as "no town", which keeps the posting.

## When to revisit

- A second country asks for a list: the picker's words name New Caledonia, and the rule was only ever seen with one.
- The territory's sites start to state a place on every offer.
