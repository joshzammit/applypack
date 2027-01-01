# 0070 — A search of New Caledonia alone reads that territory's own job sites

**Status:** Accepted (2027-01-01). Extends [0040](./0040-default-sources-are-the-aggregators.md) (the default source set). Amends [0005](./0005-no-linkedin-indeed-workday.md), which wanted an API or a feed behind every source: these three sites have neither, and are rows of its register. Extended by [0071](./0071-a-search-may-keep-to-some-towns-of-new-caledonia.md) (the towns a search keeps to) and [0072](./0072-a-search-of-target-roles-alone-finds-french-ads.md) (a French title is read for a role's words, so rule 9's phrase is no longer the whole gate).

## Context

The sources ApplyPack ships list remote and European roles. A person who looks for work in New Caledonia finds nothing in them: jobs there are advertised in French, on three local sites, and done on site (of 123 adverts read whole, three so much as name remote work). A person who lives there asked for these three sites, and for no other to be read when the search is about New Caledonia.

None of the three has a feed or an API. Read on 2027-01-01:

| Site | What it lists | `robots.txt` | Its terms |
|---|---|---|---|
| job.nc | private employers: 89 offers on 9 pages, no total stated | `/offres` open to every agent, `Crawl-delay: 10` | "visualisation […] à titre personnel et privé"; reproducing the site is forbidden, a link may lead to its front page only |
| province-sud.nc | the offers of the South Province's employment office (DEL): 392 on 8 pages, total stated | the offers' paths open, no pace, no AI crawler named | reproducing the site is forbidden without the publisher's agreement; nothing on automated reading |
| annonces.nc | classified ads: the newest 30 on the jobs page, up to 50 an answer from its keyword search | everything open, no pace | automated collection is forbidden unless the owner explicitly allows it |

## Decision

**Which sources a walk asks** (`src/fetchers/source-places.ts`, pure):

1. `LOCAL_BOARDS` names the sites that list one place only. Today that is the three above, for `NC`. The seed, the suggestions on Companies and the rule below all read this one table.
2. Such a site is asked only when a running search names the place itself. A group that merely holds it (Asia-Pacific, worldwide) or an empty "anywhere" does not count, so an install elsewhere never sends a request there.
3. When every running search names such places and nothing else, no other aggregator is asked. The rows stay on; Companies calls them "Not asked", and a line on the wizard, on Companies and on Settings → Sources says which sites are read and how to bring the others back: add a country or a region to a search. What the user added (a company's board, a feed, a careers page, a folder) is always read.

**How a site is read** (`src/fetchers/listed-pages.ts`):

4. As a visitor reads it: the list page by page, then the page of each posting that is new and that a running search's words admit — `jobs/posting-gate.ts`, the gate the tick itself applies. One request at a time, ten seconds apart on job.nc and one second elsewhere. At most 30, 60 and 40 postings are opened per scheduled read (job.nc, Province Sud, annonces.nc), fewer while somebody waits for the answer, and a site is read once in four hours. No session, no sign-in.
5. A posting is stored only once its own page was read. Until then it is `NormalizedJob.unread`: listed, never stored, counted as `unopened` on the run, and opened by a later read. A stored row is never read again, so an excerpt stored once would be all the classifier ever saw.
6. What a site keeps for people who signed in stays there. Asked for anything but a page, province-sud.nc answers with the offer's record, employer and contact included, which its public page withholds. The reader asks for the page and those rows say "Company not named".
7. On annonces.nc half of what is listed is people offering their own work. Those ads are left out, and nothing about who posted an ad is read.
8. annonces.nc shows thirty ads and no second page, so the title words of the running searches that name New Caledonia go to its keyword search, eight at most. The other two list everything and are told nothing about the search.

**How a title is read** (`src/filter.ts:titleHasKeyword`):

9. An accented Latin letter and the same letter without its accent are one letter, on both sides and for every search. Titles in capitals mostly leave accents out: "DEVELOPPEUR WEB" and "Développeur web" are one job.

**The terms.** The same reading as DOU.ua's in the register: a tool that one person runs for themselves, that reads little and slowly, shows the adverts to that person alone and links each to its page. It is a judgement and not a permission. annonces.nc asks for its owner's, and nobody has asked for it yet. A hosted or shared deployment needs written consent from all three, and a site whose owner objects is removed.

## Alternatives

- **A setting for "only these sources".** The person would have to know which of twenty-four sources to switch off, and to switch them on again later. The country they already typed says it.
- **Switching the other rows off for them.** It would overwrite choices they made, with no way to tell those apart afterwards.
- **Each site's keyword search instead of its list.** One request per word, a title missed for its spelling or its feminine form, and the site told what the person looks for. Only annonces.nc leaves no choice.

## Consequences

✅ A search of New Caledonia finds the territory's adverts with their full text, and reads nothing else.
✅ Another place with sites of its own is a row in the table and a reader.
❌ These are pages, not feeds: a redesign breaks the reader. A list with no posting in it fails the read, so source health says so instead of showing an empty board.
❌ A full read takes minutes, three to six on job.nc alone. The progress page names the site being read.
❌ The titles are in French, often in one gender only. A search with English words finds nothing: 508 of 510 titles were turned away on the first real run. The search editor, the wizard and the sentence that ends a search say so.
❌ A new search takes remote work alone, and a search of New Caledonia with that setting would dismiss nearly every advert. Saving one says so; nothing is changed for the person.

## When to revisit

- One of the sites publishes a feed or an API, changes its `robots.txt` or its terms, or its owner objects.
- ApplyPack is offered as a hosted service.
- A second place gets a row in `LOCAL_BOARDS`: rule 3 was only ever seen with one.

## Addendum (2027-01-01): a manual read asks only for what is new

- "Fetch now" reads a site's list from the top down to the first posting the last read knew, then judges that read's rows again, so a search changed in between still finds what it wants in them (`src/fetchers/kept-list.ts`).
- The list stays on the source's row, in `Company.validator`, and is good for 24 hours. It holds what the list says of a posting, never the posting's text.
- The scheduled read still reads every list whole, once in four hours. Only a whole read can say what a site took down.
- The three sites are read side by side, each in a lane of its own (`src/fetchers/source-order.ts:readingLanes`); every other source keeps its turn.
- No site is asked faster than before: job.nc keeps the ten seconds of its `robots.txt`, and is asked for less.
- Measured on the live sites on 2027-01-01, scoring left out: 135 seconds for a first read that met 483 postings and opened 24, 3.4 seconds for the next press.
- annonces.nc's keyword answers are lists of their own, so only its front page can say that the rest is known; when all of it is new, every word is asked again.
