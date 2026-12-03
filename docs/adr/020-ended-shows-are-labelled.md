# ADR-020: An ended show is labelled "Ended" on the calendar

**Status:** Accepted
**Date:** 2026-11-05
**Tickets:** #373, #378 (amended 2026-11-05: decided per night), #380 (amended 2026-12-03: counted from the derived final show; §6 amended the same day: the views with no date label an ending too)
**Related:** [ADR-016](016-show-lifespan.md) (a show's lifespan; this amends its §4) · [ADR-017](017-day-card-sections-and-featured-placement.md) (day-card sections) · Display Philosophy #7 (amended)

## Context

ADR-016 gave a show an `activePeriod`, and its §4 decided "no announcement":
past its last night a show simply stops appearing. Display Philosophy #7 said
the same thing more broadly: "No public archive or 'closed' label."

The first real ending exposed the cost. Diamond Karaoke's Thursday show at
Wildflower Corks & Brew (Taylor) ran its last night on Oct 29, 2026. A regular
who opens the calendar on the next Thursday finds nothing, and cannot tell
"it ended" from "the directory lost it". Display Philosophy #6 (practical
utility) argues for telling them, and #4 already treats an exception as the
signal: an excluded night is shown with a "Closed tonight" banner, not hidden.

## Decision

**1. A recurring show has ended once the current date is past its final
show — the latest night on or before its `activePeriod.end` that it ran —
and no entry at the same venue starts the day after.** (#378 counted from `end`
itself. #380, owner 2026-11-05: `end` is "ended as of", any day, often the day
the owner found out, so the count is from the derived final show, `finalShow()`;
a final show tonight still reads normally tonight.) The second condition is the
signature of a Split (ADR-016 §3): a change on a date, which the old half's
`end` records but which is not an ending. Derived, not stored: no schema or
data change, and the curator's **Ended** action (#383, was *Last night*) is how
a show is ended.
`hasEnded()` in `js/utils/date.js`.

**2. Every calendar card for an ended show carries one diagonal "Ended"
banner across the whole card.** Including its past nights: this week's
collapsed days and weeks navigated back. Once it has ended, every showing of it
says so. The word is "Ended", not "Closed" or "Karaoke ended". The show ended,
and the venue may well still be open, so "closed" would be a false fact
(Philosophy #2).

**3. For 14 days after the final show it keeps appearing, bannered, on the
nights it would have run, and always on the first such night**
(`ENDED_GRACE_DAYS`, `isEndedNight()`, `firstMissedNight()`; #380: the first
missed night means a monthly show still gets one "Ended" card), decided by the
card date alone, not the current date (#378): an ending entered ahead of time
banners those nights at once. Then it is
gone from future dates. `scheduleMatchesDate()` stays false on those nights,
because the show does not run. `getVenueEventsForDate()` lists them alongside.

**4. Each card answers for its own night** (#378, owner). A night after the
final show reads "Ended" (§3); a night up to and including it reads normally
until the current date is past it, then "Ended" (§1, §2, #380). So a future ending reads
normally on the show's own nights and "Ended" on the nights after, at the same
time. `isEndedOn()` decides a card.

This replaced "nothing is shown before the end date", which left a hole: a last
night entered on a day the show does not run (Alcove Cantina, Tue/Wed shows,
end Thu Nov 5) listed nothing on the following Tuesday until the end date had
passed. Data is often entered ahead of time, and should display correctly as it
is entered. It amends ADR-016 §4 further: the nights after a known ending say
so. There is still no "ending soon" or "last night tonight" text on a
calendar card. (#380 §5: the views with no date now say "Ending on <final
show>"; see §6.)

**5. Ended cards sit last on the day card**, in an unheaded `ended` section
after the rest (ADR-017), alphabetical, and are not counted in the footer's
open-venue count.

**6. The views with no date label it too** (#380 §5, owner 2026-11-05;
replaces "Calendar only"). Surfaces with no date of their own (detail schedule
table on every surface, map compact card, host section, KJ index and dossier,
generated pages) answer for the current date through `listedEntries()`:

- a show with a known ending whose final show is today or ahead is listed
  with **"Ending on <final show>"**;
- a show whose final show has passed is listed with **"Ended"** for the same
  window the calendar banners nights in (14 days after the final show, or its
  first missed night if later), then dropped;
- the old half of a Split is listed as running until its end and never
  labelled; a show not started yet is still not announced.

Never "Closed": that word is for one-night closures, and the venue may well
still be open. `renderListedState()` in `js/utils/render.js` draws the label.
The map's **All** filter keeps a venue whose only show is listed as Ended; its
Today and This Week filters are unchanged. Generated pages read the build date,
so their labels are true as of the last deploy, and an ended show there
carries no event markup. Search per show is #380 §7.

## Consequences

- Display Philosophy #7 drops "or 'closed' label" for ended shows. There is
  still no public archive: the label lasts only as long as the show's past
  nights are viewable, and the entry is still pruned 30 days after its final
  show (ADR-016 §5, #380).
- An ending found out late goes quiet on its own (#380): its final show and
  grace are already in the past, so nothing ahead is bannered, which would
  wrongly suggest a recent ending.
- The 14 days fit inside the 30-day prune grace, so an ended show's grace
  nights always come before it is due for removal.
- The extended sections' header counts include a grace-night venue, because
  they count venues rendered rather than venues open. That is accepted: the
  card itself says Ended.
- A Split that leaves a gap (ends on the 10th, the new show starts on the 20th)
  reads as an ending. That is accurate for the nights in between.

## Alternatives considered

**Keep ADR-016 §4 as it was.** Rejected by the owner after the first real
ending: silence looks like an omission.

**A stored `ended` flag or reason.** Rejected: the end date already says it,
and a second field could disagree with it.

**Label the detail views too.** Deferred. Every dateless surface would need to
list rows it currently drops. The calendar is where a regular looks for "their
night".
