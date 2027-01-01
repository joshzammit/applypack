# 0072 — A search that names only its target roles finds, and keeps, ads written in French

**Status:** Accepted (2027-01-01). Extends [0070](./0070-new-caledonia-has-its-own-job-sites.md) (how a title is read). Amends [0064](./0064-the-fit-score-is-computed-from-facts.md) (the points of a search with no required stack).

## Context

A search of New Caledonia could run every hour and store nothing. Two gates stood one behind the other, and either was enough.

**The title.** A target role was looked for as the phrase the search spells. The sites of 0070 write their titles in French, and a resume scan drafts the roles in English. Of 272 titles read on 2027-01-01, "technical support" took none, and neither did the French phrase "technicien support informatique", with eight IT jobs among them. Whole runs of several hundred postings ended with nothing stored.

**The score.** 50 of the fit's 100 points are for the required stack, and a search without one was capped at 50 on top of that. The cap was written for a blank search (issue #50), and it also caught one that says what it wants in target roles: an accountant, a driver, an IT technician. Such a search could not reach the default floor of 70 with any posting, so what the title gate let through was scored and dismissed.

Neither was said on screen. The Jobs page said there were no jobs yet, while dismissed ones were stored.

## Decision

**A title in French is read for a role's words** (`src/french-titles.ts`, pure, asked by `filter.ts:baseFilterReason` after the phrase):

1. It applies to a posting whose every country is one whose ads are in French. Today that is `NC` alone, the only place whose titles were measured. Every other posting is held to the phrase, as before.
2. One word of the role that names the trade is enough: "secrétaire médicale" takes "Secrétaire juridique". Words every trade shares ("technicien", "chargé", "assistant", "manager") are not enough, and a role made of nothing else has to be there whole. Gender, number and the inclusive forms ("Technicien·ne", "vendeur/vendeuse") are one word.
3. `TRADES` says what French titles call a trade the role names in English or by another of its names: "technical support" takes "informatique", "hotline", "systèmes et réseaux".
4. The words to skip (`stackExclude`) and the core skills are read as before: a wider exclusion would hide postings nobody asked to hide.
5. What annonces.nc is asked (0070, rule 8) is the word that names the trade, in French, and not the phrase (`frenchSearchWords`). Its search wants every word in the ad: "technical support" found nothing there, "technicien support informatique" found nothing either, and "informatique" found 23 ads. Still eight searches at most.

The gate errs on the side of yes. A posting let through by mistake costs one reading by the classifier, which has the whole text. One turned away is never seen.

**A search with target roles and no core skill is scored on the roles** (`fit-score.ts`):

6. The role type carries the stack's 50 points as well as its own 15: 65 for a match, 30 for a neighbouring one, 0 for another trade. The ceilings stay, so a neighbouring role stays under 70 and another trade under 40.
7. The cap of 50 and its `no-profile-stack` flag are for a blank search only (`profile-guards.ts:capFitOfBlankSearch`). A search of target roles alone can match, alert and queue a pack.

**What is set aside is said:** the sentence that ends a run counts the postings scoring dismissed and why, warns when no title on the territory's sites fitted, and the Jobs page points to the dismissed ones when nothing else is stored.

## Alternatives

- **Asking a model whether a title fits.** It would read every title of every run, several hundred each, to save one table.
- **Having the resume scan write the roles in the posting's language.** Searches already stored would stay as they are, and a French developer who looks at remote work needs the English ones.
- **Lowering the floor for such a search.** The floor is the person's own number.
- **Telling the person to retype their roles in French.** 0070 did. It was not enough: the phrase still had to match.

## Consequences

✅ On the 272 titles, the two roles drafted in English take nine: the eight IT jobs and one embedded-systems engineer, whom the classifier judges.
✅ A search for a trade that has no technology in it works at all, in every country.
❌ The table is ours and short: fifty-seven trades. A role outside it still works through its own words when they are French.
❌ Fits of a search with no core skill move up when they are made again. Stored rows keep their number and their status until **Save & re-classify**.
❌ A model that calls another trade a match now lifts it to about 84, where the cap used to hide it. The ceiling for another trade is the guard, and it needs the model to say so.

## When to revisit

- A second place whose ads are in French gets a source of its own: measure its titles, then add its code to `FRENCH_ADS`.
- Postings of another trade show up among the matches of such a search: the 65 points are the number to look at.
