# Austin Karaoke Directory — Functional Specification

> **Status:** Living document — must be updated with every code change.
> **Authority:** This is the single source of truth for application behavior. Code must match this spec; any discrepancy must be flagged and resolved.

**Version:** 1.0.93
**Last updated:** December 2026
**Application:** Austin Karaoke Directory
**Live site:** https://www.karaokedirectory.com

---

---

## 1 Overview

### Purpose

A mobile-friendly web application helping users discover karaoke venues in and around Austin, Texas. Users can browse venues by weekly schedule, alphabetical listing, or interactive map. The site provides schedule details, venue tags, host/KJ information, and social links.

### Target Users

Karaoke enthusiasts looking for venues, schedules, and event details in the greater Austin area.

### Architecture

- **Vanilla JavaScript** (ES6 modules), HTML5, CSS3 — no build step today, by choice rather than by rule ([ADR-010](adr/010-static-on-netlify-only-constraint.md))
- **Hosting** — Netlify, serving static files from the repo root. That the output stays static on Netlify is the project's only architectural constraint
- **Mobile-first responsive design** — base styles target mobile, enhanced for larger screens
- **Data layer** — all venue data in a single JSON file (`js/data.json`); Supabase wiring exists but is dormant (see §11 *Storage and Data Flow*)
- **Component-based** — `Component` base class with state management and event bus
- **Balanced calendar visibility** — daily venues must not overwhelm less frequent shows in the weekly calendar view; Alphabetical and Map views show everything equally

### Pages

| Page | File | Purpose |
|------|------|---------|
| Main app | `index.html` | Single-page app with all three views |
| About | `about.html` | Project info, feature overview, contact |
| Bingo | `bingo.html` | Karaoke bingo game |
| Submit | `submit.html` | Venue submission form |
| Spec viewer | `docs/index.html` | Docsify-powered documentation portal (renders this spec) |

---

## 2 Weekly Calendar View

**File:** `js/views/WeeklyView.js`

The default view. Displays a 7-day schedule grid showing which venues have karaoke on each day.

### Display

- Shows 7 consecutive days starting from the current `weekStart` date
- Each day rendered as a "day card" containing venue listings
- Days appear in calendar order (Sunday through Saturday)

### Day Card States

| State | CSS Class | Behavior |
|-------|-----------|----------|
| Today | `.day-card--today` | Purple border highlight, "Today" badge shown, always expanded |
| Future day | _(none)_ | Normal appearance, always expanded |
| Past day | `.day-card--past` | Dimmed, collapsed by default (header only), click header to expand |
| Empty day | `.day-card--empty` | Dimmed, collapsed to header only, shows "No karaoke scheduled" |
| Past + expanded | `.day-card--past.day-card--expanded` | Past day that user clicked to expand |
| Today + empty | `.day-card--today.day-card--empty` | Purple border, collapsed (search filtered all venues) |

### Tonight Lasts Until 1 AM (#401)

Karaoke runs past midnight, so the calendar's **Today is the night under way**, not the calendar date: it moves to the next date at **1 AM** (`NIGHT_ROLLOVER_HOUR`, owner's decision). At 12:45 AM Saturday, Friday is still Today, keeps its badge and stays expanded, and Saturday is still ahead. Early on a Sunday the night under way is Saturday's, so the calendar opens on the week that ends that night.

- **What follows it** (`displayToday()` in `js/utils/date.js`): the Today card and badge, which days are past, the current week (initial `weekStart`, the **Today** nav button, `isCurrentWeek()`), the auto-scroll target, the jump-to-today button, and the date `?print=today` / `yesterday` / `tomorrow` count from ("Plain-Text Printout", #463).
- **What does not:** schedule matching, Ended (§11 "Show Lifespan"), the 30-day New / Updated / Verified clocks, the freshness lens and the map's Today filter all keep reading **calendar dates**. A card's shows are always that date's shows; only which card is called Today changes.

### Card Date and Current Date (#380)

Two dates drive the site, and every date rule uses one of them (or both, said so):

- **Card date**: the night a card represents. A calendar card has one; so does a `?print=` night.
- **Current date**: the day someone is viewing the site. Surfaces with no date of their own — the venue popup, the map, the A–Z cards, the host section, the KJ views, search — have only this one. The calendar's notion of Today is the current date read through the 1 AM rollover above.

| Rule | Date it reads |
|---|---|
| Whether a show runs that night; whether the venue is active then | Card date |
| A night off on the card ("Closed tonight", the Closed section) | Card date |
| The Announced marker (ADR-015) | Card date |
| The holiday notice (#491) | Card date |
| Featured placement window | Card date |
| The "Also …" line on a recurring show's card | Card date |
| Ended on a night after the show's `end` (the grace nights) | Card date |
| Ended on a night up to and including `end` | Both: bannered once the current date reaches `end` |
| New / Updated / Verified (owner's decision) and the `?fresh=1` age | Current date |
| Which day card is Today, which are past, the current week | Current date (through the 1 AM rollover) |
| Surfaces with no date of their own: which shows and hosts they list | Current date |
| The map's date filter (Today / This Week) | Current date |
| "Upcoming closures" (detail sections and map compact card) and "Closed Today" | Current date |
| The map card's "Tonight" line (#403) | Current date |
| Dropping spent one-time events | Current date |
| The validator's warnings, and the generated pages (the build date) | Current date |

In code the two are named for what they are: a parameter or option holding the night a card represents is `cardDate`, and one holding the viewing day is `currentDate` (`sectionOf(venue, entry, { cardDate, currentDate })`, `isEndedOn(entry, schedule, cardDate, currentDate)`). A variable for the week on screen is `viewedWeek…`, never "current", because the viewed week is often not the current one.

### Day Card Header

Each day card header displays:
- Day name (e.g., "Monday")
- Short date (e.g., "Jan 15")
- "Today" badge (if current day)
- Expand/collapse chevron indicator

### Day Card Content

When expanded, shows:
- One venue card per **matching schedule entry** (a venue with two events on the same date renders two cards, each showing its own event name, time, and host)
- Footer with **unique venue count** (e.g., "14 venues" even if 15 cards rendered because one venue had two events)
- **Venue card layout:** single column on mobile (≤768px); at 769px+ cards flow into a responsive grid (`repeat(auto-fill, minmax(320px, 1fr))` — 2 columns at ~1024px, up to 4 on large screens), with a `--spacing-md` column gap and a `--spacing-sm` row gap. Cards in the same grid row stretch to equal height. The same grid applies to letter cards in the Alphabetical view.
- **Full-bleed on mobile:** on `page--edge-to-edge` at ≤768px the day card's body carries no inline padding, so venue cards run to both screen edges and the venue card's own padding is the page's single text inset (§19 "Density and alignment"). Day cards are direct children of `.weekly-view__grid` — the `.weekly-view__day` wrapper that used to hold each one had no styling and was removed (#224).
- **Closures:** a card whose date is excluded (§11 Schedule Exclusions) keeps its place but is dimmed with a strikethrough name and a bright "Closed" banner (`.venue-card--excluded`), so the venue is still findable rather than silently dropped.

### Holiday Notice (#491)

On a major holiday the day card carries a notice above its shows: "**<Holiday>:** hours and openings may not be as posted. Contact the venue before you go." Recurring shows are listed on a holiday as on any other night unless a night off was entered for each, so the card says so.

- The holidays are **derived from the card date, not stored** (`holidayOn()` in `js/utils/date.js`): New Year's Day, Memorial Day (last Monday of May), Independence Day, Labor Day (first Monday of September), Thanksgiving (fourth Thursday of November), Christmas Eve, Christmas Day and New Year's Eve
- It appears on that date's card wherever the card is rendered: the week and the extended sections
- A card with no shows has no notice. Nights off already entered still read "Closed tonight" on their own cards; the notice is in addition

### Sections (ADR-017, #324)

Every day card groups its shows into sections, in this order. A show sits in **exactly one**: the first it qualifies for.

| Section | Heading | A show is here when… |
|---|---|---|
| Specials | none | it's a one-time event (`frequency: "once"`). Pinned on top, as before |
| **New** | "New" | the show **or its venue** was **added**: the later of `created` and `activePeriod.start` (§11 "Created, Changed and Featured") is within a rolling 30 days, counted back from **today**. A new show at an established venue qualifies on its own; a first night still ahead counts. A show carrying `changed` ignores its own `activePeriod.start` here, because that start is the change, not a first night |
| **Updated** | "Updated" | an existing show's details **changed**: its `changed` (§11) is within a rolling 30 days of today. Covers **any** detail change to a show that isn't new, whether a change on a date (a Split) or a correction (owner decision, #335) |
| **Featured** | "Featured" | its `featured` is `true`, or a placement window covering **the card's own date**. Test placements only for now (ADR-017) |
| **Verified** | "Verified" | its `lastVerified` (§11 "Show Verification") is within a rolling 30 days of today. A confirmation for a night still ahead counts |
| The rest | none | everything else |
| Closed | none | it has a **night off** on the card's date (an `exclusions[]` entry, §11), whatever else it qualifies for (owner's decision, #465). Only that night moves, and any night off counts, whatever its reason. The card keeps its amber **"Closed: …"** banner and is not counted in the footer. Ended wins over Closed |
| Ended | none | the show has ended (§11 "Show Lifespan", ADR-020). Always last. Each card carries a diagonal **"Ended"** banner across the whole card, over dimmed content, and is not counted in the footer |

- **Both 30-day windows count from today, not from the card's date**, so every card shows the same split. That includes the extended sections (Next Week, Later in Month, Next Month), which render through the same component.
- **Inside a section, order is alphabetical** (below). Recency, frequency and placement never decide position within a section.
- **Empty sections are not rendered.** Search and the dedicated filter run before grouping, so a section empties out and disappears with its results.
- **The footer count is unchanged:** each show is in one section, so it's still the unique open venues on that day.
- **How it looks.** Headed sections carry their own colour: New emerald (`#34d399`), Updated sky (`#38bdf8`), Featured amber (`--color-warning`), Verified indigo (`--color-primary-light`).
  - Each title is centred between two rules in that colour.
  - At 769px+ the section is an outlined, faintly tinted box that closes after its last card.
  - At ≤768px, where cards are full-bleed, a 4px stripe of the colour runs down the left edge for the section's full height, because an outline there reads as two hairlines.
  - Title contrast is at least 4.6:1 against the tinted box in the worst case (white page image behind the card's 5% transparency).
  - The rest has no title, box or stripe.
- **Logic:** `js/utils/sections.js` (`groupShows()`, `sectionOf()` and the predicates), pure and unit-tested. `DayCard.renderEvents()` renders the groups.

### Sorting

- **Special events first.** Schedule entries with `frequency: "once"` matching that date sort to the top, and form the Specials section.
- **Then alphabetical.** Remaining entries are sorted by `getSortableName()` (which ignores articles like "The" and "A"). Grouping preserves this order, so each section is alphabetical.
- **Ties** are broken by `startTime`, so multiple events at the same venue read chronologically.

### "Also …" Indicator (Other Nights)

Below the time row, each card shows a small calendar icon and an "Also …" line listing the venue's other dates/days. To avoid confusing self-reference, this list **excludes any schedule entry that also matches the current card's date** — so a card rendered for May 30 will never list "May 30" in its Also line, even if the venue has another event that day (which would render as a separate card immediately adjacent).

It also **excludes one-time events whose date has passed**, for the same reason the map card does (§4): "Also May 30" reads as an invitation rather than a record, and nothing in the text marks it as gone. Recurring entries are never affected. When a venue's only other entries are past one-times, no "Also" line renders at all.

Recurring entries are read **as of the card's own date** (§11 "Show Lifespan"): a card for a night after a show moved lists the new nights, and a card before it does not mention a show that has not started.

### Interaction

- **Click past day header** — toggles expand/collapse
- **Click venue card** (except links) — emits `VENUE_SELECTED` event, opens venue detail
- **Links** (address, event URLs) — open directly, do not trigger venue detail

### Auto-Scroll

When viewing the current week, the page scrolls to today's day card using `scrollIntoView({ behavior: 'instant', block: 'start' })`, but only when the week on screen changes: the first render, or week navigation (including **Today**). A re-render of the same week (toggling Dedicated, each search keystroke) leaves the scroll position where the reader put it, so someone reading Friday is not thrown back to today (#400). The jump-to-today button does its own scroll and is unaffected.

> **Implementation note:** WeeklyView creates day cards via `renderDayCard(date, venueIds?)` — a template helper that instantiates a temporary DayCard, calls `template()`, and returns an HTML string (no persistent component instance). The optional second argument narrows the card to a given set of venue ids; the primary week omits it. Extended sections use `renderExtendedSection()` with a shared `seenVenues` Set passed across all three sections for deduplication, and hand the resulting ids to each card so the rendered venues match the section's own count (#206). Auto-scroll to today runs in `afterRender()`, gated on `this._scrolledWeek` (the viewed week's Sunday as a date string) so it fires once per week shown. See [Architecture: Component Hierarchy](architecture.md#2-component-hierarchy) for the template helper pattern.

### Filtering

- Respects the "Show dedicated" toggle
- Respects the search query - day cards with no matching venues collapse to `.day-card--empty`
- Re-renders on the `weekStart`, `showDedicated`, and `searchQuery` state keys

### Extended Sections

Below the 7-day week on screen, three additional collapsible sections display venues on later dates. These sections are always visible — both when browsing and when searching.

**Each section follows the one before it, all anchored on the viewed week** (the week on screen, which is not necessarily the one containing the current date). Only the 60-day cap counts from the current date: it is about how far ahead the data can be trusted (Display Philosophy #3). Before #380 the third section was computed from the current date alone, so navigating forward repeated a month ("Later in December", then "December") or put one out of order ("Later in January", then "December").

#### Sections

| Section | Date Range | Deduplication |
|---------|------------|---------------|
| **Next Week** | Full 7 days following the viewed week | None — shows all venues |
| **Later in [Month]** | Days after next week through the end of that month | First occurrence only (skip if seen above) |
| **[Next Month]** | The calendar month after the "Later in" month, capped at 60 days from the current date; omitted when it would start beyond the cap | First occurrence only (skip if seen above) |

#### Behavior

- Each section has a header showing title and venue count badge
- Sections are collapsible — click header to toggle
- Collapse state persists in `localStorage` (key: `extendedSection_{title-slug}_collapsed`)
- **Default collapse state is viewport-dependent:** on small screens (≤768px) sections start **collapsed** (they otherwise add ~20,000px to an already-tall single-column page); on desktop they start **expanded**. A stored choice always wins over the default, so toggling a section once makes that choice stick on every screen. The toggle stores the section's *actual* resulting state (DOM is the source of truth), since the displayed state may originate from the viewport default rather than storage.
- Empty sections (no venues in date range) are not rendered
- Day cards within sections use the same format as the current week
- The third section's lookahead is capped at 60 days from the current date (`getNextMonthRange()`)

#### Deduplication Logic

- Track venue IDs in a `Set` as sections render in order
- "This Week" and "Next Week": add all venue IDs to set, show all
- "Later in [Month]" and "[Next Month]": skip venues already in set, then add new ones
- When deduplication removes venues, a notice appears: "Plus X recurring venues already shown above" (styled as `.extended-section__dedup-notice`)
- The notice only appears in sections with `deduplicate: true` and only when at least one venue was hidden

This prevents the same weekly-recurring venue from appearing multiple times across sections.

> **A section renders exactly the venues it counts.** The header badge, the
> dedup notice and the cards are three statements about one set, and they must
> agree. `ExtendedSection` passes the deduplicated venue ids into
> `renderDayCard(date, venueIds)`; `DayCard` narrows its events to that set.
>
> This is stated because it did not hold (#206). The dedup was computed, used
> to write the badge and the notice, and then discarded — `renderDayCard(date)`
> took only the date and re-derived the full day. On 2026-08-05 the "Later in
> August" section read **"1 venue"** above a notice reading **"Plus 67
> recurring venues already shown above"** above a card listing **17 venues**,
> 16 of them from the 67 it had just placed elsewhere. Display Principle #5
> ("Balance Visibility, Don't Overwhelm") had no effect at all: the
> less-frequent shows the section exists to surface stayed buried under the
> nightly regulars.
>
> Passing the id set is unconditional, including for "Next Week" where
> `deduplicate: false` makes it every venue that day. A no-op filter is
> cheaper than a branch, and the invariant then holds without exception.

#### Implementation

- Component: `ExtendedSection` (`js/components/ExtendedSection.js`)
- CSS classes: `.extended-section`, `.extended-section__header`, `.extended-section__content`, `.extended-section--collapsed`, `.extended-section__dedup-notice`
- WeeklyView method: `renderExtendedSections()`
- `DayCard` accepts an optional `props.venueIds` (`Set<string>`); when absent it
  renders every venue scheduled that day, which is what the primary week wants
- Pinned by e2e: a section's badge equals its unique rendered venues, and a
  deduplicating section repeats nothing shown above it

### Plain-Text Printout (`?print=`, #463)

`index.html?print=<day>` replaces the app with one night's shows as plain text, ready to paste into a social media post, with a **Copy text** button and a link back to the calendar. No navigation bar, views or floating buttons are rendered.

| `<day>` | Means |
|---|---|
| `today`, `yesterday`, `tomorrow` (any case) | Counted from the calendar's Today, `displayToday()`: until 1 AM, "today" is the night under way, so at 12:30 AM Saturday `?print=today` prints Friday, matching the Today card ("Tonight Lasts Until 1 AM") |
| 8 digits, `MMDDYYYY` | That date, e.g. `?print=11272026`. It must be a real date: `02302026` is refused, not rolled into March |
| Anything else, or empty | "Can't read that date", with the accepted forms. No listing |

The text, built by `formatPrintout()` in `js/utils/print.js`:

```
Karaoke in Austin — Sunday, November 22, 2026

★ Event Name at Venue — 8:00 PM - 11:00 PM, Austin (ticketed)

• Venue — 9:00 PM - 1:00 AM, Round Rock · KJ Name (Company)
…

16 shows. Times change, so check with the venue before you go.
Full schedule: https://karaokedirectory.com
```

- **The same shows the calendar lists that night,** from `getVenueEventsForDate()`, so the post and the site cannot disagree: one-time specials first, then the rest alphabetical (Display Philosophy #1). The day-card sections (New, Updated, Featured, Verified) are on-site groupings and are not carried over.
- **Only shows that run.** A night off (an exclusion) and a card bannered "Ended" that night are left out (`printableShows()`); the calendar shows them with a banner, but a post has no banner.
- Each line carries the time range, the city, the show's effective host (`resolveHostFor()`) when there is one, and "(ticketed)" when the show is.
- A night with nothing on prints "No karaoke listed for this night." and the link.
- **Copy text** uses the Clipboard API. Where the browser refuses it, the text is selected instead and the button reads "Selected: copy it now".
- The router passes `?print=` through raw (`readLocation().print`, `null` when absent); `parsePrintDate()` decides what it means. Everything on the page is set with `textContent`.

---

## 3 Alphabetical View

**File:** `js/views/AlphabeticalView.js`

Browse all venues alphabetically, grouped by first letter.

### Layout

1. **Letter index** — quick-link buttons across the top for each letter that has venues (A, B, C...). Clicking scrolls to that letter group.
2. **Letter groups** — one section per letter, each containing:
   - Letter heading with venue count (e.g., "B — 7 venues")
   - Full-mode venue cards showing complete schedule, host info, and socials
3. **Total count** — bottom shows total filtered venue count

### Sorting

- Letters appear A–Z
- Venues within each letter sorted alphabetically by `getSortableName()`
- Articles ("The", "A", "An", etc.) moved to end for sorting: "The Highball" sorts under "H"

### Sticky Index

- The letter index bar sticks to the top during scroll
- Its height is tracked via `ResizeObserver` and stored as CSS variable `--az-index-height` so letter headings can stick below it
- **Desktop (769px+):** letters wrap across rows, centered
- **Mobile (≤768px):** letters stay on a single horizontally-scrollable row (~54px tall vs. ~131px wrapped), with 40px touch targets; the `--az-index-height` observer keeps letter headings pinned directly below the strip regardless of its height

> **Implementation note:** Alphabetical sorting uses `getSortableName()` from `js/utils/string.js`, which strips leading articles ("The", "A", "An", etc.) for sort ordering while preserving the original name for display. The sticky index height is dynamically measured via `ResizeObserver` and written to `--az-index-height` so CSS can position letter group headings below it without hardcoding pixel values.

### Empty State

If no venues match the current search/filter, displays "No venues match your search." with no letter index.

### Filtering

- Respects the "Show dedicated" toggle
- Respects the search query
- Re-renders on the `showDedicated` and `searchQuery` state keys

---

## 4 Map View

**File:** `js/views/MapView.js`

Interactive Leaflet.js map showing venue locations with marker clustering.

### Immersive Mode

When the map view is active:
- `body` receives class `.view--map`
- CSS hides the site header, footer, and navigation bar
- The map fills the entire viewport (100vh)
- Floating controls overlay the map

### Map Configuration

- **Center:** Austin, TX (`30.2672, -97.7431`)
- **Default zoom:** 11
- **Tiles:** OpenStreetMap (free, no API key)
- **Libraries:** Leaflet 1.9.4 + MarkerClusterGroup (loaded from CDN on first render)

> **Implementation note:** Leaflet and MarkerClusterGroup are loaded lazily — CDN script tags are injected on first map render, not on page load. The custom purple marker icon is created as an `L.divIcon` (CSS-styled div, not an image file). The floating venue card is managed as component-local state within MapView, not via VenueModal — `VenueModal` checks `getState('view') !== 'map'` and skips opening when the map is active.

### Marker Clustering

Markers are grouped using the MarkerClusterGroup plugin:

| Cluster Size | Icon Size | Visual |
|-------------|-----------|--------|
| 1–9 venues | 36px | Small cluster |
| 10–19 venues | 42px | Medium cluster |
| 20+ venues | 48px | Large cluster |

- **Click cluster** — smooth `flyToBounds` animation (0.8s) to zoom in on cluster bounds
- **Hover cluster** — tooltip lists venue names (up to 12, then "and X more...")

### Individual Markers

- Custom purple pin icon (30px wide, 40px tall)
- **Hover** — tooltip shows venue name
- **Click** — marker becomes selected (`.map-marker--selected`), floating venue card appears, map pans to center on marker

### Floating Venue Card

A card that appears over the map when a marker is selected. Has two states:

| State | Content |
|-------|---------|
| **Summary** | Venue name, tags, schedule, "Directions" link, "Details" button |
| **Details** (expanded) | Full location, schedule, host, socials, contact info, "Share" button |

- Close button (X) hides the card
- "Details" button expands the card and shows a back arrow
- "Back to Summary" returns to compact view
- Clicking the map background (not a marker or card) dismisses the card
- **Past one-time events are hidden** — `frequency: "once"` entries dated before today are filtered out of both the summary and detail schedule. Recurring entries always show; the modal opened from the calendar view still display the full schedule unfiltered.
- **Sizing:** full-width bottom sheet on mobile; on desktop (≥1024px) a fixed 350px-wide card anchored right (explicit width so it doesn't shrink to its content). The floating "Hide Dedicated" map control and the touch targets elsewhere are ≥44px tall.

### Exclusion Dates on the Map

When a venue has a recurring show that is **excluded on the current date** (a holiday/private-event closure — see the `exclusions` field, [Section 11](#11-venue-data-model)):

- Its **marker is dimmed** (`.map-marker--excluded`, reduced opacity) but stays visible and clickable. The dimming persists through select/deselect (selection still recolors it).
- **The floating card leads with tonight's show, when there is one** (#403, owner 2026-12-03). A venue with a show on the current date gets a "Tonight: 9:00 PM - 2:00 AM" line above its schedule, one line per show tonight, earliest first (a one-time event's name comes before its time). A venue with no show tonight, or whose show is on a night off, gets **no lead line and no "Next" line**: it shows its plain schedule, and finding another night is what the date filter is for. The line reads the current date, as the Today filter and the "Closed Today" banner do (`renderTonightLine()` in `js/utils/render.js`)
- **Seven identical nightly lines fold into one** on this card only: when a venue has a running weekly show on each of the seven weekdays with the same times, event link and ticketed flag, the card prints "Every night: 9:00 PM - 2:00 AM" once (`renderScheduleCompact(schedule, { collapseNightly: true })`). Six matching nights and one different are left as seven lines; the detail schedule table always lists every night
- Its **floating card shows a "Closed Today: [reason]" banner** (warning-colored), mirroring the Weekly view's closure banner. The reason is shown when present.

The map isn't date-scoped, so "today" (`new Date()`) is the reference date. `MapView.getTodaysExclusion(venue)` walks the schedule and returns the first entry that matches today *and* carries an exclusion for it (via `scheduleMatchesDate` + `getScheduleExclusion`).

### Floating Controls

| Control | Position | Contents |
|---------|----------|----------|
| `.map-date-filter` | Top-left, above the rest of the stack | All / This Week / Today date filter |
| `.map-controls` | Top-left | "Show/Hide Dedicated" toggle button |
| `.map-view-switcher` | Top-right | Calendar and A-Z buttons to exit map view |

### Date Filter

Three segmented buttons decide which slice of the schedule the map plots. The map
is otherwise the one view with no date dimension, which made "where's karaoke
tonight?" a question only the calendar could answer.

| Button | Plots venues with a show… | Span |
|--------|---------------------------|------|
| **All** (default) | at any point from today on | `startOfToday()` → open-ended |
| **This Week** | on any day of the week we are in | Sunday 00:00 → Saturday 23:59 (`getWeekRange`) |
| **Today** | on the current date | today → today |

- **"This week" is the calendar week, not the next seven days.** Asked on a
  Thursday, it still includes Sunday through Wednesday — the same framing the
  weekly view uses.
- **"All" is not "everything".** A venue whose only listing is a one-time event
  that has already happened drops off the map; before this filter existed it was
  plotted forever. Recurring entries always qualify, since they keep recurring.
- **Closures still count.** A show excluded on a date (see [Exclusion Dates on
  the Map](#exclusion-dates-on-the-map)) keeps its venue in the result — the
  dimmed marker and "Closed Today" banner exist to announce that, and filtering
  the venue out would suppress the announcement.
- **The map has exactly two filters** — this one and the dedicated toggle. They
  are separate gates in `updateMarkers()`, so narrowing one leaves the other
  alone. Text search is not among them ([Section 9](#9-search)).
- Selecting a filter repaints markers **in place** — the Leaflet instance is not
  rebuilt, matching the dedicated toggle's contract (see §21, #157).
- If the selected venue falls out of the plotted set, its floating card closes
  rather than describing a pin that is no longer on the map.
- State lives in `mapDateFilter` (`'all' | 'week' | 'today'`). It is deliberately
  **not** in the URL — the spans are relative to "now", so a shared `?date=today`
  link would mean something different tomorrow. It persists for the session, the
  way `showDedicated` does.
- The predicate is `venueHasShowInRange(venue, start, end)` in
  `js/services/venues.js`, reached through `getVenuesWithCoordinates({ dateRange })`.
  Bounded spans walk each date through `scheduleMatchesDate`, so the map and the
  weekly calendar always agree about what happens on a given day.

### Escape Key

- **If venue card is open** — closes the floating card
- **If no card is open** — exits map view, returns to Weekly Calendar view

### Filtering

- Respects the date filter — All / This Week / Today, see above
- Respects the "Show dedicated" toggle — re-renders markers when changed
- **Ignores the search query.** The map filters by time, not text (#217). Its
  date buttons are its search; the text box belongs to the Calendar and A-Z
  views, and the navigation bar holding it is hidden in immersive map mode
  anyway — a query carried over from the calendar used to narrow the map with
  nothing on screen to explain it or clear it
- Only venues with valid `coordinates.lat` and `coordinates.lng` appear on the map

> **Implementation note — the deep-link guard.** Leaflet is loaded from a CDN
> after the view renders, so a MapView can be destroyed while its load is still
> in flight. `app.js` used to boot `?view=map` with two `renderView()` calls (the
> `setState` notification plus the explicit call), which was exactly that case.
> Until #215 the dead instance still ran `initMap()` and claimed the live
> instance's container; the survivor threw "Map container is already
> initialized", kept `this.map` null, and every `updateMarkers()` returned early.
> The map on screen belonged to a destroyed component with no subscriptions, so
> the date filter, the dedicated toggle, and search all silently did nothing —
> but only when the map was entered by URL, which is how shared links arrive.
> `MapView.destroyed` is set in `onDestroy()` and checked before `initMap()`.
>
> **The double render itself is gone since #218** — `app.js` seeds `view` state
> before subscribing, so a deep link renders once like the default does. Both
> halves stay: the guard protects any future view that does async work in
> `afterRender()`, and an e2e test asserts a non-default deep link costs no more
> renders of `#main-content` than `?view=weekly`.

---

## 5 Navigation and Controls

**File:** `js/components/Navigation.js`

Persistent navigation bar with view switching, week navigation, search, and filters.

### View Switcher Buttons

| Button | Icon | Label | Action |
|--------|------|-------|--------|
| Weekly | Calendar icon | CAL | Switch to weekly view |
| A-Z | List icon | A-Z | Switch to alphabetical view |
| Map | Map icon | MAP | Switch to map view |
| Bingo | Grid icon | BINGO | Navigate to `bingo.html` |

- Active view button highlighted with `.nav-btn--active` (blue background)
- Bingo is a navigation link, not a view switch

### Week Navigation

Only visible when `view === 'weekly'`:
- **Left chevron** — previous week
- **Right chevron** — next week
- **Center text** — week range (e.g., "Jan 15 - Jan 21, 2026")
- **"Today" button** — only shown when not viewing the current week; jumps back to current week

### Search Input

Visible inline on desktop **and phablets** (561px+). On phones (≤560px) the input collapses behind a magnifying-glass toggle button — see Section 9 (Search) for full behavior.

### Dedicated Venue Filter

Always visible. Label reads "Show dedicated venues" on desktop/phablet, compact "Dedicated" on phones (≤560px). See Section 10 (Filtering) for full behavior.

### Responsive Layout Tiers

The navigation has three tiers, sharing the desktop markup:

| Tier | Width | Layout |
|------|-------|--------|
| **Desktop** | 769px+ | Single roomy bar; labeled tabs; inline search; full toggle label |
| **Phablet** | 561–768px | Desktop-style labeled nav — tabs + week nav on row one, inline search + toggle on row two (~115–130px) |
| **Phone** | ≤560px | Compact two rows (~102px, sticky): icon-only tabs (40px min-height) on row one; week nav + compact "Dedicated" toggle + search toggle button on row two (wraps to a third row when the "Today" button is present) |

On phones, the search toggle button (40×40, `aria-expanded`) expands the search input as a full-width row and focuses it. The row stays open while a query is active (including across re-renders). Collapsing via the toggle also **clears any active query** so a filter can never remain applied while its input is hidden.

### Navigation Height Tracking

The navigation bar's height is tracked by a `ResizeObserver` and stored as CSS variable `--nav-height`, used for sticky positioning in child views.

---

## 6 Venue Cards

**Compact card order (#230):** venue name, tags, event name, announced marker (#263), time, "also" nights, address, host, and — under `?fresh=1` only — the freshness line. The name is the card's anchor — `--font-size-xl` at weight 700 — and the tags sit directly beneath it, separated by `--spacing-xs` where the gap below the tags is `--spacing-sm`, so name and tags read as one unit and the details below as another. The A-Z full card inherits the same name size.

**File:** `js/components/VenueCard.js`

Venue cards appear in two modes depending on context.

### Compact Mode

Used in: Weekly Calendar day cards, Map floating card summary.

Displays:
- **Venue name** — clickable button
- **Special event indicator** — star icon + event name (for `frequency: "once"` events). If `eventUrl` is set, event name is a link. Adds `.venue-card--special-event` class and injects `special-event` tag.
- **Ticketed indicator** (#390) — a show whose entry has `ticketed: true` gets a derived **Ticketed** badge in the tag row, after Special Event and before the venue's own tags. Its event link, when it has one, carries the ticket icon and the title "Tickets" in place of "Event page". Recurring and one-time shows alike; a show without the flag is unchanged.
- **Announced marker** (ADR-015, #275) — bullhorn icon + "Announced", styled like the event-name line (`.venue-card__announced`), on the card for the night the show's `lastVerified` names. Since that field *is* the confirmed night, the test is a date equality (`isAnnouncedOn()` in `js/utils/date.js`) with no evidence level to consult and no special case for one-time shows. The one per-occurrence signal besides the star, and public for every visitor by decision — "this one is confirmed for tonight" is what a calendar is for. Per occurrence, not per entry: the same show's other nights stay plain until something confirms them (§11 "Show Verification").
- **Frequency + time** — clock icon + frequency label + time range. Format: "Every Friday · 9:00 PM - 1:00 AM" or "First Saturday · 9:00 PM - 1:00 AM". Frequency label is wrapped in `.venue-card__frequency` span with muted color. Skipped for `frequency: "once"` events (they already have event name line). If `eventUrl` is set (and not already shown as special event link), shows arrow link icon.
- **Additional schedule indicator** — Shows which other days/dates a venue has karaoke, replacing the old "+N more" count. Format depends on schedule composition:
  - **"Everyday"** — When all 7 weekdays are covered by `frequency: "every"` entries. No icon, just the text.
  - **"Also [days]"** — For 2–6 additional entries. Calendar-days icon + comma-separated abbreviated day names: "Also Tue, Wed". Ordinal frequencies include prefix: "Also 2nd & 4th Fri". One-time events show abbreviated date: "Also Mar 15" — past one-times are omitted (see §2).
  - Same-day ordinals are grouped with "&": "2nd & 4th Fri" instead of "2nd Fri, 4th Fri".
  - Only shown when `showSchedule` is true and venue has more than one schedule entry.
  - CSS class: `.venue-card__more-nights`.
- Both the frequency label and "Also ..." indicator are produced by `getScheduleContext()` in `js/utils/render.js`.
- **Address** — location icon + full address as Google Maps link
- **Host** — "Presented by [host display]" for the **show being rendered**, resolved with `resolveHostFor(venue, scheduleEntry)`: the entry's own host if it has one, otherwise the venue-level host. The card read `venue.host` until #223, so a venue whose hosts all live on schedule entries showed no host line at all, and one with both a venue host and an override would have shown the wrong one
- **Tags** — color-coded badge list

### Full Mode

Used in: Alphabetical View.

Displays everything in compact mode plus:
- **Complete schedule** — all schedule entries listed (not just the one matching today)
- **Host section** — full host name, company, website
- **Social links** — all venue social media icons
- **Active period notice** — if venue has active period

### Debug Info

When debug mode is enabled (`?debug=1`), compact cards show the schedule match reason at the top (e.g., "Every Friday", "First Saturday"). A show with its own lifespan (§11 "Show Lifespan") adds it: "Every Tuesday · until 2026-10-14", "Every Thursday · from 2026-10-15" — so a switch can be checked by eye without the public page saying it is coming.

### Click Behavior

- Clicking the venue name button emits `VENUE_SELECTED`
- Clicking links (address, social, event URL) opens the link directly without triggering venue detail
- In Weekly and Alphabetical views, clicking anywhere on the card (except links) also triggers `VENUE_SELECTED`

> **Implementation note:** Compact cards are rendered via `renderVenueCard()`, which creates a temporary VenueCard instance, calls `template()`, and returns the HTML string — no persistent component instance is kept. The **caller supplies the schedule entry**: `getVenueEventsForDate()` emits one `{venue, schedule}` pair per matching entry, and `DayCard` passes that entry straight through, which is why a venue with two shows on one date renders two cards with the right time on each. Full-mode cards (Alphabetical view) render all schedule entries. The `formatHostDisplay()` function from `js/utils/render.js` generates the compact "Presented by" line.

> **Presented By, in detail views.** `renderHostSection(venue, …)` takes the venue, not a host, and enumerates both scopes via `getVenueHosts()`. It took `venue.host` until #223, which left The Highball — no venue-level host, seven one-time shows each with its own host ref — with no block at all on the modal, the desktop pane, the map card and the A–Z full card, all four of which share `renderVenueDetailSections`. Hosts are deduplicated by display identity, since `hydrateVenues` builds a fresh object per entry from the registry refs. When a venue has more than one distinct host each block names the shows it covers, so several hosts never read as one host for everything; a lone host gets no attribution because it covers everything. Per-show `website` and `socials` now reach the page, which they never did through the schedule table's Host column (it renders `escapeHtml(formatHostDisplay(...))`, text only).
>
> This note previously described a `getScheduleForDate()` selector inside the card, "which prioritizes `once` entries over recurring entries for the matching date." That function existed but was unreachable, and it did not do what the sentence claimed — it matched on weekday alone with no frequency check, then fell back to `schedule[0]`. It was deleted in #160 rather than fixed, because the real selection had already moved to the service layer.

---

## 7 Venue Detail (Mobile Modal)

**File:** `js/components/VenueModal.js`

Modal overlay for viewing venue details, at every screen width. Wide screens had a side pane (§8) until #368.

### When It Opens

The modal opens only when ALL of these conditions are met:
- A `VENUE_SELECTED` event fires
- The current view is **not** the map view (map uses its own floating card)

> **Implementation note:** The open guard in VenueModal checks `getState('view') !== 'map'`; its `window.innerWidth < 1400` check went with the side pane (#368). Schedule tables, host sections, and active period notices are rendered using shared utilities from `js/utils/render.js` (`renderScheduleTable()`, `renderHostSection()`, `renderActivePeriod()`) — the same functions used by MapView's expanded card.

### Content Sections

| Section | Content |
|---------|---------|
| Closure banner | "Closed Today: [reason]" warning banner at the top, shown only when the venue is excluded on the current date (§11 Schedule Exclusions) |
| Header | Venue name, event name (if special event), tags |
| Location | Full address, "View Map" button, "Directions" button, "Share" button |
| Schedule | Schedule table (all entries) + active period notice + "Upcoming closures" list (closures less than 30 days ahead on nights the show runs, #380 §6) if applicable. Under `?fresh=1` (§18) the table gains a Verified column when any show here is verified |
| Host | Host name, company, website, social links |
| Social Media | Venue social links (if any) |
| Contact | Phone number link (if venue has phone field) |

Schedule tables, host sections, and active period notices are rendered using shared utilities from `js/utils/render.js`.

On small phones (≤480px) the modal's schedule table collapses from a 4-column grid (Day/Time/Host/Note) into stacked label/value cards: the thead is hidden, each row becomes a block, the day cell is the bold title, and Time/Host/Note are labeled via `data-label` (`::before`). Empty cells (e.g. a show with no note) are hidden rather than showing a bare label. Above 480px it renders as a normal table. `data-label` attributes are emitted by `renderScheduleTable()` for all surfaces but only consumed by this modal breakpoint.

### Close Triggers

1. Click the close button (X)
2. Click the backdrop overlay
3. Press Escape key

### Scroll Lock

When the modal is open, `document.body.style.overflow = 'hidden'` prevents background scrolling. Restored on close.

### Events Emitted

- `VENUE_CLOSED` when closing

A `MODAL_OPEN` emit on open was removed in #157 - nothing listened for it.

---

## 8 Venue Detail (Desktop Pane) — removed

**Removed in #368**, with the 1400px breakpoint. `VenueDetailPane` was a sticky right sidebar shown at 1400px+, with the modal suppressed there. Wide screens now fall back to the 769px+/1024px layout and open the modal (§7) like tablets do. The section number is kept so references to §8 still resolve.

> **Implementation note (#161):** `renderVenueDetailSections()` emits one block, `.venue-detail__*`, on the three surfaces that use it — the modal, the map's expanded card, and the A–Z full card (the desktop pane was a fourth until #368). Each caller adds `.venue-detail` plus an optional surface modifier to its own wrapper:
>
> | Surface | Wrapper classes |
> |---|---|
> | Mobile modal | `.venue-modal__content venue-detail` |
> | Map expanded card | `.map-venue-card__detail-content venue-detail venue-detail--compact` |
> | A–Z full card | `.venue-card--full venue-detail venue-detail--inline` |
>
> The renderer previously took a `classPrefix` and the four callers passed four different ones, so the same markup came out under four names and the stylesheet carried a 4×17 matrix to dress them alike. Wrappers, headers, titles and close buttons stay per-surface — those genuinely differ and are not the renderer's markup.

### State

- Listens to `VENUE_SELECTED` - updates with venue data
- Listens to `VENUE_CLOSED` - clears to empty state

A `VENUE_DETAIL_SHOWN` emit was removed in #157 - nothing listened for it. Card highlighting is applied by the `VENUE_SELECTED` handler in `app.js`.

---

## 9 Search

A search bar in the navigation filters venues in the two list views — Weekly and
Alphabetical. The Map is not one of them: it filters by time instead ([Section
4](#date-filter)), and its immersive mode hides the navigation bar the input
lives in.

### Search Input

Located in the Navigation component. Visible inline on desktop and phablets (561px+); on phones (≤560px) hidden behind a magnifying-glass toggle button in the navigation bar.
- **Placeholder:** "Search venues, tags, hosts..."
- **Clear button** (X icon) appears when search has text; clicking clears input and refocuses it
- Typing updates the `searchQuery` state; the views subscribe to that key
- **Phone toggle (≤560px):** opening expands the input as a full-width row and focuses it; closing the toggle while a query is active clears the query (prevents invisible active filters). The row stays expanded while a query is active.

### What Search Matches Against

Search is case-insensitive substring matching, and it is **per show** (#380 §7, owner 2026-11-05). A show matches if the query appears in any of the fields below. The venue's own facts (name, city, tags, dedicated) match every show there; a host matches only the shows that host runs: the show's own host, else the venue's (the full-swap rule, `resolveHostFor()`). Searching one KJ therefore lists only that KJ's nights, not another KJ's nights at the same venue (Wicked Wings: DEB-O-RAH on Tuesdays, Isaac Moreno at the weekend). A venue host whom every show overrides hosts nothing and matches nothing.

| Field | Example query | Matches |
|-------|--------------|---------|
| Venue name | "highball" | "The Highball" |
| City | "round rock" | Venues in Round Rock |
| Host name | "johnny" | The shows hosted by someone named Johnny |
| Host company | "sing" | The shows run by a company containing "sing" |
| Tag ID | "lgbtq" | Venues tagged `lgbtq` |
| Tag label | "Dive Bar" | Venues tagged `dive` (label: "Dive Bar") |
| "dedicated" or "karaoke" keywords | "dedicated" | Venues with `dedicated: true` |

### Search Behavior by View

- **Weekly:** Day cards with no matching shows collapse to `.day-card--empty`. Days with matches show only matching shows, filtered one by one in `getVenueEventsForDate()`, so the footer count and the extended sections' counts and dedup follow. Extended sections also filter to show only matching venues (see [Section 2: Extended Sections](#extended-sections)).
- **Alphabetical:** A venue is listed when its facts match or a show it lists (`listedEntries()`, §11: running, ending, or recently ended) has a matching host; a host whose show has dropped off, or not yet started, does not match. Letter groups only show matching venues. Letters with no matches disappear. Empty results show "No venues match your search."
- **Map:** Not filtered by search at all (#217). `MapView` does not subscribe to `searchQuery`, and `getVenuesWithCoordinates()` takes no such option — the option was removed rather than left accepted-and-ignored, so wiring search back in has to be a deliberate change in the service, not a silent one at a call site. The map's filters are the date buttons and the dedicated toggle.

### Extended Sections and Search

The Weekly view's extended sections (Next Week, Later in Month, Next Month) are always visible — see [Section 2: Extended Sections](#extended-sections) for full details. When a search query is active, the extended sections filter to show only matching venues, just like the current week's day cards.

### Preservation of Input Focus

The Navigation component does **not** re-render when search changes, to preserve keyboard focus in the input field. Only the views re-render.

> **Implementation note:** Navigation updates `searchQuery` state but does NOT subscribe to it — that would re-render Navigation, destroying and recreating the input element and losing keyboard focus mid-typing. The views subscribe to `searchQuery` directly and call `this.render()` themselves. (Before #157 they reached it via a `FILTER_CHANGED` event instead, which also fired for every other filter change.) The search matching logic lives in `js/services/venues.js`: `showMatchesSearch(venue, entry, query)` for one show (name, city, tags by ID and label, dedicated keyword, then that show's host and company), and `venueMatchesSearch(venue, query)` for the A–Z list, built on it (#380 §7).

---

## 10 Filtering

### Dedicated Venue Filter

- **UI:** Checkbox labeled "Show dedicated venues" in Navigation
- **Default state:** `showDedicated: true` (dedicated venues are shown)
- **When unchecked:** Venues with `dedicated: true` are excluded from all views
- **Map view:** A floating "Show/Hide Dedicated" button replaces the checkbox

### Active Period Filtering

Venues with an `activePeriod` field only appear when the current date falls within `activePeriod.start` and `activePeriod.end` (inclusive). This is automatic — no user control.

A schedule entry can carry its own `activePeriod` too — the show's lifespan (§11 "Show Lifespan", ADR-016). The same rule at the other level: outside its window the show does not appear.

### KJ Index (`?kj=all`)

- **URL-driven:** `index.html?kj=all` renders `KJIndexView` — an alphabetical directory of every unique KJ name in the dataset.
- **Source:** Walks every active venue and collects names from `venue.host.{name,company}` and per-show `schedule[N].host.{name,company}`. Case-insensitive de-dupe (display name preserved from first occurrence).
- **Each entry:** KJ name + venue count, linking to `?kj=<encoded name>` (real anchor — page reloads into `KJDossierView`).
- **Two sections:** "Companies" (each a clickable parent with its KJs nested beneath) and "Independent KJs" (no company recorded).
- **Sorting ignores stage titles.** Entries sort on `getSortableHostName()` from `js/utils/string.js`, which strips a leading `KJ`/`DJ`/`MC` and then applies the same article handling as venue names. Display is unchanged — this is the sort key only. Without it, sorting is literal and scatters people by prefix: "KJ Armando and Paola" lands eight rows from "Armando", and "DJ Cysum & Mo" files under D instead of C.
- **Filter box:** matches **both** KJ and company names as you type, so either half of what a visitor remembers finds the row. A company stays visible if it matches *or* any of its KJs does; when only a KJ matches, the company is shown with just that KJ beneath it (searching "Stephanie" surfaces her via Starling Karaoke). Sections with no surviving rows hide entirely; when nothing matches, "No KJ or company matches that." Filtering is done in the DOM rather than by re-rendering, so the input keeps focus and caret position between keystrokes.
- **Chip:** Reads "All KJs" (special-cased) instead of the literal "all". × exits to weekly view.
- **Empty state:** "No KJs found in the directory." (renders when data has zero host fields populated).

### KJ Dossier (`?kj=<id>`)

- **Audience:** KJs auditing their own listings ("what do I have up on karaokedirectory?"). Not a customer-facing filter.
- **URL-driven:** Append `?kj=<id>` to `index.html` (e.g. `index.html?kj=xpider-cantu`). Discoverable via `?kj=all`, whose every link carries an id.
- **Match scope — id first, exactly.** The value is a `kjs`/`companies` registry id, matched against `host.kjId`/`host.companyId` on the venue and on each schedule entry. A value that is *not* a known id falls back to case-insensitive substring matching on host names, so links shared before #124 Phase 5 keep working. Does NOT match venue name, city, tags, or event names.

> **Why ids.** A substring cannot identify an entity. `?kj=armando` matched both
> "Armando" and "KJ Armando and Paola" — two different KJs on one dossier — and
> `?kj=karaoke` matched 23 venues across 13 distinct hosts, because most company
> names contain the word.
>
> An id query is answered **by id alone**, never falling through to the substring
> pass. That matters more than it looks: `armando` is a valid id *and* a substring
> of the duo's name, so a fallback would have kept matching a venue hosted only by
> the duo. See the ADR-007 amendment.
>
> The dossier title and the nav chip resolve the id back to a display name, so a
> visitor sees "KJ: Xpider Cantu", not the slug.
- **Replaces the normal views:** `KJDossierView` renders in place of weekly/alphabetical/map. Navigation collapses to a minimal bar showing just the `KJ: <name>` chip (the resolved name, not the id) with a × close button (clearing the chip exits dossier mode and strips `?kj=` from the URL).
- **Layout per venue:**
  - Venue name + address
  - All recurring slots that belong to this KJ (one entry per slot, sorted Sunday → Saturday)
  - All upcoming one-time events that belong to this KJ (sorted chronologically, with weekday + date + time + event name). Past one-times are excluded.
- **Multi-host venues:** Only entries whose per-show host matches the KJ are shown. A venue with 4 events split 2/2 between two KJs shows only that KJ's 2 entries in their dossier.
- **Empty state:** "No venues currently listed" with a hint to check spelling or contact the directory.
- **State:** `hostFilter` key. URL ↔ state sync via `history.replaceState`. Re-renders the view (not just the data) on change, because dossier and normal views are different view classes.

### Filter Event Flow

1. User changes filter (dedicated toggle, search input) or loads a URL with `?kj=`
2. State updated (`showDedicated`, `searchQuery`, or `hostFilter`)
3. `state.js` notifies that key's subscribers
4. Each subscribing view re-renders once with filtered results

---

## 11 Venue Data Model

**Source files:** `js/data.json` (the single venue data file — #102/ADR-006, fetched directly by the browser per ADR-008), Supabase tables `venues` and `tags` (future runtime source of truth — currently disabled). Dev scripts, the curator, and the browser all read `data.json`.

The shape `{ tagDefinitions, listings }` is the contract — both the local file and the Supabase service expose data this way. See [Storage and Data Flow](#storage-and-data-flow) below for how the two stay in sync. The full venue object schema lives in [`schema/venue.schema.json`](../schema/venue.schema.json) — see ADR-005.

### Venue Object Schema

```
{
  id                    string        REQUIRED  Unique, lowercase, hyphenated slug
  name                  string        REQUIRED  Venue display name
  active                boolean       OPTIONAL  Default: true. Set false to hide venue.
  dedicated             boolean       REQUIRED  true if karaoke-only venue
  tags                  string[]      OPTIONAL  Array of tag IDs (e.g., ["lgbtq", "dive"])

  address               object        REQUIRED
    address.street      string        REQUIRED
    address.city        string        REQUIRED
    address.state       string        REQUIRED
    address.zip         string        OPTIONAL

  coordinates           object        OPTIONAL  Required for map view
    coordinates.lat     number        Latitude (-90 to 90)
    coordinates.lng     number        Longitude (-180 to 180)

  schedule              object[]      REQUIRED  At least one entry

    Recurring entry:
      frequency         string        "every", "first", "second", "third", "fourth", "last"
      day               string        Full day name, capitalized (e.g., "Friday")
      startTime         string        24-hour format "HH:MM"
      endTime           string|null   24-hour format "HH:MM" or null (open-ended)
      eventUrl          string        OPTIONAL  Link to event page
      exclusions        array         OPTIONAL  Dates this show is skipped (see "Schedule Exclusions")
      activePeriod      object        OPTIONAL  The show's lifespan — { start?, end? }, at least one (see "Show Lifespan")
      socials           object|null   OPTIONAL  Event-level social links (same shape as venue `socials`)
      lastVerified      string        OPTIONAL  "YYYY-MM-DD" — the show date the latest evidence confirms; may be in the future (see "Show Verification")
      created           string        OPTIONAL  "YYYY-MM-DD" — the day this show was added (see "Created and Featured")
      featured          true|object   OPTIONAL  A featured placement — true, or { start?, end? }, at least one (see "Created and Featured")
      ticketed          boolean       OPTIONAL  True when getting in needs a ticket (#390). Drives the derived Ticketed badge; no price is stored
      changed           string        OPTIONAL  "YYYY-MM-DD" — when the show's details last changed (a Split or a correction); see "Created, Changed and Featured"

    One-time entry (no activePeriod — its date is its whole life):
      frequency         string        "once"
      date              string        "YYYY-MM-DD"
      startTime         string        24-hour format "HH:MM"
      endTime           string|null   24-hour format "HH:MM" or null
      eventName         string        OPTIONAL  Display name for the event
      eventUrl          string        OPTIONAL  Link to event page
      socials           object|null   OPTIONAL  Event-level social links (same shape as venue `socials`)
      lastVerified      string        OPTIONAL  "YYYY-MM-DD" — the show date the latest evidence confirms; may be in the future (see "Show Verification")
      created           string        OPTIONAL  "YYYY-MM-DD" — the day this event was added (no `featured`: specials are already pinned)

  created               string        OPTIONAL  "YYYY-MM-DD" — the day this venue was added (see "Created and Featured")

  activePeriod          object        OPTIONAL  Limits when venue appears
    activePeriod.start  string        "YYYY-MM-DD"
    activePeriod.end    string        "YYYY-MM-DD"

  host                  object|null   OPTIONAL  Two accepted forms — see "Host Registries" below
    Registry ref (preferred, ADR-007) — at least one id required:
      host.kjId         string        OPTIONAL  Key into the top-level `kjs` map
      host.companyId    string        OPTIONAL  Key into the top-level `companies` map
    Legacy inline (accepted during the migration window):
      host.name         string        OPTIONAL  Individual KJ name
      host.affiliation  string        OPTIONAL  Parent company/org (e.g. "Starling Karaoke")
      host.website      string        OPTIONAL  Host/KJ personal website
      host.socials      object|null   OPTIONAL  KJ/host social links (same shape as venue `socials`)

  socials               object|null   OPTIONAL
    socials.website     string        OPTIONAL
    socials.facebook    string        OPTIONAL
    socials.instagram   string        OPTIONAL
    socials.twitter     string        OPTIONAL
    socials.tiktok      string        OPTIONAL
    socials.youtube     string        OPTIONAL
    socials.bluesky     string        OPTIONAL

  phone                 string        OPTIONAL  Venue's public phone — tel: link in detail views (venue line only, not KJ/host or curator-internal)
}
```

### City Registry

`address.city` is a closed vocabulary, checked the same way tags and host refs are. `js/data.json` carries a top-level `cities` map alongside `tagDefinitions`, `kjs` and `companies`:

```javascript
cities: {
  "austin":      { name: "Austin" },
  "round-rock":  { name: "Round Rock" }
}
```

- `validate-data.js` **fails** on any `address.city` not in the map, with a nearest-match hint (the same affordance the tag check has — a wrong city is usually one edit from a right one).
- Ids are stable so a city can become a link target rather than a string ([ADR-011](adr/011-entity-link-contract.md)). **Nothing links to one today**; the id exists so adding that later is not another migration.
- The registry is closed because the frame is fixed at Austin-metro, which makes the legal set finite and knowable.

> **What free text cost.** 19 distinct strings covered 17 actual cities.
> `"Hutto/Round Rock"` (zip 78665 — Round Rock's) and `"Lake Travis"` (a lake;
> zip 78734 is Lakeway) had lived there for as long as the field existed, and
> nothing could see them. Both folded in when the registry was built (#170).

> **`address.neighborhood` was removed in #170.** It was populated on 5 of 80
> venues, one of its three values ("Hutto") was a city, and every page's meta
> description advertised "search by name or neighborhood" — a promise that
> worked for 6% of the directory. Gone from the schema, `venueMatchesSearch`,
> `filterVenues`, `getNeighborhoods()`, the submit payload, and the meta text.

### Host Registries

Who runs a show is stored once, in two top-level maps alongside `tagDefinitions`, and referenced by id — the same indirection `tags[]` already uses. See [ADR-007](adr/007-host-registry-normalization.md).

```
kjs                     object        OPTIONAL  id → { name, website?, socials? }   People and named acts
companies               object        OPTIONAL  id → { name, website?, socials? }   Karaoke companies
```

A **host ref** is the pair `{ kjId?, companyId? }`, with at least one id present:

| Recorded as | Means |
|---|---|
| `companyId` only | A company runs the night; the KJ is unrecorded or rotates |
| `kjId` only | An independent KJ |
| both | That KJ, working under that company, at that show |

**The KJ↔company association lives on the show, never on the registry entries.** A KJ has no stored company and a company has no stored roster, so one person can work under different companies at different venues, and "which KJs does this company field?" is derived by scanning shows. Derived rollups can go stale only when the shows do, which matches the directory's "the week is the heartbeat" stance.

**Specificity overrides:** a ref on a schedule entry fully replaces the venue-level ref for that show (no field-level merge), the same rule the legacy inline host already followed. Effective host = `entry.host ?? venue.host`.

**Hydration:** `hydrateVenues()` in `js/utils/hosts.js` resolves refs at load time inside `initVenues()`, producing the legacy display shape `{ name, affiliation, website, socials }` — KJ fields win, the company fills gaps (a KJ with no website of their own shows the company's). Views, components, search, and the KJ pages therefore only ever see one host shape. The resolved object also carries `kjId`/`companyId` for id-aware consumers.

**Current state:** `data.json` is migrated — 24 KJs, 18 companies, every host stored as a ref (#124 Phase 2, via `scripts/migrate-hosts.js`). The external curator is migrated too and exports refs (#124 Phase 4). The schema still accepts the legacy inline form, because `submit.html` continues to emit it for curator reconciliation (#124 Phase 3 remains open); venues carrying no refs pass through hydration untouched. `submit.html` emits the legacy inline shape for curator reconciliation. Unresolvable ids fail `validate-data.js` (and warn in the console at runtime, rendering what resolved rather than dropping the host block). Unreferenced or same-named registry entries are reported as non-fatal validator warnings.

### Schedule Exclusions

A recurring schedule entry may carry an `exclusions` array listing dates on which that show does **not** happen (holiday closures, private events, one-off cancellations). **Each item is an object**; `reason` is optional:

```
exclusions: [
  { date: "2026-12-25" },                    // no reason given
  { date: "2026-12-26", reason: "Repairs" }
]
```

> A bare `"2026-12-25"` string used to be documented here and in CLAUDE.md as an
> accepted shorthand, and `getScheduleExclusion` read it — but the schema
> requires an object with `additionalProperties: false`, so **following the
> documentation failed CI**. Confirmed live: the validator reports
> `exclusions/0 — must be object` and exits 1. The shorthand is gone from the
> code and both documents (#169).

- An exclusion **suppresses** the recurring occurrence on that date, but the schedule still "matches" the date — so the venue renders with a **closure indicator** rather than disappearing (users hunting for it still find it in place).
- Helpers in `js/utils/date.js`: `getScheduleExclusion(entry, date)` (per-entry), `getVenueExclusionForDate(venue, date)` (venue-level — is it closed on a given date?), and `getUpcomingExclusions(venue, days = UPCOMING_CLOSURE_DAYS, currentDate)` (future closures within a window, today excluded).
- **Display by surface:**
  - **Weekly calendar** (§2) — dimmed card with a "Closed" banner on the excluded date
  - **Map** (§4) — dimmed marker; "Closed Today: [reason]" banner and the "Upcoming closures" line in the floating compact card (#380 §6)
  - **Detail modal / map expanded card** (§7) — "Closed Today: [reason]" banner plus an "Upcoming closures" list (e.g. "Jun 20 (Holiday), Jun 27")
  - **"Upcoming closures"** (#380 §6, owner) lists closures after today and **less than 30 days ahead** (`UPCOMING_CLOSURE_DAYS`; day 30 is outside, like the site's other 30-day windows), read against the current date. Only a night the show would actually run counts (`scheduleMatchesDate()`): a closure on a night off its pattern, outside its lifespan or after its final show closes nothing and is never listed. Generated pages carry no closures.
- Exclusions are **interruptions inside a show's life** — a holiday, a temporary closing. A show's start and end belong in its `activePeriod` ("Show Lifespan" below), not in a run of exclusions. An exclusion outside that window can never apply: it is left out of "Upcoming closures" and the validator warns about it.

### Show Lifespan

A recurring schedule entry may carry its own `activePeriod`: the show's **known first night** (`start`) and the day it **ended as of** (`end`), each written when the real-world date becomes known (ADR-016, #288). `end` is any day — often the day the owner found out — never asserted to be a night the show ran (#380, #383). The same field and shape as the venue-level one, and the same helper evaluates both (`isActiveOn()` in `js/utils/date.js`).

```
{ frequency: "every", day: "Tuesday",  startTime: "21:00", activePeriod: { end: "2026-10-14" } },
{ frequency: "every", day: "Thursday", startTime: "21:00", activePeriod: { start: "2026-10-15" } }
```

- **Either bound alone, never backfilled.** At least one of `start` / `end`; a missing bound is open. No `start` means "running since before we knew" — the honest reading of every entry that predates the field. The date an entry was added is not the date the show started, so it is never written as one.
- **A change is an end plus a start; a correction is an edit.** When a show moves nights, changes host or changes time **on a date**, the old entry gets `end` (the day before) and a new entry opens with `start`. When a fact was simply wrong, it is edited in place with no dates. The new entry is a new show: confirmations (`lastVerified`) do not carry across.
- **Not allowed on `once` entries** — the schema rejects it. A one-time event's date is already its whole life.
- **The final show** (#380, owner 2026-11-05). Only a real ending has one: a recurring show with an `end` and no entry at the same venue starting the day after (that is a Split, a change rather than an ending). It is the **latest night on or before `end` that the show ran** — its cadence, inside its lifespan, skipping nights off (`finalShow()`, built on `lastOccurrenceOnOrBefore()`). **Derived, never stored.** If `end` is a show night it is the final show; if not, the previous night on the cadence (Alcove's Tuesday show, ended as of Thu Nov 5 → final show Tue Nov 3). If no night falls in the window it falls back to `end`.
- **Ended shows are labelled** (ADR-020, #373, #378, #380, amending the next point). Counted from the **final show**, not from `end`. **Each calendar card answers for its own night** (week and extended sections):
  - **Card dated after the final show** (rule 1): listed on the nights the show would have run within **14 days** of the final show (`ENDED_GRACE_DAYS`), **plus always the first such night** (`firstMissedNight()`), with a diagonal **"Ended"** banner — whatever the current date, so an ending entered ahead of time banners those nights at once. The first missed night means a monthly show still gets one "Ended" card (a first-Friday show ended as of Nov 5 has final show Oct 2, and Fri Nov 6 still reads Ended). After that, nothing.
  - **Card dated on or before the final show** (rule 2): reads normally until the **current date is past the final show**, then "Ended" — its past nights included. A final show tonight reads normally tonight.
  - So a future ending reads normally on its own nights and "Ended" on the nights after, at the same time; and an ending found out late goes quiet on its own, because its final show and grace are already in the past. `isEndedOn()` decides a card; `hasEnded()` (the current date is past the final show) and `isEndedNight()` (rule 1) in `js/utils/date.js`; `getVenueEventsForDate()` lists the rule-1 nights. Debug mode says "Ended: final show Nov 3". Surfaces with no date label it too (below).
- **No announcement of a start.** Nothing public says "moving to Thursdays" or "starting Oct 15"; a switch simply happens on its date. A known ending is the one exception, by the owner's decision (#380 §5): the surfaces with no date say "Ending on <final show>".
  - **Surfaces that ask about a date answer for that date** — the weekly calendar, the extended sections, the map's date filter, `nextOccurrence()` and `lastOccurrenceOnOrBefore()`. The check lives in `scheduleMatchesDate()`, so all of them inherit it. The "Also" line on a calendar card reads other shows as of the card's date (§2).
  - **Surfaces with no date of their own answer for the current date** — the detail schedule table on all four surfaces, the map compact card, the "Presented By" section, search's per-show host match, the KJ index and dossier, and the generated `/venue/`, `/kj/` and `/company/` pages. They list what `listedEntries()` returns (#380 §5, ADR-020 §6), each with its state:
    - **running** — runs today with no known ending: no label. The old half of a Split is running until its end and is never labelled.
    - **ending** — a known ending whose final show is today or ahead: **"Ending on Nov 24"** (its final show).
    - **ended** — its final show has passed: **"Ended"**, for the window the calendar banners nights in (14 days after the final show, or its first missed night if later), then dropped.
    - Left out: a show that has not started (it waits for its first night rather than being announced), an ended show past its window, a Split's old half past its end.
    - The label is a small muted badge (`.schedule-state`, `renderListedState()`), never "Closed": that word is for one-night closures. The host of a listed show stays in the host section and the KJ views until the show drops off. The map's **All** filter keeps a venue whose only show is listed as Ended; Today and This Week are unchanged. A generated page reads the build date, so its labels are true as of the last deploy, and an ended show there carries no event markup (`build-pages.js` loads `listedEntries()` from `js/utils/date.js` rather than mirroring it).
    - This mirrors venue-level `activePeriod`, which the calendar checks for its date and the A–Z and map check for today. `activeEntries()` (running only) remains for the card-dated "Also" line.
  - **Accepted cost:** during the lookahead the calendar can show the new show while its detail table still lists the old one, because the table knows only today. The card itself names the right night, and the disagreement ends on the switch date.
- **Ended shows are removed 30 days after their final show** (`PRUNE_AFTER_DAYS`, `pruneDueFrom()`; #380) — the grace a spent one-time event gets after its date (#169). For the old half of a Split, which has no final show in the Ended sense, the same rule gives the last night it ran. No history of shows is kept, in the public file or the curator master; git holds what was published. For those 30 days an ended show still renders on past dates (this week's collapsed days, a week navigated back). Removal is **flagged, never automatic**: the curator lists what is due and removes it only when asked.
- **Validation** (`scripts/validate-data.js` — the constraint layer while `data.json` stands in for a database):
  - `start` after `end` **fails**, at both levels.
  - A show more than 30 days past its final show is a **warning**: remove the entry. The message gives both dates ("ended as of Nov 5 (final show Nov 3)"). The validator mirrors the rule with its own `entryRunsOn`, and `STALE_ONCE_DAYS` mirrors `PRUNE_AFTER_DAYS` (a unit test keeps them equal). Warned, not failed — a date-driven failure would turn CI red on a day nothing changed.
  - An exclusion outside its show's window is a **warning**: it can never apply.
  - Two recurring entries at one venue with the same frequency and day whose windows overlap are a **warning** — two lives of one slot alive on the same nights, usually a change that opened the new entry without ending the old one. Start time is not part of the key, so a change of time is caught too.
  - An active venue with no show running today but one starting later is a **warning**: its schedule lists nothing until then. Right between KJs; for a venue that has not opened yet, the venue's own `activePeriod` keeps it hidden instead.
  - A `lastVerified` night outside the window is caught by the existing "not a night this show runs" check, which honours the lifespan.
- **JSON-LD:** a recurring show's `Schedule` is bounded by the tighter of the venue's and the show's windows (§22).
- **Written by the curator** (§16), in its show action panel (#332) — a first night in *Correct it*, an end in *Ended* ("ended as of", any day; was *Last night* until #383), and *Changes from…* (the **Split**) for a change on a date, which ends the show the day before and opens a new one starting that day, confirmed for its first night. A **"To prune"** list on the curator's Today screen (#333) lists every show more than 30 days past its final show (ended recurring shows) or date (spent one-time events), counted with the repo's `pruneDueFrom()` and `PRUNE_AFTER_DAYS` so it agrees with the validator (#380), each row reading "ended as of Nov 25 (final show Nov 24)", counted in the header; each removal is the curator's click behind a confirmation, never part of Save or Export. A venue whose shows have **all** ended is left out of To prune (#484): the schema needs one show on every venue, active or not, so what becomes of it is a question about the venue. A **"Gone quiet"** card on Today lists each active one once its latest final show is more than `PRUNE_AFTER_DAYS` behind, with nothing coming up, and asks whether to deactivate it: *Deactivate* sets `active: false` and keeps its shows, ready if it hosts again; *Keep active* leaves it as it is, remembered in the curator's private `notes.json` until a later show there ends; gone for good is the editor's *Delete venue*. Nothing is chosen automatically. A confirmation only counts for a night inside the show's lifespan, and a split moves a confirmation for a night on or after the change to the new show, so the old show is never left confirmed for a night it no longer runs. A show past its `end` reads **"ended"** and is exempt from the curator's overdue and never-verified counts, like a spent one-time event. The curator's export check mirrors the repo's rules and refuses a window that ends before it starts, an empty window, a window on a one-time event, and a venue-level window with no `start` (the schema requires one there, though the venue form allows an end alone); an overlap of two lives of one slot is a warning, as in the validator.

### Show Verification

A schedule entry may carry `lastVerified`: the `YYYY-MM-DD` **show date the latest evidence confirms** (ADR-015, #275). Not the day the evidence was seen — the night it is about.

```
{ frequency: "every", day: "Friday", startTime: "21:00", endTime: "01:00",
  lastVerified: "2026-10-02" }
```

- **One date, no evidence level.** A flier, an ad, a text and a phone call all say the same thing about the same night, and the site presents them identically. An evidence level (`verifiedBy`) and a separate announced night (`announcedFor`) existed for two months and were removed by ADR-015; the misuse that settled it is recorded there.
- **Per show, not per venue.** ADR-013 rejected the venue-level form: a venue with seven shows from three sources is exactly where per-fact freshness matters.
- **It may be in the future.** A flier for Oct 1 confirms Oct 1. That night's card carries the Announced marker when the calendar reaches it; until then the show renders normally.
- **Absent means unrecorded, not wrong.** The field is opt-in and is never backfilled. Editing a show's time does not clear it: whoever made the edit has just confirmed the new time.
- **Written by the curator** (§16), which *derives* it rather than storing it by hand: the latest confirmed night among its own private records for that show. Being a maximum it cannot move backwards, so "older evidence must not move the clock" is a property rather than a rule anyone applies. Nothing in this repo writes it.
- **Validation** (`scripts/validate-data.js`):
  - A date that is **not a night the show runs** is a **warning** — the Announced marker can never render on it, so the confirmation is invisible. The check mirrors `scheduleMatchesDate`, so it asks exactly the question the marker will ask at render time.
  - A date **30 or more days past** — the one verification clock (#330), the day a show leaves the site's Verified section — is a **warning**, not a failure: only the curator can re-confirm a show, and a stale date is still a true statement about the last night anyone confirmed. An upcoming night is never stale, and spent one-time events are skipped.
  - A date more than **366 days ahead** **fails**: that is a typo, not lookahead.
  - Entries without the field are not reported (on day one that would be 142 warnings saying nothing); coverage is printed instead (`Verified schedule entries: N of M`).
- **The evidence itself is curator-private** — the wording, the source link and the poster image never leave the curator, and the public file carries only the date.
- **Display by surface:** the Announced marker on that night's calendar card (§6) is public. Otherwise none by default. With `?fresh=1` (§18 "Freshness lens", #259) the calendar cards, the detail schedule table on all four surfaces, and the KJ dossier show the night and its age.

### Created, Changed and Featured

Two fields that day-card sections read (#322, ADR-017, spike #320). Neither is displayed yet; the sections that use them are #324.

```
{ id: "lava-java-lounge", name: "Lava Java Lounge", created: "2026-10-10", ... }
{ frequency: "every", day: "Thursday", startTime: "19:00",
  created: "2026-09-26", featured: { start: "2026-10-15", end: "2026-10-31" } }
```

- **`created`** — the `YYYY-MM-DD` day a venue or a schedule entry was **added to the directory**. Not when the venue opened, and not the first night: that is `activePeriod.start`. A record is New for 30 days from the **later** of the two, so a show added three weeks before its first night gets its full 30 days from that night.
  - **Both levels.** A new venue makes its shows New; a new show at an established venue is New on its own.
  - **Written by the curator** (§16, #323) on the day it adds the record. A Split (ADR-016) carries the old show's `created` forward — a day or time change is not news — unless the owner marks the new half as a new show.
  - **Reconstructed once, never backfilled.** When the field arrived, the seven records first published in the previous 30 days were stamped with the date of the merge that first published them (from `git log --first-parent main -- js/data.json`): five venues on 2026-10-10, and two new nights (Millie's on Main Thursday, Hudson Tavern Lynum Friday) on 2026-09-26. Everything older is undated, and undated means "not new" — an older date would sit outside the window anyway, so nothing is lost.
- **`featured`** — a **placement** on a recurring show: the nights it sits in the Featured section. `{ start?, end? }`, inclusive, at least one bound, the same shape as a show's `activePeriod`; or `true` while placements are tests. It lives on the show, not the venue (ADR-013), and a dated window ends on its own. **Not allowed on one-time events**, which are already pinned to the top of the day.
- **`changed`** (#329): the `YYYY-MM-DD` date an existing show's **details last changed**. Owner decision (2026-10-15): **any** detail change to a show that isn't new counts: day, time, KJ or other details, whether it's a change on a date or a correction. A change on a date (an ADR-016 Split) sets it to the night the new version takes effect, which is the new entry's `activePeriod.start`. A correction sets it to the day it was corrected. A newly added show carries `created` instead. The curator sets it when the change is made (#331, #332). The site lists the show under **Updated** for 30 days from this date (#335). Not allowed on one-time events. What the show used to be is not in the public file.
- **Validation** (`scripts/validate-data.js`):
  - A malformed date, an empty `featured` object, `featured: false`, an unknown key, or `featured` on a one-time event **fails** (schema).
  - A `featured` window that ends before it starts **fails** — the same CHECK as `activePeriod`.
  - A placement whose `end` has passed is a **warning**: it no longer shows anywhere.
  - A `created` after the record's own `activePeriod.end` is a **warning**: one of the two dates is wrong.
  - A `changed` before the entry's own `activePeriod.start` is a **warning**: a show cannot change before it starts. A malformed `changed`, or `changed` on a one-time event, **fails**.

### Venue Count

The current count is whatever `js/data.json` holds — `node scripts/validate-data.js` prints it. Deliberately not stated here: a hard-coded total goes stale on the next curator edit, and it was previously wrong in four places at once.

### Active/Inactive

Venues default to active. Setting `active: false` hides the venue from all views, searches, and counts. The venue remains in data but `getAllVenues()` and all query functions exclude it.

### Sortable Name

The `getSortableName()` utility strips leading articles for sorting purposes. "The Highball" becomes "Highball, The" and sorts under "H". Recognized articles include English (a, an, the), French, Spanish, Italian, and Portuguese articles.

### Storage and Data Flow

Venue data lives in one file: **`js/data.json`** — the canonical authoring source and the only runtime source. Written by the external curator; also edited directly by contributors. The browser fetches it at runtime (ADR-008); there is no generated copy.

The load path is a single step. `loadData()` in `js/app.js` makes one `fetch` of `js/data.json`, resolved against the module's own URL so it holds wherever the page is served from, then hands the result to `initTagConfig()` and `initVenues()`. Nothing is cached between visits — there is no `sessionStorage` layer — so every page load reads the file fresh. If the fetch fails (a network error, an HTTP error status, or a body that isn't JSON), `loadData()` returns `false` and `init()` stops there: no navigation, no view, no day cards, because a calendar rendered over no data shows seven empty days, which reads as "no karaoke this week" (#399). `#main-content` instead shows "Couldn't load the schedule" with "Check your connection, then try again." (or "You appear to be offline. Reconnect, then try again." when `navigator.onLine` is `false`) and a **Retry** button that reloads the page. The box is `role="alert"`. The error detail goes to the console only; nothing technical is shown to the visitor. Covered by `e2e/data-load-error.spec.js`.

The debug indicator (`?debug=1`) still ends in a source label, `Debug Mode | local-json`. It is a constant now that there is only one source, not a report of which of several served the page.

Because the data arrives by `fetch`, the site must be served over http(s) — opening `index.html` from the filesystem will not work, as `fetch` is blocked on `file://` origins. Use `npm run dev`, which serves the repo on `http://localhost:8000`; without Node, any static server works (see README).

#### Supabase — parked (ADR-009)

**There is no second data source.** `js/data.json` is the only one.

Supabase was wired but never switched on, and it decayed while dormant: the generated `seed.sql` fell three months and one ADR behind, holding 77 of 80 venues and predating the host registries entirely — so flipping the flag would have shipped a directory with no KJ attribution.

[ADR-009](adr/009-park-supabase.md) parked it. Removed from the running app: `js/config.js` and its `useSupabase` flag, `js/services/supabase.js`, the fallback branch in `loadData()`, and the jsdelivr `<script>` tag every visitor was downloading. The schema, migrations `001`–`004`, and the seed generator are preserved in `_deprecated/supabase/`; the reasoning behind the JSONB design is in [ADR-001](adr/001-supabase-schema-jsonb.md).

**Re-entry trigger** — reopen the decision when the directory needs a *write* path: public submissions landing somewhere other than the curator's inbox, or a second curator. Validation of `js/data.json` itself is unaffected and still runs in CI (`node scripts/validate-data.js`).

#### `data.json` as a stand-in database

Until the directory converts to a relational (or otherwise more fitting) database, `js/data.json` plays that role, and its shapes are chosen to map cleanly onto tables when it does. The layers line up as:

| Database concept | Here |
|---|---|
| Column types, NOT NULL, enums | `schema/venue.schema.json` (Ajv) |
| CHECK, foreign-key and exclusion constraints | `scripts/validate-data.js` — failures for broken data, warnings for rows that need curation |
| Audit log / history | git — every publish is a commit (§16) |
| Rows with a validity range | `activePeriod` on a venue or a show (§11 "Show Lifespan"), a date range column when it converts |

A rule a table would enforce with a constraint belongs in the validator, not in the views.

---

## 12 Tag System

**Files:** `js/data.json` (definitions), `js/utils/tags.js` (rendering)

### Tag Definitions

Tags are defined in the `tagDefinitions` object in `js/data.json`. Each tag has:
- **id** (object key) — machine-readable identifier
- **label** — human-readable display name

Colours are **authored CSS** (ADR-014): one `.tag[data-tag="<id>"]` rule per tag in `css/components.css`, carrying the #229 WCAG palette. `data.json` stores no presentation values. The schema still accepts `color`/`textColor` so a not-yet-migrated curator master cannot hard-fail CI; `validate-data.js` warns when they linger.

### Current Tags (19)

| Tag ID | Label | Description |
|--------|-------|-------------|
| `dedicated` | Dedicated | Dedicated karaoke venue (auto-added when `dedicated: true`) |
| `lgbtq` | LGBTQ+ | LGBTQ+ friendly venue |
| `dive` | Dive Bar | Dive bar atmosphere |
| `sports-bar` | Sports Bar | Sports bar venue |
| `country-bar` | Country Bar | Country/western bar |
| `21+` | 21+ | 21 and over only |
| `18+` | 18+ | 18 and over only |
| `all-ages` | All Ages | No age restriction |
| `family-friendly` | Family | Family-friendly venue |
| `smoking-inside` | Smoking Inside | Indoor smoking allowed |
| `restaurant` | Restaurant | Primarily a restaurant |
| `outdoor` | Outdoor | Significant outdoor/patio space |
| `live-band-karaoke` | Live Band | Live band karaoke |
| `billiards` | Billiards | Pool hall / billiards focus |
| `brewery` | Brewery | Brewery or distillery |
| `games` | Games | Arcade, bowling, entertainment |
| `craft-cocktails` | Craft Cocktails | Upscale craft cocktail bar |
| `neighborhood` | Neighborhood Bar | Casual neighborhood bar |
| `special-event` | Special Event | One-time special karaoke events |

### Rendering

Tags render as color-coded inline badges using `renderTags(tags, options)` from `js/utils/tags.js`.
- CSS classes: `.venue-tags` (container), `.tag` (individual badge, carrying `data-tag="<id>"`). *(This line read `.venue-tag` until #208; that class was replaced during #166 and exists only in a comment.)*
- Colours are authored rules in `css/components.css` keyed on `[data-tag]` (ADR-014). The runtime injection that used to build them from `data.json` is gone; `initTagConfig()` stores labels only. *(The Color column this section used to carry had already drifted — it still showed the pre-#229 palette.)*

#### Derived tags

Three tags are **derived at render time** rather than stored, each prepended by whichever module knows the condition:

| Tag | Prepended by | When |
|---|---|---|
| `dedicated` | `renderTags()` | `venue.dedicated === true` |
| `special-event` | `VenueCard` (compact card) | the entry being rendered is `frequency: "once"` |
| `ticketed` | `VenueCard` (compact card) | the entry being rendered has `ticketed: true` (#390) |

**`ticketed` has no entry in `tagDefinitions`.** It is a fact about a show, never a tag a venue can carry, so its label ("Ticketed") lives in `DERIVED_TAG_LABELS` in `js/utils/tags.js` and its colour is an authored rule like any other (ADR-014). A venue listing `ticketed` in its own `tags` fails validation as an unknown tag. No price is stored: prices and fees drift, and the event link leads to the ticket page. The detail schedule table and the map card's schedule list mark the same shows through `renderEventLink()` — a "Tickets" link, or a bare ticket icon when the show has no link — and generated entity pages add `isAccessibleForFree: false` to the event's JSON-LD. An unflagged show makes no claim either way.

**`renderTags()` deduplicates the final list**, first occurrence winning, so a derived tag keeps its leading position. Neither prepend can see whether the venue *also* lists that id in its own `tags`, and one did: `austin-deaf-club` stored `special-event` while its only show is a `once` entry, so its card rendered `Special Event · LGBTQ+ · Special Event` (#208). The equivalent `dedicated` collision was latent — no venue sets the flag and lists the tag, but nothing prevented it.

Storing a derived tag is redundant rather than harmful now. `validate-data.js` **warns** (does not fail) when a venue does, since whether "hosts one-time events" also belongs on the venue is an editorial call and `js/data.json` is curator-owned.

That call was made in #210: `austin-deaf-club`'s stored copy was removed, so **no venue stores a derived tag today**. The reasoning is worth keeping — the stored and derived forms assert different things (*this venue is tagged Special Event* vs *this show is a one-off*), and they agreed only because that venue had a single one-time show. A recurring night would have badged its weekly card "Special Event". Removing it costs the venue's detail views that badge and leaves the calendar card untouched, since only the compact card injects.

### Searchability

Tags are searchable by both their ID and label. Searching "dive" or "Dive Bar" will find venues tagged `dive`.

---

## 13 Schedule Matching

**File:** `js/utils/date.js` — `scheduleMatchesDate(schedule, date)`

This is the core logic that determines which venues appear on which days.

### One-Time Events (`frequency: "once"`)

A one-time event matches if the `schedule.date` string (YYYY-MM-DD) equals the formatted date. Only the date matters; times are not evaluated for matching purposes.

**Example:** `{ frequency: "once", date: "2026-03-15" }` matches March 15, 2026 only.

### Recurring Events

For recurring events, matching follows two steps:

**Step 1 — Day of week check:**
The day-of-week of the target date must match `schedule.day`. Comparison is **case-insensitive** (e.g., "Friday" and "friday" both match). If the day doesn't match, the schedule does not match.

**Step 2 — Frequency check:**

| Frequency | Logic | Example |
|-----------|-------|---------|
| `"every"` | Always matches (every occurrence of that day) | Every Friday |
| `"first"` | Date falls on days 1–7 of the month | First Saturday (the 1st–7th) |
| `"second"` | Date falls on days 8–14 | Second Tuesday (the 8th–14th) |
| `"third"` | Date falls on days 15–21 | Third Wednesday (the 15th–21st) |
| `"fourth"` | Date falls on days 22–28 | Fourth Monday (the 22nd–28th) |
| `"fifth"` | Date falls on days 29–31 | Fifth occurrence (rare, days 29–31) |
| `"last"` | Adding 7 days crosses into the next month | Last Friday of the month |

**Nth-weekday calculation:** `Math.ceil(date.getDate() / 7)` gives the occurrence number (1 = first, 2 = second, etc.).

**Last occurrence:** Determined by checking if `date + 7 days` is in a different month. If so, this is the last occurrence of that weekday in the month.

### Boundary Cases

- **Midnight crossing:** Times (e.g., `startTime: "21:00"`, `endTime: "01:00"`) are stored for display only. The venue appears on the **start date's** day, not the next day. `scheduleMatchesDate()` does not evaluate times.
- **Null endTime:** Indicates "until close." Matching is unaffected (endTime is display-only).
- **Fifth occurrence:** Only possible on dates 29–31. Not every month has a fifth occurrence of every weekday.
- **Last vs. fourth:** These can overlap (e.g., if the 4th Friday is also the last Friday). A venue scheduled for "last Friday" will match correctly even if it's also the 4th Friday.

> **Implementation note:** `scheduleMatchesDate()` in `js/utils/date.js` performs all matching. Nth-weekday occurrence is computed as `Math.ceil(date.getDate() / 7)` — day 1–7 = first, 8–14 = second, etc. "Last" detection checks if `date + 7 days` crosses the month boundary (`nextWeek.getMonth() !== date.getMonth()`). Day-of-week comparison is case-insensitive via `.toLowerCase()`. See [Patterns: Add a Schedule Frequency](patterns.md#recipe-add-a-schedule-frequency) for the full switch statement.

### Active Period Filtering

Separate from schedule matching. If a venue has `activePeriod`, it only appears when the current viewing date is within `activePeriod.start` and `activePeriod.end` (both inclusive). Checked via `isActiveOn()`, which wraps `isDateInRange()`.

A schedule entry's own `activePeriod` — the show's lifespan (§11 "Show Lifespan") — *is* part of schedule matching: `scheduleMatchesDate()` returns false outside it, before the frequency is consulted.

### Time Formatting

- Internal storage: 24-hour format `"HH:MM"`
- Display: 12-hour format via `formatTime12()` — e.g., `"21:00"` displays as `"9:00 PM"`
- Time ranges: `formatTimeRange()` — e.g., `"9:00 PM - 1:00 AM"` or `"9:00 PM - Close"` (when endTime is null)

---

## 14 Karaoke Bingo Game

**Files:** `bingo.html`, `js/bingo.js`, `css/bingo.css`

A standalone karaoke-themed bingo game.

### Card Layout

- 5x5 grid (25 cells)
- Center cell is always **FREE** (pre-marked, cannot be toggled)
- 24 remaining cells randomly selected from a pool of 25+ karaoke-themed phrases

### Word Pool

Karaoke performance scenarios: forgot lyrics, mic drop fail, wrong song, crowd sings louder, voice cracked, danced off stage, fell off stage, feedback screech, sang off-key, air guitar, awkward silence, tripped on cord, started too early, missed cue, sang wrong verse, forgot chorus, crowd joined, sang quietly, headbanging, forgot tune, sang laughing, long intro, loud scream, crowd backup, crowd harmony.

### Gameplay

- **Click cell** — toggles marked/unmarked state
- **Visual feedback** — flip animation on toggle
- **Haptic feedback** — vibration on mobile devices
- **Undo button** — visible when moves have been made; reverts the last toggle

### Win Detection

Checks after each toggle for a complete line:
- Any row (5 possible)
- Any column (5 possible)
- Either diagonal (2 possible)

Detects the **first** winning line only. Further toggling is prevented after bingo.

### Celebration Effects

On bingo detection:
- Screen flash effect
- Confetti particles (animated fall)
- Firework bursts (20–35 particles each)
- Star emojis scattered
- Multiple waves over ~1.2 seconds
- Strong haptic feedback pattern: [100, 50, 100, 50, 200]ms

### Controls

| Button | Behavior |
|--------|----------|
| NEW GAME | Generates fresh card, clears all marks and celebrations |
| UNDO | Reverts last move (hidden when no moves to undo) |
| Reset | Only visible after bingo achieved |

### Persistence

State saved to `localStorage` key `karaokeBingoState`:
- Card words and layout
- Marked cell indices
- Bingo achieved flag
- Winning cells
- Full move history (for undo)

Automatically restored on page load.

---

## 15 Venue Submission Form

**File:** `submit.html`

Single-purpose mobile-first form for community submissions of new karaoke venues. Optimized for KJs/fans on a phone with limited time. Single column on mobile (<768px), multi-column on tablet+. Touch targets ≥44×44 px, native input types for keyboard intent (`type="time"`, `type="url"`, `type="email"`, `type="tel"`, `inputmode="numeric"` on ZIP), 16px input font-size to prevent iOS auto-zoom, sticky submit button always reachable.

The City / State / ZIP row uses an explicit `2fr 1fr 1fr` template at ≥561px (City wider; State/ZIP narrow, with `min-width: 0` so they shrink below the inputs' intrinsic width rather than clamping equal), stacking to one column below that. This keeps the three fields on one row without orphaning ZIP — the generic `auto-fit` floor otherwise fit only two columns and its min-content overflowed the form near 760px.

### Required vs optional split

The form is structured as a short required-fields zone, then a single `<details>` toggle ("Add more details") containing everything optional. Selecting "I'm the KJ/Host" auto-expands the details and scrolls the contact section into view.

**Required (blocks submission):**

| Field | Notes |
|-------|-------|
| Venue Name | |
| Street | `autocomplete="street-address"`. Tidied on submit (#388) — see "Checks that flag rather than block" |
| City | Default "Austin", `autocomplete="address-level2"`, backed by a `<datalist>` of the `cities` registry (#212). Not a `<select>` — see "City is a closed vocabulary" below |
| ZIP | `pattern="\d{5}(-\d{4})?"`, `inputmode="numeric"` |
| Schedule (≥ 1 entry) | First entry needs a day (recurring) or date (one-time); start/end times default to 21:00 / 01:00. The frequency dropdown carries the schema's full `frequency` enum — `fifth` was missing until #212, so a fifth-of-the-month show could not be submitted at all |

**Optional, always visible:**

| Field | Notes |
|-------|-------|
| State | Default "TX", `maxlength="2"` |
| Submitter type radio | Default "Just a fan / patron"; selecting "I'm the KJ / Host" reveals required indicators on Name + Contact and auto-opens the details panel |
| Add another night | Schedule entries are dynamic; each beyond the first has a remove button |
| Show Name / Event Name | On every schedule entry (#388); it was hidden unless the frequency was "One-Time Event". Labelled "Event Name" on a one-time event, "Show Name" otherwise. Only a one-time event's name is written to the JSON — see "Checks that flag rather than block" |
| Next Date | Date input shown on a schedule entry whose frequency is first / second / third / fourth / fifth / last. Email-only (#388) |
| Event URL | On a recurring entry, hint text asks for a link that stays current. The hint is hidden on a one-time event, whose link is supposed to be that night's page |
| Is karaoke the whole night? | Radio under the schedule: Not sure (default) / Yes, karaoke all night / No, it's part of a bigger show. Email-only (#388) |

**Optional, collapsed under "Add more details":**

| Section | Fields |
|---------|--------|
| Tags | Tag checkboxes (chip-style) generated at load by fetching `tagDefinitions` from `js/data.json` — adding a tag there auto-surfaces here, no parallel hardcoded list. System tags (`dedicated`, `special-event`) and age tags are excluded from the grid; age restriction is its own radio (not sure / 21+ / 18+ / all-ages / family-friendly) whose value joins the `tags: []` array at submit time, matching the schema's "age is a tag" shape. |
| Who runs it | KJ name, company, website — either or both, mirroring the host model (§11). Both text inputs carry a `<datalist>` of names from the `kjs` / `companies` registries in `js/data.json`, so typing suggests hosts already in the directory. See "Host matching on submit" below. When the submitter type is "I'm the KJ / Host", a radio **"Are you the KJ named above?"** (Yes, that's me / No, someone else hosts) appears under the names; it has no default and is email-only (#388). |
| Venue Social Links | Website, Facebook, Instagram (3 fields — other platforms intentionally cut to reduce friction; the curator tool can add the rest). Facebook and Instagram are checked against their network (#388) — see "Checks that flag rather than block" |
| Notes | Free-text textarea |
| Your Contact Info | Submitter name (required if KJ); contact methods checkboxes (email, phone text, phone call, other), each reveals its input on check |

**Removed from the form (handled by curator out-of-band):**

- Coordinates (lat/lng) — geocoded by curator
- Neighborhood — only ~50% filled in current data; curator adds when relevant
- Dedicated checkbox — curator decides
- Active period dates — only ~6% used in current data
- Twitter, TikTok, YouTube, Bluesky social fields — low submitter uptake; curator adds if surfaced
- Report Issue tab — removed entirely (focus on new-venue submissions; report flow may return as a separate page later)
- "Preview JSON" button — low value on mobile

### Bot protection

Hidden honeypot field `website_url` (positioned offscreen via `.hp-field` CSS) with `aria-hidden` and `tabindex=-1`. If filled, `collectFormData()` returns null and submission silently fails (bots get no signal of detection).

### Rate Limiting

- Maximum 3 submissions per hour per browser
- Tracked via `localStorage` key `karaoke-submit-history`
- Warning shown when approaching limit
- Submit button disabled at limit
- Countdown shows when submissions will be available again

### Submission Flow

1. Inline-validate required fields; scroll to and highlight first offender if missing (form uses `novalidate` so the JS controls UX rather than the native browser bubble)
2. KJ-specific validation: name + at least one contact method
3. Check honeypot and rate limit
4. Compose the submission email, save the timestamp, update the rate-limit counter
5. Present two ways to send it:
   - Open in email app (pre-formatted `mailto:` link with venue JSON in body)
   - Copy to clipboard (formatted text in textarea)

> **The form does not post anywhere.** There is no server. It authors an email
> and the curator reconciles it by hand.
>
> It used to POST to a Google Apps Script endpoint first and only offer the
> email when that threw — so the ordinary path announced "Couldn't reach the
> server" in an error style over a submission that was perfectly fine. The email
> *is* the submission (#168).
>
> The payload is still assembled and still shaped by the schema, and
> `backend/Code.gs` still holds the Apps Script that would receive it, so
> standing a server up later is a deploy rather than a rewrite.

### Email body format

`formatEmailBody()` produces a structured plaintext email. In order:

| Section | Present | Contents |
|---------|---------|----------|
| `SUBMITTED BY:` | always | Name, type, and for a KJ / Host the answer to "Are you the KJ named above?" (Yes / No / Not answered, with the KJ name typed) |
| `CONTACT PREFERENCES:` | when given | One line per contact method |
| `HOST:` | when a host was typed | See "Host matching on submit" |
| `CITY:` | when the city is not in the registry | See "City is a closed vocabulary" |
| `SOCIAL LINKS:` | when a social link was left out of the JSON | The field and the value typed |
| `SHOW DETAILS (not in the JSON):` | always | Whether karaoke is the whole night or part of a bigger show, then per recurring show: its name, its next date and whether that date fits the pattern, and a dated event link |
| `VENUE JSON (...)` | always | The venue object between two `----...----` delimiter lines |
| `ADDITIONAL NOTES:` | when given | The free-text notes |
| `TODO:` | always | Verify the information; enter it in the curator (Input → Email); publish from the curator; for a KJ, contact them |

The JSON heading reads **`VENUE JSON (copy/paste ready):`** only when nothing has to be fixed first. When the host is not in the registries, the city is unknown, or a social link was left out, it reads **`VENUE JSON (NOT ready as-is: see HOST, CITY, SOCIAL LINKS above):`**, naming only the sections that apply (#388). A host that matched the registries does not count: that JSON is usable as it stands.

The TODO used to say "Add coordinates (lat/lng)" and "Add to data.json (validate with: node scripts/validate-data.js)". Only the curator changes `js/data.json` (ADR-018), so it now points there and says not to edit the file by hand (#388).

### Checks that flag rather than block (#388)

A real submission (a monthly variety show with a karaoke segment, sent in by its KJ) arrived with an event page in the Instagram field, an event link that was a 404 two weeks later, its title only in the free-text notes, and a "fourth Saturday" nobody could confirm. None of that is a reason to turn a visitor away. Each is handled the way an unknown city or host already was: **the submission goes through and the email says what to look at.** Nothing in this section blocks a submission.

**Social links must belong to their network.** Each social field's host is checked: Facebook takes `facebook.com`, `fb.com`, `fb.me`; Instagram takes `instagram.com`, `instagr.am` (subdomains such as `www.` and `m.` count; the same table covers Twitter / X, TikTok, YouTube and Bluesky for when those fields return). Website takes anything.

- A link that fits is written to `socials`, with `https://` added when the scheme was left off.
- A value that does not fit — another site, an event page, a bare `@handle` — is **left out of the venue JSON**, where it would have been published as that network's link, and listed under `SOCIAL LINKS:` in the email.
- The field shows an amber hint on change ("That doesn't look like an Instagram link. You can still submit; we'll pass it along as a note."), which clears when the value is fixed.

**A recurring show's name is email-only.** The Show Name field is offered on every entry, but `eventName` is written to the JSON only for a one-time event. The schema permits `eventName` on any entry; the site, though, displays it only on one-time events (venue card, schedule table, KJ dossier), no recurring entry in the data carries one, and a recurring named production is modelled as its host registry entry (ADR-013). So the name is reported under `SHOW DETAILS` and the curator decides where it belongs.

**A dated event link is flagged.** On a recurring entry, an Event URL containing a calendar date (`2026-11-28`, `2026/11/28`, `11-28-2026`, `20261128`) gets an amber hint on the field and an "Event link looks dated" line in the email. The link stays in the JSON: the curator decides whether to keep it. One-time events are exempt.

**Next date.** A first / second / third / fourth / fifth / last show is asked for the next date it runs. The email reports it and says whether it fits the claimed pattern — `Next date: 2026-11-28 (fits "Fourth Saturday")`, or that it is NOT one — or that no date was given. It is evidence for the curator's confirmation, not a schema field, so it never enters the JSON.

**Who is submitting, and what kind of night.** "Are you the KJ named above?" and "Is karaoke the whole night?" are email-only for the same reason: they inform whose word the submission is and whether it belongs in the directory, and neither is a fact about the venue.

**Street tidy.** On submit the street has runs of spaces collapsed, a lower-case suffix capitalised (`st` → `St`, likewise ave, blvd, rd, dr, ln, ct, pkwy, hwy, cir, pl, trl, ter and their full words) where it ends the street or sits just before a unit (`#`, Suite, Ste, Unit, Apt, Bldg) or a comma, and a one-letter direction straight after the house number raised (`1700 e 2nd st` → `1700 E 2nd St`). A word typed with any capital is left alone, and street names are never touched.

### Host matching on submit (#124 Phase 3)

The form can't ask a visitor for a registry id, so both host fields stay free text — but they carry a `<datalist>` of every name in `kjs` and `companies`, so typing suggests hosts already in the directory and most submissions land on an exact name.

At submit time each typed name is matched against its registry, exact and case-insensitive:

- **Both sides resolve** (or one resolves and the other is blank) → the payload carries a **`{ kjId?, companyId? }` ref**, ready for the curator to accept as-is.
- **Anything unrecognised** → the whole host falls back to the **legacy inline shape** for reconciliation. It's all-or-nothing per host, because the schema's `oneOf` forbids mixing ids with free text.

The **host website** is dropped from the ref form deliberately: it belongs on the registry record rather than the venue, and a submitter can't say which of the two it's for. It's carried in the email body instead so nothing is lost.

The email body gains a **HOST** section stating which path was taken — either the ids that matched, or which name is new and needs a registry entry created first.

### Payload shape contract (#101)

The `venue` object inside the Apps Script payload validates against [`schema/venue.schema.json`](../schema/venue.schema.json) as a **partial venue** — the same schema the curator targets and CI enforces (ADR-005). Fields submit does not collect (coordinates, activePeriod, per-show host override, the four less-common social platforms, `dedicated`) are simply absent; the schema marks them optional. Empty-string defaults and `null` placeholders are suppressed at assembly time so the curator never has to translate "blank" into "absent". A future ticket may add an Ajv-based pre-send check in the browser; today the shape is verified end-to-end by piping the captured payload through the schema in a Node script (see issue #101).

### City is a closed vocabulary (#212)

`address.city` is the one field the schema alone cannot police: it types as a plain string, and the real constraint lives in `validate-data.js`, which **hard-fails** any city absent from `js/data.json`'s `cities` registry (#170).

The form therefore backs the City input with a `<datalist>` of the registry's names, loaded from `data.json` beside `tagDefinitions` / `kjs` / `companies`. There is no parallel hardcoded list — adding a city to the registry surfaces it here, exactly as adding a tag surfaces a checkbox.

**An unknown city is not blocked.** A venue in a suburb the registry does not list yet is a real submission, and rejecting it loses the venue to save the curator one lookup. The value passes through and the email gains a `CITY:` section naming the problem (correct the spelling, or add the city to the registry first) — the same reconciliation route an unrecognised host takes (see "Host matching on submit"). A city already in the registry produces no note.

This mattered concretely: before #212 the form could emit `"city": "Hutto/Round Rock"` — one of the exact strings #170 had to fold in, and precisely what free text produces (19 distinct strings for 17 real cities).

---

## 16 Venue Editing (out of scope for this repo)

**Status:** The in-repo `editor.html` was removed. Venue editing now happens in a **local-only curator tool** maintained by the project owner outside this repo. That tool is a single-page HTML app that holds the venue data plus private curator metadata (sources, contacts, notes, last-verified dates), and exports a public-stripped `js/data.json` to publish.

This spec section previously described the in-repo editor's UI in detail; that content is no longer applicable. If you're a contributor who needs to add or modify a venue and don't have access to the curator tool, edit `js/data.json` directly per the schema in §11, run `node scripts/validate-data.js`, and open a PR — the owner will reconcile your change with the curator master.

`js/data.js` no longer exists. It was a generated browser wrapper around the same data and was deleted by [ADR-008](adr/008-fetch-data-json-directly.md); the browser now fetches `js/data.json` at runtime. Any instruction elsewhere to edit `data.js` is stale.

---

### Publishing Venue Data

Venue data reaches the live site by pull request, because `main` is protected. `scripts/publish-data.js` (the curator's Publish button, or `npm run data:publish`) does the mechanical part. It reads what `main` currently holds, checks **one writer** (below), runs `validate-data.js` against the curator's `data.json` (#331), summarises the difference, then creates a branch, commits `js/data.json`, opens the PR and turns on auto-merge (#338) — or, while a data PR is still open, commits to that one (#334). The PR merges itself once CI is green, and Netlify deploys from `main`.

- **It merges itself** (#338). The PR is opened with auto-merge on, so it merges the moment both required checks pass — no trip to GitHub. Branch protection is unchanged: a red check means it never merges. If auto-merge cannot be turned on (the repo setting is off), the publish still succeeds and the log says to merge by hand; `--no-auto-merge` opts out for one publish.
- **No ticket.** Publishing venue data is daily operation, not development. Recorded as an explicit deviation in CLAUDE.md rather than left as a rule being quietly broken.
- **It works against GitHub, not the checkout.** A routine data publish has no business touching a working tree that may be mid-feature, on another branch, or dirty. The branch, the commit and the file all go through the API.
- **The summary is in the owner's terms** (#334). The PR title counts, and the description lists, what changed against `main` in six groups: **Confirmed** (a newer `lastVerified`), **Changed** (a correction moves `changed`; a Split's new entry is described old → new "from" its date), **Added** (a new venue, or a new show), **Ended** (a new `activePeriod.end`, worded "ended as of <date>" like the curator's *Ended* action, never "last night", since the end may be any day, #474), **Removed** (a pruned show or a removed venue) and **Edited** (anything else: venue facts, nights off, placements, registries). Shows are lined up by identity — everything but `lastVerified`, `changed`, `activePeriod`, `exclusions`, `featured`, `eventUrl` and `socials` — so a confirmation or an ending is never mistaken for an edit, and a Split's copy never stands in for the show it replaced. `summarizeDiff()` is pure and unit-tested.
- **One PR at a time** (#334). Publishing again before the last data PR merges commits to that PR's branch and rewrites its title and description to cover everything it now sends: one PR, another commit. If the PR merged in the meantime, a new one is opened.
- **One button in the UI** (#334). The curator saves itself a moment after every change (Ctrl+S saves at once), so there is no Save step and no Export. **Publish N changes** — N counted by venue against `last-published.json` — runs a dry run first, showing the summary; the real publish follows on one more click, and the dialog shows the PR link and that auto-merge is on, or the gate that failed.
- **It stops if `main` changed outside the curator** (one writer, ADR-018, #336). `main` should hold exactly what the curator last published (`last-published.json`, beside the curator's `data.json`). A mismatch is allowed only while a data PR is still merging. Otherwise nothing is created, and the curator's one offer is "take main's data". A CI step backs this up: any PR that changes `js/data.json` from a branch not named `data/…` fails.
- **`last-published.json`** records what was published, beside the curator's `data.json`. The one-writer check and the curator's own check when it opens both compare `main` against it. The drift script (`curator:check`), its three-way baseline and the first-publish `--adopt-baseline` step existed while the curator kept a second full copy of the data. #331 removed the copy, and #336 removed them.

## 17 About Page

**File:** `about.html`

Static informational page.

### Sections

1. **About Us** — Mission statement, disclaimer to verify with venues
2. **What You Can Do** — Seven feature highlights with icons (weekly calendar, A-Z listing, interactive map, search, venue tags, special events, karaoke bingo)
3. **Submit a Venue** — Link to `submit.html`
4. **Submit Feedback** — Link to Google Form
5. **For Developers** — Link to Functional Specification (`docs/index.html`)
6. **Contact Us** — Social links: Facebook Group, Instagram (@karaokedirectory)

### Footer

Includes a "Documentation" link to `docs/index.html`.

### Header

- Title: "Greater Austin Karaoke Directory"
- Tagline: "NOTE HOLIDAY MAY CHANGE AVAILABILITY, CALL VENUE FIRST"
- Navigation link back to `index.html`

### Reading Measure

The `<body>` carries the `page--readable` class, which constrains `.main-content` to a 600px max-width (centered) so running prose holds a comfortable ~74-character line length instead of the app's 1400px grid width (~165 chars). The class is reusable for any future content/prose page.

---

## 18 Debug Mode

**File:** `js/utils/debug.js`

### Enabling

- URL parameter: `?debug=1`
- Or console: `localStorage.setItem('debug', '1')`

### Behavior When Enabled

- **Debug indicator** — "Debug Mode" badge in the top-right corner
- **Venue cards** — show schedule match reason (e.g., "Every Friday", "First Saturday", "Once: 2026-03-15")
- **Section reason** (#325) — on calendar cards, a line under the match-reason badge says why the show is in its day-card section (§2 "Sections"). It names the date that decided it and the record it came from: "New since Oct 1 (show's first night)", "New since Oct 9 (venue added)", "Updated Oct 10 (show details changed)", "Featured Oct 15 – Oct 31", "Verified for Oct 15", "Not verified in 30 days (last for Aug 1)", "Never verified". `sectionReason()` in `js/utils/sections.js` (pure, unit-tested) builds the text. Nothing is emitted outside debug mode.
- **Hover info** — detailed match information on card hover
- **Source links** (#305) were retired by #336. The curator keeps no confirmation records any more (#331), so there is nothing to link to, and debug mode no longer asks for `js/sources.local.json`.

### Source links — retired (#336)

Until #336, debug mode on a local host fetched `js/sources.local.json` from the curator's preview, a map of each show's latest confirmation link, and showed a 🔗 on cards and in the schedule table. The curator now keeps current state only (#331, ADR-018) with no confirmation records, so the file, the fetch and the links are gone. `e2e/debug-mode.spec.js` asserts that the file is never requested and that no link renders.

### Freshness lens (`?fresh=1`)

A second opt-in lens, the same shape as debug mode but **URL-only** — no `localStorage` twin. It reveals each show's `lastVerified` (§11 "Show Verification"): the date a human last confirmed it, and how long ago. This is the answer to the display question ADR-013 §4 deferred, decided in #259: **the public default is unchanged**, and the dates are visible only to whoever asks.

- **Indicator** — "Freshness lens" badge in the top-right corner (stacks under the debug badge when both are on)
- **Calendar cards** (§6) — a last line after the host, worded from the confirmed night (ADR-015): "📣 Announced for Oct 1" before it, "✓ Verified today" on it, "✓ Verified Aug 28 · 9d" after. An unconfirmed show gets **nothing** (#267): the lens is an internal testing aid, and a card with nothing to say says nothing
- **Detail schedule table** (§7, §8) — a Verified column on all four surfaces, added by `renderScheduleTable()` on the same conditional pattern as the Host column, and only when some show at the venue is verified. Unverified rows leave the cell empty, which the ≤480px stacked layout hides
- **KJ dossier** (§10) — the same line on every show row; "verify your listings" is that page's job
- **States** — upcoming (the confirmed night has not arrived, `--upcoming`), fresh (fewer than 30 days past, `--fresh`) and overdue (30 or more, `--overdue`), as BEM modifiers on `.venue-card__verified`, `.venue-detail__verified` and `.kj-dossier__verified`; "never" renders nothing. Thirty days is `VERIFIED_WINDOW_DAYS` in `js/utils/date.js` (#330), the same clock as the day card's Verified section and the validator's horizon
- **Dates are absolute** ("Aug 28", with the year when it differs from the current one, via `formatDateMonthDay()`) — a relative "3 weeks ago" reads as a judgment
- The flag is read by `readLocation()` in `js/core/router.js` and survives in-session navigation, because `writeLocation()` leaves query keys it does not own alone. Hard `?kj=` links rebuild the query and drop it — acceptable for a lens
- **Generated `/venue/` pages** (§22) are static and script-free; the lens does not apply there
- The curator's "Preview site" button opens the local site with the lens on
- Implementation: `js/utils/freshness.js` — `initFreshLens(enabled)`, `isFreshLens()`, `renderFreshness(entry, { block, tag })`, which returns `''` when the lens is off so the default page emits no new markup (asserted by `e2e/fresh-lens.spec.js`)

---

## 19 Responsive Design

### Page background

`body` carries a sheet-music photograph (`assets/images/notes3.webp`) at
`background-size: cover` with `background-attachment: fixed`. It is a design
element rather than decoration — `.main-content` and the view containers are
transparent, so it shows through the gutters and behind the 95%-alpha cards.

`background-attachment: fixed` sizes the background to the **viewport**, not
the document, which is what bounds the asset: nothing wider than the viewport
is ever sampled. It shipped as a 3000×4000 phone photo at **810 KB**,
downloaded on every page of the site; #163 re-encoded it to WebP at 1600px —
**105 KB, an 87% cut**, at SSIM 0.988 / PSNR 46 dB against the original, which
is past the conventional visually-lossless threshold.

No JPEG fallback is served. WebP has been universal since Safari 14 (2020),
which is older than the `hwb()` and `paint-order` features `base.css` and
`views.css` already require.

On phones the photo's exposure is **vertical only**. `page--edge-to-edge` already
zeroes `.main-content`'s inline padding, so nothing horizontal was showing
through even before #224 made the venue cards full-bleed; what remains is the
gap between day cards, the gaps between venue cards, and the header and footer
bands. #224 spent card surface to buy text width there deliberately, and left
the inter-day-card gap alone so the rhythm still reads.

### Density and alignment

**Mobile drives; the wider breakpoints inherit.**

A panel has **one text inset**: `.panel__header` and `.panel__body` share
`--spacing-md` inline padding. They used to differ (`lg` vs `md`), which put the
day name, the venue card's box edge and the venue name on three different
vertical lines. On a phone the day name, the venue name and the day-card footer
count now all land on the same line; at 769px+ there are two lines, because the
day-card body keeps its gutter to carry the multi-column grid.

`.panel__header`'s block padding is `--spacing-sm`, not `--spacing-md`: the
calendar header is sticky, so its height is chrome for the entire scroll.

**Density is tuned per selector. The `--spacing-*` values are fixed.** Re-valuing
a token retunes every page that uses it, and `html { font-size: 14px }` at ≤480px
is already a global multiplier on the whole scale — a second one compounds
invisibly. When something is too loose, point that selector at a smaller token.

A row inside a venue card carries a trailing margin to separate it from the next
row; `.venue-card > :last-child` zeroes it, so a card's bottom inset always
equals its top one regardless of which element the venue's data happens to end
with.

### Breakpoints

The scale is **480 / 560 / 768**, plus one `min-width: 1024px` rule for
the map's docked venue card. A fourth step, 1400px (the desktop detail pane),
was removed in #368: wider screens simply keep the 769px+/1024px layout.

| Width | Behavior |
|-------|----------|
| ≤480px | Schedule tables stack into label/value rows; the section header's swoop corner squares off |
| Phone (≤560px) | Single column, modal for venue details; compact two-row navigation (~102px sticky) with collapsible search; single-row scrollable A–Z index |
| Phablet (561–768px) | Desktop-style labeled navigation with inline search (~115–130px); single column content; tighter main-content gutter below 768px |
| 769px+ | Venue cards flow into a multi-column grid (`auto-fill, minmax(320px, 1fr)`) inside day/letter cards; labeled nav buttons |
| 1024px+ | The map's expanded venue card docks right at a fixed 350px instead of a bottom sheet |

> **Corrected in #166.** This table used to list a `1200px+` row ("side-by-side
> layouts where applicable") and describe `1024px+` as "more grid columns as
> space allows" — neither matched the stylesheets. There was one 1200px query,
> tightening the main-content gutter, which is a tablet concern and now sits at
> 768px; and one stray 600px query, now 560px. `bingo.html` keeps its own
> game-specific scale (400/599/600 and a landscape max-height rule), which is
> deliberate and out of this table.

### Mobile-Specific Behaviors

- Venue details in full-screen modal overlay
- Scroll lock when modal open
- Haptic feedback in bingo game
- Touch-friendly tap targets

### Desktop-Specific Behaviors (769px+)

- Venue details open in the same modal as on mobile
- Wider cards and multi-column layouts
- `.main-content` caps at a 1400px max-width, centered. That is a content width, not a breakpoint

### Map View

Map view is always immersive (full viewport) regardless of screen size, with its own floating controls replacing the hidden navigation.

---

## 20 Security

### XSS Prevention

- All user-provided content rendered through `escapeHtml()`, which escapes `& < > " '` by string replacement — safe in text *and* quoted-attribute position. It previously used the DOM `textContent` technique, which does not escape quotes; see the change log for 1.0.28
- `js/utils/string.js` also exports an `html` tagged template that escapes every `${}` by default, with `raw()` as the explicit opt-out. `Navigation.js` renders through it; other components still call `escapeHtml()` directly
- All URLs sanitized through `sanitizeUrl()`:
  - Blocks `javascript:` and `data:` protocol URLs
  - Auto-adds `https://` if no protocol specified
  - Returns `null` for invalid URLs

### Bot Protection

Submission form uses a honeypot field (`website_url`) hidden with `aria-hidden` and `tabindex=-1`.

### Rate Limiting

Submission form limits to 3 submissions per hour per browser via `localStorage`.

### Data Safety

- No API keys or secrets in code
- No server-side data storage — venue data is a static JSON file (`js/data.json`) fetched at runtime
- Form submissions are composed as an email in the visitor's own client — nothing is posted to a server, and there is no endpoint to secure (#168)

### Privacy

Analytics are cookie-free page counts, with no personal data and no consent banner. See **§23 Analytics**.

---

## 21 State Management and Events

### State (`js/core/state.js`)

Centralized state with observer pattern.

**State is the single change channel.** Anything that changes goes through
`setState`; anything that needs to react subscribes to the key. A state change
is never *also* announced on the event bus — subscribers have already run, and a
second notification renders every listening view a second time.

| Key | Type | Default | Purpose |
|-----|------|---------|---------|
| `view` | string | `'weekly'` | Base view: `weekly`, `alphabetical`, or `map`. What is actually on screen also depends on `hostFilter` — `router.resolveView()` combines the two |
| `weekStart` | Date | Today (the night under way, `displayToday()`, §2) | Start date for weekly view |
| `showDedicated` | boolean | `true` | Whether dedicated venues are shown |
| `mapDateFilter` | string | `'all'` | Which date span the map plots: `all`, `week`, or `today` ([Section 4](#4-map-view)). Map-only, and kept out of the URL because the spans are relative to "now" |
| `searchQuery` | string | `''` | Current search text |
| `hostFilter` | string | `''` | KJ/host filter, URL-driven via `?kj=`. `all` and `none` are route sentinels, not host names (ADR-011) |
| `selectedVenue` | object/null | `null` | Currently selected venue |
| `isLoading` | boolean | `false` | Loading indicator |

Which view subscribes to which key:

| View | Subscribes to |
|---|---|
| `WeeklyView` | `weekStart`, `showDedicated`, `searchQuery` |
| `AlphabeticalView` | `showDedicated`, `searchQuery` |
| `MapView` | `showDedicated`, `mapDateFilter`. Deliberately **not** `searchQuery` — the map filters by time (#217) |
| `KJDossierView` | *(nothing)* — its only input is `hostFilter`, and a `hostFilter` change replaces the view instance outright |
| `KJIndexView` | *(nothing)* — static listing |
| `Navigation` | `view`, `weekStart`, `showDedicated`, `hostFilter`. Deliberately **not** `searchQuery`, which would re-render the input and lose focus mid-typing |

### API

- `getState(key)` — read a state value (or entire state without key)
- `setState(updates)` — update state and notify subscribers
- `subscribe(key, callback)` — subscribe to changes for a specific key; returns unsubscribe function
- `navigateWeek(weeks)` — move weekStart by N weeks
- `goToCurrentWeek()` — reset weekStart to today (the night under way, until 1 AM, §2)

> **Removed in #157.** The keys `venues`, `filteredVenues`, and `filters` were
> documented here as the app's data model, but no code ever read or wrote them —
> venue data lives in `js/services/venues.js`. `subscribeAll()`, `setFilters()`,
> and `resetState()` were likewise unused and are gone.

### Events (`js/core/events.js`)

Pub/sub bus for genuine one-shots — things that are **not** state transitions.
If what you want to announce is already a state key, subscribe to the key
instead (see State above).

| Event | Constant | Trigger | Emitters | Listeners |
|-------|----------|---------|----------|-----------|
| `venue:selected` | `VENUE_SELECTED` | User clicks/selects a venue | `app.js`, `VenueCard`, `MapView`, `venue-selection` | `app.js`, `VenueModal` |
| `venue:closed` | `VENUE_CLOSED` | Venue detail dismissed | `VenueModal` | `app.js` |

That is the whole bus. Both events have a real emitter *and* a real listener,
and neither duplicates a state key.

### API

- `on(event, callback)` — subscribe; returns unsubscribe function
- `off(event, callback)` — unsubscribe specific callback
- `emit(event, data)` — fire event to all subscribers (errors caught per-handler)

> **Removed in #157.** The bus carried eleven event names. Eight had only one
> end: `VENUE_DETAIL_SHOWN`, `VIEW_CHANGED`, `WEEK_CHANGED`, `MODAL_OPEN`,
> `DATA_LOADED`, and `DATA_ERROR` were emitted with nothing listening;
> `MODAL_CLOSE` was listened for with nothing emitting; `SEARCH_CHANGED` had
> neither. The ninth, `FILTER_CHANGED`, was emitted immediately after a
> `setState` that had already notified the same components — so a single
> dedicated-toggle click rendered each view twice, and on the map ran
> `updateMarkers` three times and rebuilt the Leaflet instance. The unused
> `once()` and `clear()` helpers went with them.

### URL Hash Sync and Shareable Links

**File:** `js/app.js`, `js/utils/url.js`

Venue selections are reflected in the URL hash, enabling shareable direct links to specific venues.

#### Hash Format

`#view=weekly&venue={venue-id}` — e.g., `index.html#view=weekly&venue=egos`

#### Behavior

| Action | URL Effect |
|--------|-----------|
| User selects a venue (click, marker, etc.) | Hash updates to `#view=weekly&venue={id}` via `replaceState` |
| User closes venue detail (modal, pane, card) | Hash is cleared via `replaceState` |
| Page loads with `#view=weekly&venue={id}` | Switches to weekly view, then opens venue detail |
| Bare `#venue={id}` (no view param) | Defaults to weekly view, then opens venue detail |
| Page loads with `#view=weekly`, `#view=map`, etc. | Switches to that view |
| Legacy `#weekly`, `#alphabetical`, `#map` | Still supported for backwards compatibility |

- `history.replaceState` is used (not `location.hash`) to avoid creating back-button entries for each venue click and to prevent recursive `hashchange` events.
- On initial page load, `handleHashChange()` is called after views are initialized to handle deep links.

#### Share Button

Both venue detail surfaces include a "Share" button alongside "View Map" and "Directions":

| Surface | Button Class | Location |
|---------|-------------|----------|
| Modal (`VenueModal`) | `.venue-modal__share` | Location section map-links |
| Map card (`MapView`) | `.map-venue-card__share` | Expanded details map-links |

**Behavior:**
- **Mobile** (Web Share API available): Opens the native share sheet with venue name and URL
- **Desktop** (no Web Share API): Copies the venue URL to clipboard and shows "Copied!" feedback on the button for 2 seconds

The `shareVenue(venue, buttonEl)` utility in `js/utils/url.js` handles both paths.

> **Implementation note:** State subscriptions in components use the pattern `this.subscribe(subscribe('key', cb))` — the inner `subscribe()` (from state.js) returns an unsubscribe function, and the outer `this.subscribe()` (from Component.js) stores that function in `_subscriptions[]`. On `destroy()`, Component iterates `_subscriptions` and calls each stored function, automatically cleaning up all listeners. There are three state tiers: **global** (state.js `setState`/`subscribe`), **component-local** (`this.setState` on Component base class — triggers re-render and `onStateChange`), and **service-level** (module-scoped variables in venues.js, mutated by `initVenues()`). See [Architecture: State Management](architecture.md#5-state-management) for diagrams.

---

## 22 SEO and Social Metadata

### Meta Descriptions

Each public-facing page includes a `<meta name="description">` tag with a concise summary (~150 characters) for search engine result snippets.

> **"70+ venues" is a deliberate floor, not a stale count.** It appears in `index.html`'s description, `og:description`, and `twitter:description`, and in the README feature list. A conservative round number stays true as the directory grows and never needs a re-edit; an exact count in a meta tag would be wrong within a week and is invisible to users anyway. Do not "correct" it to the current total.

| Page | Description |
|------|-------------|
| `index.html` | "Find karaoke in Austin, TX. Browse 70+ venues by day, search by name or city, and explore the interactive map." |
| `about.html` | "Learn about the Greater Austin Karaoke Directory — a community-sourced guide to karaoke nights across Austin, Texas." |
| `submit.html` | "Submit a karaoke venue to the Greater Austin Karaoke Directory. Help us keep Austin's karaoke scene up to date." |
| `bingo.html` | "Play Karaoke Bingo at your next karaoke night! A fun interactive game from the Austin Karaoke Directory." |

### Open Graph and Twitter Card Tags

Each public page — and every generated entity page — includes Open Graph (`og:title`, `og:description`, `og:type`, `og:url`, `og:image`) and Twitter Card (`twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`) meta tags. These control how links appear when shared.

**Share image:** `og.jpg` at the site root, 1200×630 (Open Graph's canonical size), ~154 KB. One image site-wide rather than per-entity artwork — scrapers only need something recognisable, and generating 116 images would be a rendering pipeline for no gain. Declared with explicit `og:image:width`/`height` so scrapers can lay out the card before downloading it, and `og:image:alt` for screen readers on platforms that surface it.

`twitter:card` is **`summary_large_image`**, not `summary`. That is the correct pairing for a 1.91-aspect image; plain `summary` renders a small square thumbnail and crops the artwork to uselessness.

`og.png` (1729×910, 1.87 MB) is the design source and is kept in the repo. Only `og.jpg` is referenced — scrapers time out on large images, and a silently-failed card is the failure this exists to prevent.

This matters more than it looks: **Facebook, Slack, iMessage, LinkedIn and Bluesky do not execute JavaScript.** Everything above has to be present in the served HTML, which is why entity pages are generated rather than client-rendered (see [ADR-012](adr/012-generated-entity-pages.md)).

### Canonical URLs

Each public page includes a `<link rel="canonical">` tag pointing to its canonical URL on `https://karaokedirectory.com/`. This prevents duplicate content issues if the site is accessible from multiple domains or with query parameters.

### Crawler Directives

**`robots.txt`** (project root):
- Allows all crawlers to index public pages
- Disallows `/docs/` (internal tools)
- References `sitemap.xml`

**`sitemap.xml`** — **generated**, not authored:
- Emitted by `scripts/build-pages.js` at deploy time and gitignored, so it cannot drift from the data (ADR-012)
- Lists the four static pages plus every generated entity page — currently 120 URLs, against the 4 it held when hand-maintained
- Does not include `docs/`

### Entity pages (generated)

`scripts/build-pages.js` reads `js/data.json` and emits a static page per entity at `/<type>/<id>/`, following the identity contract in [ADR-011](adr/011-entity-link-contract.md):

| Type | Pages | Source of the id |
|---|---|---|
| `/venue/` | one per **active** venue | `listings[].id` |
| `/kj/` | one per KJ with at least one show on an active venue | `kjs` registry key |
| `/company/` | one per company with at least one show | `companies` registry key |

Each page carries its own `<title>`, description, canonical, Open Graph and Twitter tags, and a JSON-LD `@graph` whose first node is the page's own entity, `@id`'d to the canonical URL — `BarOrPub` for venues, `Person` for KJs, `Organization` for companies.

### Event markup (JSON-LD)

Every show on a page follows its entity node in the same `@graph` as a **`MusicEvent`** (#164). 132 events across the 116 pages; a show that appears on a venue page, its KJ's page and its company's page carries **the same `@id` on all three**, so a consumer merges them into one event rather than three.

| Field | Source |
|---|---|
| `name` | `eventName`, or "Karaoke at {venue}" |
| `location` | the venue's own `BarOrPub` node, `@id`'d to `/venue/<id>/` |
| `performer` | `Person` for the KJ and `Organization` for the company, `@id`'d to their pages |
| `organizer` | the company, when the show has one |
| `startDate` / `endDate` | `frequency: "once"` only |
| `eventSchedule` | everything else |

**Recurring shows are described by a rule, not by a list of dates.** A `Schedule` node carries `byDay`, `repeatFrequency` (`P1W` for `every`, `P1M` for the ordinals), `byMonthWeek` (1–4, and **-1** for `last`), `exceptDate` from `exclusions`, and `startDate`/`endDate` from the tighter of the venue's and the show's own `activePeriod` (ADR-016) — so a show with a known end stops in search results on the right night even if no deploy follows. Shows not running on the build date get no event node, matching the visible page.

This is the decision worth remembering: Netlify builds **on push, not on a timer**. Concrete dates baked at build time would silently rot between deploys, and an expired event costs a page its eligibility rather than merely wasting a field. A rule stays true however long the gap.

Two consequences of the data model surface here:

- **Duration, never `endTime`.** 94 shows run past midnight, so `endTime` is routinely *smaller* than `startTime` — a contradiction to any consumer that does not know the house convention. `Schedule.duration` (`PT4H`) says the same thing unambiguously. One-time events get a real `endDate` on the following day instead.
- **Real UTC offsets.** Austin is `-05:00` half the year and `-06:00` the other half, so the offset is probed per date rather than fixed. Relatedly, "today" is computed in `America/Chicago`, not UTC: the UTC date rolls over at 6–7 PM local, and karaoke happens at night, so a UTC comparison would drop an event on the very evening it runs.

**Past one-time events are not published.** They are stale by definition, and `validate-data.js` already warns about them (#169), so the dataset and the markup disagree for at most one curator cycle.

Not emitted: `offers`. The directory does not hold cover-charge data, and asserting "free" would be inventing a fact.

Pages cross-link: a venue lists the KJs and companies who host there, and each of those links back to the venues they play. This is the cross-linking ADR-011 exists to enable, and it is why the identity model had to be settled first.

`/tag/` pages are **not** generated. Two tag ids (`21+`, `18+`) are not URL-safe, and 5 of 19 tags cover two or fewer venues — thin content. Blocked on the slug decision in #170.


### Pages Excluded from Indexing

| Page | Reason | Mechanism |
|------|--------|-----------|
| `docs/index.html` | Developer documentation (Docsify) | `robots.txt` |

---

## 23 Analytics

The site counts page views with **GoatCounter** (`https://karaokedirectory.goatcounter.com`), replacing Microsoft Clarity (#467, owner's decision: keep analytics simple). GoatCounter sets **no cookies** and collects **no personal data**, so there is **no consent banner**; Clarity's banner, its `.consent-banner` styles and the `--z-consent` token are gone. What it records: the page, the referrer, and screen size and browser. There are no heatmaps or session recordings.

Implemented in `js/analytics.js`, loaded with `defer` on all four public pages (`index`, `about`, `submit`, `bingo`) and on every generated entity page (`scripts/build-pages.js`). It is a standalone IIFE, not an ES module, so it runs independently of `app.js`. It appends GoatCounter's script (`https://gc.zgo.at/count.js`, `async`, with `data-goatcounter` naming the count endpoint) to `<head>`.

### Production only

The script is added only when the host is `karaokedirectory.com` or `www.karaokedirectory.com`. Dev servers, the e2e server (:3456) and Netlify deploy previews make **no request to `gc.zgo.at`**, so they are not counted and the test suite does not depend on a third party.

### The old consent choice

Clarity's banner stored a choice in `localStorage` under `kd_analytics_consent`. Nothing reads it now; `analytics.js` removes it (inside `try/catch`, for private modes that throw).

### Related

- §20 *Security* — the privacy guarantee this section details
- §17 *About Page* — its Privacy section says the same in plain words

---

## 24 Known Discrepancies

> Items listed here represent differences found between existing documentation and code during the initial spec creation. Each must be validated and resolved.

| # | Area | Issue | Resolution | Status |
|---|------|-------|------------|--------|
| 1 | Detail pane breakpoint | CLAUDE.md said "1200px+", code uses 1400px | CLAUDE.md updated to 1400px | **Resolved 2026-02** |
| 2 | Social platforms | `url.js` supports bluesky but it was missing from CLAUDE.md venue schema | Added `bluesky` to socials in CLAUDE.md and functional spec | **Resolved 2026-02** |
| 3 | Day name casing | Data file used lowercase day names ("friday"), docs showed capitalized ("Friday") | All day entries in `data.js` standardized to initial capital ("Friday"). Matching code uses `.toLowerCase()` so no breakage. Two missed entries fixed in v1.0.5. | **Resolved 2026-02** |
| 4 | `.day-card__empty` looked dead | `.day-card--empty .day-card__content { display: none }` appears to make the "No karaoke scheduled" paragraph unreachable | It is reachable. `DayCard` renders the disclosure toggle for **any** past day, empty ones included, and `.day-card--past.day-card--expanded .day-card__content` (0,3,0) outranks the rule that hides it (0,2,0) — so a past day emptied by an active search expands to show it. Rule kept and the reasoning recorded in `views.css` (#224). | **Resolved 2026-08** |
| 5 | Detail-surface trailing margin | The last `.venue-detail__section` keeps a full bottom margin on the modal (21px) and the desktop pane (24px), stacked on each surface's own padding | #224's `.venue-card > :last-child` rule reached the A-Z inline card but not the other three surfaces, which hang `.venue-detail` on a non-`.venue-card` wrapper. #226 added a matching `.venue-detail > :last-child` rule and zeroed the 4px `.venue-detail__host` paragraph margin that was collapsing out of the last section. All four surfaces measured flush. | **Resolved 2026-08** |
| 6 | A-Z full card bottom gap | `.venue-card--full`'s bottom inset can read far more than its `padding-bottom` — 41px against 24px on one card, up to 421px on others | **Not a defect.** It is the equal-height grid stretch documented in §2: cards in a row all take the row's height, and only the content-tallest one ends flush against its padding. Verified by setting `align-items: start`, which collapses every gap to `padding-bottom` (bar the 4px in item 5). An earlier draft of this table misattributed it to margin collapsing. | **Resolved 2026-08** |
| 7 | Contrast gate covered only the day headers | `scripts/check-contrast.js` reported `14 pairs checked, all pass` while axe-core found 474 `color-contrast` violations on the live site | The script only inspects the seven day-header gradients — never body text, links or tags. Colours fixed in #229; widening the script to walk rendered text is tracked separately so the gate cannot go green over failures again. | **Partially resolved 2026-08** |

---

## 25 Change Log

| Date | Version | Change | Author |
|------|---------|--------|--------|
| 2026-02 | 1.0 | Initial Functional Specification created from codebase audit | Claude Code |
| 2026-02 | 1.0.1 | Resolved 3 discrepancies: breakpoint 1200px→1400px, added bluesky social, standardized day name casing | Claude Code |
| 2026-02 | 1.0.2 | Added Docsify documentation portal (`docs/index.html`). Updated Section 1 pages table. | Claude Code |
| 2026-02 | 1.0.3 | Fixed case-sensitivity bug in day name matching for VenueCard and editor. Added `.toLowerCase()` to comparisons. | Claude Code |
| 2026-02 | 1.0.4 | Removed references to non-existent test suite (`tests/index.html`) from all documentation. | Claude Code |
| 2026-02 | 1.0.5 | Spec audit: Added live site URL, updated venue count to 70, fixed 2 lowercase "thursday" entries in data.js, removed unimplemented event name search from Section 9, added phone field to schema. | Claude Code |
| 2026-02 | 1.0.6 | Taiga #6: Added documentation links to about.html ("For Developers" section) and footer. Updated Section 17. | Claude Code |
| 2026-02 | 1.0.7 | Taiga #20: Fixed day name casing in submit.html - dropdown values now capitalized ("Sunday" not "sunday"). | Claude Code |
| 2026-02 | 1.0.8 | Taiga #16: Added Bluesky field to editor.html and submit.html. Updated editor.js to read/write bluesky. | Claude Code |
| 2026-02 | 1.0.9 | Taiga #17: Added TikTok and YouTube fields to submit.html. Updated collectFormData(). Section 15 now lists all 7 social platforms. | Claude Code |
| 2026-02 | 1.0.10 | Taiga #18: Added Neighborhood field to submit.html Address section. Updated collectFormData() and Section 15. | Claude Code |
| 2026-02 | 1.0.11 | Taiga #19: Added special event support to submit.html. "Once" frequency with date/eventName/eventUrl fields. Updated Section 15. | Claude Code |
| 2026-02 | 1.0.12 | Added extended search results in Weekly view. When searching, shows Next Week, This Month, and Next Month sections with collapsible day cards. Updated Section 9. | Claude Code |
| 2026-02 | 1.0.13 | Migrated project management from Taiga to GitHub Issues + Projects. All work items now tracked as GitHub Issues with labels, milestones, and a Projects kanban board. Issue templates enforce documentation-first workflow. Commit convention changed from `Taiga #XX` to `#XX` (GitHub issue numbers). | Claude Code |
| 2026-02 | 1.0.14 | #16: Added frequency labels to venue cards ("Every Friday · 9:00 PM – 1:00 AM") and dedup notice to extended sections ("Plus X recurring venues already shown above"). | Claude Code |
| 2026-02 | 1.0.15 | #17: Extended sections (Next Week, Later in Month, Next Month) now always visible in Weekly view, not just during search. #18: Renamed SearchSection component to ExtendedSection. Updated Section 2 with Extended Sections subsection, rewrote Section 9 to reference it. | Claude Code |
| 2026-02 | 1.0.16 | #21: Added "+N more" indicator to compact venue cards. Shows when venue has multiple schedule entries. Updated Section 6. | Claude Code |
| 2026-02 | 1.0.17 | #22: Added implementation note blockquotes to sections 2, 3, 4, 6, 7, 9, 13, 21. Created `docs/architecture.md` and `docs/patterns.md`. Added Mermaid plugin to Docsify portal. Updated sidebar. | Claude Code |
| 2026-02 | 1.0.18 | #30: Unified frequency label and "+N more" indicator into `getScheduleContext()` in `render.js`. Removed inline logic from `VenueCard.compactTemplate()`. Updated Section 6. | Claude Code |
| 2026-02 | 1.0.19 | #31: Added Display Principle #5 — Balance Visibility. Documented in CLAUDE.md Display Philosophy section. | Claude Code |
| 2026-02 | 1.0.20 | #32: Replaced "+N more" with smart "Also [days]" / "Everyday" schedule indicator on compact venue cards. Added `buildAlsoText()` and `abbreviateDay()` helpers in `render.js`. Updated Section 6. | Claude Code |
| 2026-02 | 1.0.21 | Shareable venue links: URL hash syncs with venue selection (`#venue={id}`), share button on all detail surfaces (modal, pane, map card) with Web Share API / clipboard fallback. Added `shareVenue()` to `url.js`. Updated Sections 4, 7, 21. | Claude Code |
| 2026-02 | 1.0.22 | SEO quick wins: Added meta descriptions, Open Graph tags, Twitter Card tags, and canonical URLs to all 5 public pages. Created `robots.txt` and `sitemap.xml`. Added `noindex` to `editor.html`. New Section 22. Renumbered Sections 22–23 → 23–24. | Claude Code |
| | | *Two rows of this entry are now historical only (corrected #163): `editor.html` was removed in #95, so its `noindex` no longer exists to be listed; and `sitemap.xml` is generated by `scripts/build-pages.js` rather than authored (ADR-012). The page count was 5 until `bday.html` was deleted; it is 4.* | |
| 2026-06 | 1.0.23 | Exclusion Dates feature (#3–#8): recurring shows can be marked closed on specific dates via `schedule[].exclusions` (`"YYYY-MM-DD"` shorthand or `{date, reason}`). Weekly cards dim with a "Closed" banner; Map dims the marker and shows a "Closed Today" card banner; detail modal/pane/map-expanded show a "Closed Today" banner plus an "Upcoming closures" list (next 60 days). Added `getVenueExclusionForDate()` and `getUpcomingExclusions()` to `date.js`. New §11 "Schedule Exclusions"; updated §2, §4, §7, §8. | Claude Code |
| 2026-07 | 1.0.24 | #88: Map venue card now hides `frequency: "once"` entries dated before today (both summary and detail schedule). Added `isPastOnceEvent()` helper to `js/utils/date.js`. VenueModal and VenueDetailPane unchanged. Updated Section 4. | Claude Code |
| 2026-07 | 1.0.25 | #137: Compact card "Also …" indicator now omits past one-time events, reusing `isPastOnceEvent()`. Recurring entries unaffected; a venue whose only other entries are past shows no "Also" line. Updated Sections 2 and 6. | Claude Code |
| 2026-07 | 1.0.26 | #131: KJ index gains a filter box matching KJ *and* company names, and sorts on `getSortableHostName()` so stage titles (KJ/DJ/MC) no longer scatter names alphabetically. "Affiliations" section renamed "Companies". Updated Section 10. | Claude Code |
| 2026-07 | 1.0.27 | #124 Phase 3: submit form's host fields suggest known KJs/companies from the registries and emit a `{kjId, companyId}` ref when both sides match, falling back to the inline shape otherwise. Email body gains a HOST section saying which it was. Updated Section 15. | Claude Code |
| 2026-08 | 1.0.28 | #154: Documented the analytics consent banner as new **Section 23**; Known Discrepancies and Change Log renumbered 23→24 and 24→25. Header version/date corrected — it had read "1.0 / February 2026" since creation while this log ran to 1.0.27. Section 20 corrected: `escapeHtml()` no longer uses the DOM `textContent` technique (#147 — it did not escape quotes) and venue data is a JSON file, not a JS file. Drift-prone prose venue counts removed from Sections 1 and 11. | Claude Code |
| 2026-08 | 1.0.29 | #164: Every show on a generated entity page is now a `MusicEvent` in the page's JSON-LD `@graph` — 132 events, shared by `@id` across venue/KJ/company pages. Recurring shows use `eventSchedule` rather than materialised dates so they cannot rot between deploys; times carry real DST-aware offsets. New "Event markup" subsection in Section 22. #163: page background re-encoded to WebP at viewport width (810 KB → 105 KB) and moved to `assets/images/`; `bday.html` deleted with a 301, taking the public page count from 5 to 4; `og:image:alt` on generated pages stopped advertising the neighborhood field #170 removed. | Claude Code |
| 2026-08 | 1.0.30 | #206: An extended section now renders exactly the venues its header counts. The deduplicated list was computed, used to write the badge and the "plus N already shown above" notice, then discarded — `renderDayCard(date)` re-derived the full day — so "Later in August: 1 venue / plus 67 above" rendered 17 venues, 16 of them from that 67. `DayCard` gains an optional `venueIds` prop. Display Principle #5 now takes effect. Updated Section 2. #23 closed as wontfix in the same pass. | Claude Code |
| 2026-08 | 1.0.31 | #208: `renderTags()` deduplicates, so a tag renders at most once per card. `dedicated` and `special-event` are derived at render time and prepended by different modules; neither could see a stored copy, and `austin-deaf-club` had one — its card read "Special Event · LGBTQ+ · Special Event". The `dedicated` equivalent was latent. `validate-data.js` now warns when a venue stores a derived tag. Section 12 gains a "Derived tags" subsection; its badge class corrected from `.venue-tag` to `.tag`. | Claude Code |
| 2026-08 | 1.0.32 | #210: Removed the stored `special-event` tag from `austin-deaf-club`, the only venue that carried a derived tag. The stored and derived forms assert different things — *this venue is tagged Special Event* vs *this show is a one-off* — and agreed only because that venue had a single one-time show. The compact calendar card is unchanged (it injects the tag); the modal, detail pane, A–Z card and map card no longer show it. Star icon and `.venue-card--special-event` are unaffected, both deriving from `frequency: "once"`. | Claude Code |
| 2026-08 | 1.0.33 | #212: The submit form learned the `cities` registry — the City input is backed by a `<datalist>` from `js/data.json`, since #170 made `address.city` a closed vocabulary that `validate-data.js` hard-fails on while the form still emitted free text (it could produce `"Hutto/Round Rock"` verbatim). An unknown city still submits and the email flags it, mirroring the host fallback. Added the schema's `fifth` frequency, which the dropdown had never offered. Section 15 gains "City is a closed vocabulary". | Claude Code |
| 2026-08 | 1.0.34 | #224: Mobile-first density pass on the weekly front page. Two DOM levels removed — `.weekly-view__day` (16 per page, no CSS rule anywhere) and `.venue-card__header` in the compact card (one child on all 239 cards); 255 fewer nodes, geometry byte-identical. `.panel__header` now shares `.panel__body`'s inline padding, so a panel has one text inset instead of two 8px apart — on a phone the day name, venue name and footer count land on one line. Venue cards run full-bleed at ≤768px on `page--edge-to-edge`, widening the text column from 330px to 358px on a 390px screen. `.venue-card > :last-child` zeroes the trailing margin that left 226 of 239 cards bottom-heavy. `.weekly-view`'s duplicate block padding, the extended-section chrome and the sticky header height all tightened. Four dead CSS rules deleted, including a `@media (max-width: 768px)` block that had been overridden by an identical-specificity rule 21 lines below it. Section 19 gains "Density and alignment"; Section 2 records the full-bleed rule; Known Discrepancies gains items 4 and 5. Header version corrected 1.0.28 → 1.0.34, five entries behind this log. | Claude Code |
| 2026-08 | 1.0.35 | #226: Generalised #224's trailing-margin fix from `.venue-card` to `.venue-detail`. Since #161 the detail markup is one block hung on four wrappers, only one of which is a card — so the modal and the desktop pane still stacked a full `.venue-detail__section` bottom margin (21px and 24px) on their own padding. Added `.venue-detail > :last-child`, and zeroed `.venue-detail__host`'s last paragraph, whose 4px `--spacing-xs` margin collapsed out through both the host block and the section. All four surfaces now measure flush against their padding. Known Discrepancy 5 resolved. Discrepancy 6 records that the A-Z card's much larger bottom gap (up to 421px) is the equal-height grid stretch of §2, not a margin — an earlier draft of item 5 misdiagnosed it, and the correction is preserved so it is not repeated. | Claude Code |
| 2026-08 | 1.0.36 | #230: The venue name anchors the compact card — `--font-size-xl` at weight 700, up from `lg`/600 — and `renderTags()` moves from the bottom of the card to directly under the name, so the descriptors sit next to the thing they describe. Name margin tightens to `--spacing-xs` against the tags' `--spacing-sm`, grouping the two. The `font-size` override on `.venue-card--full .venue-card__name` is dropped so both cards speak at the same volume. Section 6 gains the compact card order. The reorder was free because #224 wrote the trailing-margin rule against `:last-child` rather than `.venue-tags` — it is position-independent, so the card stays symmetric as its last element changes. | Claude Code |
| 2026-08 | 1.0.37 | #229: WCAG AA contrast pass. axe-core found 474 `color-contrast` violations on the live site — 16 distinct colour combinations, four causes. The text ramp shifts up a step: `--text-secondary` to gray-300, `--text-muted` to gray-400 (it was gray-500 at **2.13:1**, less than half the AA bar, on the "Also every day" line of nearly every card), and `--color-gray-400` nudged to #a5acb7. `--color-gray-500` deliberately keeps its value — it paints scrollbar thumbs and hover fills, not just text. `--color-primary-light` and `--color-accent-special-event` lightened; the latter is only ever used as text. Tag palette split two ways: bright chips keep their brand colour and flip to dark ink, deep chips keep white text and darken. Badges move to `--color-primary-dark` (white on `--color-primary` is 4.47:1). Violations reach 0 at 1280px and 390px. Known Discrepancies gains item 7, recording that the CI contrast gate only ever covered the seven day headers. | Claude Code |
| 2026-08 | 1.0.40 | #223: Per-show hosts now render. Two surfaces read `venue.host` instead of resolving the effective host: the compact card (`VenueCard.js`) and the detail sections (`render.js`). The Highball — no venue-level host, seven one-time shows each carrying its own host ref — showed no host on the calendar and no "Presented By" block on any of the four detail surfaces. The card now uses `resolveHostFor(venue, schedule)`; `renderHostSection` takes the venue and enumerates both scopes via `getVenueHosts`, deduplicating by display identity and attributing shows when a venue has more than one host. Per-show `website` and `socials` reach the page for the first time. Also fixes the masked case no venue has today — a venue with both a venue-level host and a per-show override would have shown the wrong host rather than none; covered by unit fixtures since the live data cannot reach it. Sections 6 and 7 updated. | Claude Code |
| 2026-09 | 1.0.41 | #246: Schedule entries accept an optional `lastVerified` date — when a human last confirmed the show (ADR-013 §4: per show, never backfilled). `validate-data.js` warns past 60 days, fails on a future date, and prints coverage; `check-curator-drift.js` matches entries on everything except that date and compares it by direction, so stamping a show in the curator no longer reads as a fatal loss. New §11 "Show Verification". Display deliberately silent — the `?fresh=1` lens is #259. | Claude Code |
| 2026-09 | 1.0.42 | #259: The freshness lens. `?fresh=1` reveals each show's `lastVerified` — "✓ Verified Aug 28 · 6d" or "Not verified" — on the calendar cards, as a Verified column in the detail schedule table on all four surfaces, and on the KJ dossier's show rows, with a corner indicator. URL-only and off by default: the owner's answer to the display question ADR-013 §4 deferred is that visitors see nothing unless they ask. New `js/utils/freshness.js`; `readLocation()` gains `fresh`; `date.js` gains `formatDateMonthDay()` (now also used for upcoming closures and the "Also" list), `daysSince()`, `freshnessOf()` and `FRESHNESS_HORIZON_DAYS`. New §18 subsection; §7 and §11 updated. | Claude Code |
| 2026-08 | 1.0.43 | #238: Tag colours moved from `data.json` to authored CSS (ADR-014). `tagDefinitions` now carries labels only — 38 presentation values left the curator's file, `initTagConfig()` stopped injecting a stylesheet, and `buildTagStyles` plus its colour-validation machinery were deleted. The authored rules preserve the #229 WCAG palette exactly (axe verified 0 violations). Schema accepts the old fields as documented-ignored so a stale master cannot hard-fail CI; `validate-data.js` warns instead. The curator master was migrated in the same change. Section 12 rewritten; its Color column — which had drifted to the pre-#229 values — removed. | Claude Code |
| 2026-09 | 1.0.44 | #263: Announcements. Schedule entries gain `verifiedBy` (`announcement` \| `check` — the evidence behind `lastVerified`; absent reads as check) and `announcedFor` (the night the latest announcement referred to), with `dependentRequired` so `announcedFor` ⇒ `verifiedBy` ⇒ `lastVerified`. The weekly calendar card carries a public "📣 Announced" line on that night (`.venue-card__announced`, `isAnnouncedOn()`), the `?fresh=1` lens says "Announced Sep 6 · today", the validator warns on an announced night that cannot render, and `curator:check` treats underscore-prefixed keys as curator-private at every level and compares the verification fields by direction. `date.js` gains `toLocalISO()`, folding two inline copies. The announcement itself stays in the curator (#264). Sections 6, 11, 18 updated; ADR-013 addendum. | Claude Code |
| 2026-08 | 1.0.45 | #218: `app.js` rendered the initial view twice on any deep link that named a non-default view. `setState({ view })` notified the `view` subscriber *and* the explicit `renderView()` ran, so a view was built, destroyed and rebuilt before first paint; `?view=weekly` rendered once only because `setState` stays quiet when the value already matches. State is now seeded before the subscription, so one render covers both cases — the same ordering `hostFilter` already relied on. This was the root cause behind the frozen map in #215/#217; `MapView.destroyed` still guards the symptom, since any future view doing async work in `afterRender()` would hit it. Measured 5 renders of `#main-content` to 4 on `?view=map` and `?view=alphabetical`, with `?view=weekly` unchanged. Section 4 implementation note updated. | Claude Code |
| 2026-08 | 1.0.46 | #221: Deleted the map's venue-count bar. `.map-view__info` was built by `MapView.template()` on every render and displayed on none — `body.view--map .map-view__info { display: none }` applies whenever a map is on screen, which is the only time the element exists. Its hint also pointed at `editor.html`, retired to `_deprecated/` in favour of the curator. Removed the markup, six CSS rules (one of them equally unreachable under `.page--edge-to-edge`), and the now-unused `getAllVenues` import. Section 4's "Venue Count Info" heading went with it — the spec documented as a live feature something no visitor could ever see. Deleted rather than revived: it served the coordinate-backfill era and all 75 active venues are now geocoded, so it would read "75 of 75", and a status bar fights immersive mode. | Claude Code |
| 2026-09 | 1.0.47 | #267: Under the `?fresh=1` lens an unverified show now renders nothing — no "Not verified" line on the card, no cell in the schedule table, nothing on the dossier row — and the table's Verified column appears only when some show at the venue is verified. The lens is an internal testing aid; the only public signal remains the Announced marker (#263). Section 18 and the §7 sections table updated; the lens e2e stamps every served entry in flight so its lens-on assertions stay deterministic. | Claude Code |
| 2026-09 | 1.0.48 | #275: One confirmation per show (ADR-015). `verifiedBy` and `announcedFor` are removed; `lastVerified` is redefined as the **show date the latest evidence confirms** and may be in the future. `isAnnouncedOn()` becomes a date equality, `freshnessOf()` gains an `upcoming` state, and the lens reads "Announced for Oct 1" / "Verified today" / "Verified Aug 28 · 9d". The validator warns when a date is not a night the show runs and fails only past 366 days ahead; `date.js` gains `nextOccurrence()` and `lastOccurrenceOnOrBefore()`, which the curator imports instead of copying schedule rules. Three of the five stored dates migrated back to real show nights. Sections 6, 11, 18; ADR-013 addendum superseded. | Claude Code |
| 2026-09 | 1.0.49 | #277: Publish button. New `scripts/publish-data.js` takes a curator export live — drift check against what `main` holds, validator, then a branch, a commit and a PR through the GitHub API, with no ticket by design. `check-curator-drift.js` gains a three-way mode: with a record of the last publish, a repo value is at risk only where it differs from that, so an ordinary edit (a rename, a corrected address, a show moved half an hour, a date corrected backwards) is informational rather than fatal. Strict mode is unchanged when no record exists. New section 16 "Publishing Venue Data"; CLAUDE.md gains its first project-specific deviation. | Claude Code |
| 2026-09 | 1.0.50 | #285: the first publish is a reviewed step rather than a silent refusal. `publish-data.js` detects a missing baseline, prints every difference, and requires `--adopt-baseline` (a button in the curator) to record the live file as the starting point and proceed. Auto-seeding was rejected: a baseline equal to the live file disables the stale-master check permanently. A dry run previews the adoption into a scratch file and records nothing. New `baselineDecision()` and `firstPublishNotice()`, both unit-tested. | Claude Code |
| 2026-09 | 1.0.51 | #290: §11 "Storage and Data Flow" rewritten to match the code. It still described Supabase as wired but disabled through `js/config.js`, and a three-step fetch chain (a 30-minute `sessionStorage` cache, Supabase `fetchVenueData()`, then `js/data.json`) — all removed by ADR-009, and contradicted by the "Supabase — parked" subsection directly below. The load path is one `fetch` of `js/data.json` in `loadData()`, with no cache. The debug indicator's source label is a constant `local-json`, not a choice among three. Serving instructions point at `npm run dev` rather than `python -m http.server` / `npx serve`. | Claude Code |
| 2026-09 | 1.0.52 | #288: Show lifespan (ADR-016). A recurring schedule entry may carry its own `activePeriod` — the known first and last night of that show, each optional and never backfilled; a change is an end plus a start, a correction an edit. `scheduleMatchesDate()` honours it, so every date-aware surface inherits it; surfaces with no date list only shows running today (`activeEntries()`), with no announcement of what is coming. `isActiveOn()` now answers for venues and shows alike. The validator fails a window that ends before it starts and warns on a show ended 30+ days, an exclusion outside its window, overlapping lives of one slot, and a venue with nothing running today. JSON-LD takes the tighter window; debug mode shows it. `data.json` is named as a stand-in database, the validator as its constraint layer. New §11 "Show Lifespan"; §2, §6, §10, §11, §13, §22 updated. | Claude Code |
| 2026-09 | 1.0.53 | #288: the curator side, and pruning becomes flag-then-ask. The owner's call: removing ended shows is a section of the curator, never a side effect of Save or Export. The curator's "To prune" dashboard tab lists every show more than 30 days past its final show (ended recurring shows) or date (spent one-time events), counted with the repo's `pruneDueFrom()` and `PRUNE_AFTER_DAYS` so it agrees with the validator (#380), each row reading "ended as of Nov 25 (final show Nov 24)" and the header counts them; each removal is a click behind a confirmation that names any venue left empty. Each schedule row gains a lifespan panel (first/last night, and **Split** for a change on a date). The curator's derived `lastVerified` ignores records for nights outside a show's lifespan; an ended show reads "ended" and leaves the overdue/never counts; and the curator's export check refuses the windows the repo would reject (ends before it starts, empty, on a one-time event, venue-level without a start), warning on overlaps. §11 "Show Lifespan" updated; ADR-016 decision 5 and its curator consequence reworded to match. | Claude Code |
| 2026-10 | 1.0.54 | #305: debug mode shows each show's source link — the post behind its latest confirmation — on cards and in the detail schedule table, from `js/sources.local.json`, which only the curator's local preview serves (generated on request, never on disk). Requested only in debug mode on a local host; the public file and the deployed site carry no links. New §18 "Source links — local only". | Claude Code |
| 2026-10 | 1.0.55 | #322: Venues and schedule entries accept `created` (the day the record was added) and recurring entries accept `featured` (`true` or a `{start?, end?}` placement window; not on one-time events), the data behind day-card sections (ADR-017, spike #320). The validator fails a placement that ends before it starts and warns on a spent placement and on a `created` after its own `activePeriod.end`; new `test/validate-data.test.mjs` runs the CLI against mutated copies. `created` reconstructed once from git for the seven records first published in the previous 30 days. Not displayed yet (#324). New §11 "Created and Featured". | Claude Code |
| 2026-10 | 1.0.56 | #338: data PRs merge themselves. `publish-data.js` turns on auto-merge for each data PR it opens, so a publish goes live once both required checks pass, with no trip to GitHub; branch protection is unchanged. Best effort, with `--no-auto-merge` to opt out. Replaces, for now, the data-branch plan (ADR-019 deferred, #337). | Claude Code |
| 2026-10 | 1.0.57 | #324: day-card sections on by default. Every day card groups its shows into Specials → New → Featured → Verified → the rest, each show in exactly one, alphabetical within each, empty sections not rendered; both 30-day windows count from today, Featured from the card date. The `?sections=1` flag and the `?featured=` stand-in are gone; Featured reads only `schedule[].featured`. ADR-017 accepted and Display Philosophy #1 amended. New `e2e/day-card-sections.spec.js`. New §2 "Sections". | Claude Code |
| 2026-10 | 1.0.58 | #329: recurring schedule entries accept `changed`, the date an existing show's details last changed. A change on a date (an ADR-016 Split) sets the night it takes effect; a correction sets the day it was corrected (owner decision: any detail change to a show that isn't new). The validator warns when it falls before the entry's `activePeriod.start`, and fails it on one-time events. Nothing writes or displays it yet (#331/#332 write it, #335 shows it). §11 "Created and Featured" becomes "Created, Changed and Featured". | Claude Code |
| 2026-10 | 1.0.59 | #330: one verification clock. `VERIFIED_WINDOW_DAYS = 30` in `js/utils/date.js` replaces the 60-day `FRESHNESS_HORIZON_DAYS`; the day-card sections, the `?fresh=1` lens and the validator (which mirrors the number, guarded by a unit test) now agree that a show confirmed fewer than 30 days ago is fresh and day 30 is out. Previously a show left the public Verified section a month before anything called it overdue. The curator's own 30/60/90 setting goes with #333. | Claude Code |
| 2026-10 | 1.0.60 | #335: an **Updated** section under New. An existing show whose `changed` is within 30 days of today goes there: any detail change to a show that isn't new, a Split or a correction. New now ignores `activePeriod.start` on an entry carrying `changed`, so a Split's new entry reads as Updated, not New. Updated is sky (`#38bdf8`, 4.91:1 worst case). Order: Specials → New → Updated → Featured → Verified → the rest. | Claude Code |
| 2026-10 | 1.0.61 | #325: in debug mode each calendar card says why it is in its day-card section, naming the deciding date and the record (show or venue): `sectionReason()` in `js/utils/sections.js`, rendered by `getDebugHtml()` as `.venue-card__debug-section`. No markup outside debug mode. §18 updated. | Claude Code |
| 2026-10 | 1.0.62 | #336: the machinery for keeping two copies of the data in step is retired, now that the curator keeps one (#331): `check-curator-drift.js`, `npm run curator:check`, the three-way publish baseline and `--adopt-baseline`. `publish-data.js` instead refuses when `main` isn't what the curator last published, unless a data PR is merging (`mainGuard()`). A CI step fails any non-`data/` PR that touches `js/data.json`. Debug-mode source links (#305) are removed. | Claude Code |
| 2026-10 | 1.0.63 | #332: the curator's show actions are one panel. The Form holds venue facts only; its schedule rows are read-only with a ✎ that opens the same panel as the Posters screen's: Confirm, Correct it, Changes from…, Night off, Last night, ☆ Feature, + show, + one-time. Lifespan and placement move into it from the Form row; the row's ✓ next, 📣, inline inputs and "Verify all shows today" are retired. No change to the site or the data shape. |
| 2026-10 | 1.0.64 | #333: the curator opens on **Today**: Due this week (next night within 7 days and not confirmed for it, by the repo's `nextOccurrence`; never-verified first; contact, ✓ and the show panel on each row), Inbox, Publish (changes since the last publish) and Watch (New/Updated via `sections.js`, placements this week, To prune). The Dashboard's tabs become one searchable Shows table, and the per-browser overdue setting gives way to `VERIFIED_WINDOW_DAYS`. No change to the site or the data shape. |
| 2026-10 | 1.0.65 | #349: the curator's Posters screen ends every poster one of four ways — Confirm, Park (`posters/_parked/`, returnable), Skip, Delete (`posters/_deleted/`, never removed from disk) — chosen before Submit, with a live "What will change" preview diffing the data since the poster came up. Park/Note only (which kept nothing since #331), Discard and Not a poster are retired. No change to the site or the data shape. |
| 2026-10 | 1.0.66 | #334: one Publish button. The curator autosaves (Save and Export leave its header; Ctrl+S remains). `publish-data.js` summarises a publish in six groups — Confirmed, Changed, Added, Ended, Removed, Edited — with shows lined up by identity, and a publish while a data PR is open commits to that PR instead of opening another. |
| 2026-10 | 1.0.67 | Curator, from the first real-world run: #353 adding a show confirms it (`lastVerified` = its first night); #355 one page at a time — saves carry a revision, an older one is refused and other open pages are told to reload, after two open pages erased a published show (PR #354); #357 three screens, Today · Work · Shows, with Work merging Posters and the Form (venue details open in place) and the counts line moved to Today. No change to the site or the data shape. |
| 2026-10 | 1.0.68 | #359: the curator's **Changes** tab — every unpublished change against `last-published.json`, editable in place (show ✎, Edit venue, Undo changes, Bring it back), with blocking issues (red) and missing-but-optional info (amber) under each venue, and a Publish button that waits for the blockers. The curator's mirror of the repo's rules now also requires a 5-digit ZIP, as the schema does. No change to the site or the data shape. |
| 2026-10 | 1.0.69 | #360: the curator's tabs become Today · Venues · Input · Changes · Shows, with one editor drawer for a venue and its shows on every tab (no inline editing anywhere); Venues is the A–Z list and the sidebar goes; Input starts from the source (poster, post or link, call, email, tip) and each Submit writes a private input-log entry to `notes.json`, never published. No change to the site or the data shape. |
| 2026-10 | 1.0.70 | #368: the 1400px breakpoint is gone, and with it the desktop detail pane (`VenueDetailPane`, the two-pane `.app-layout` grid, `.detail-pane*` styles). Wide screens fall back to the 769px+/1024px layout and open the venue modal at every width; the modal's `innerWidth < 1400` guard is removed. The footer is a plain body-level sibling again. §7, §8 (kept as a removal note), §19, §21 and the share-button table updated. | Claude Code |
| 2026-11 | 1.0.71 | #373: an ended show is labelled (ADR-020, amending ADR-016 §4 and Display Philosophy #7). A recurring show past its `activePeriod.end`, with no entry starting the day after, carries a diagonal "Ended" banner on every calendar card, past nights included, and is listed on the nights it would have run for 14 days after its last night. New `ended` day-card section, last and unheaded; not counted in the footer. New `e2e/ended-show.spec.js`. | Claude Code |
| 2026-11 | 1.0.72 | #378: Ended is decided per card, from its own night (ADR-020 amended). The nights after a last night are bannered whatever today is, so an ending entered ahead of time reads correctly at once; the show's own nights read normally until the last night arrives (today ≥ `end`, previously the day after), then every card is bannered. New `isEndedOn()`; used by the card, the footer count and `sectionOf()`. #376-style footer-count and section-order fixes in `e2e/day-card-sections.spec.js`, which today's real data (Wildflower's grace night) had begun to fail. Updated Section 11. | Claude Code |
| 2026-11 | 1.0.73 | #388: the submit form flags what a real submission got wrong, without blocking. Section 15 gains "Checks that flag rather than block": social links are checked against their network and a mismatch is left out of the JSON and reported under `SOCIAL LINKS:`; the Show Name field is offered on recurring entries (email-only; `eventName` is still written only for one-time events); a dated event link on a recurring show is flagged; non-weekly shows are asked for their next date, KJs whether they are the host named, and everyone whether karaoke is the whole night (all email-only); the street is tidied on submit. "Email body format" rewritten: the TODO points at the curator instead of hand-editing `data.json` (ADR-018), and the JSON heading no longer claims "copy/paste ready" when a host, city or social note has to be dealt with first. | Claude Code |
| 2026-11 | 1.0.74 | #390: a schedule entry accepts `ticketed` (boolean), for the directory's first show that needs a ticket. The calendar card derives a **Ticketed** badge from it (after Special Event, before the venue's tags); the label is built in (`DERIVED_TAG_LABELS`), so nothing is added to `tagDefinitions`. A ticketed show's event link reads "Tickets" with the ticket icon on the card, the detail schedule table and the map card (new `renderEventLink()`), and its JSON-LD event says `isAccessibleForFree: false`. No price is stored. Updated Sections 6, 11 and 12. | Claude Code |
| 2026-11 | 1.0.75 | #380 (part 1): the extended sections follow the viewed week. The third section is now the month after "Later in [Month]", where it used to be the month after the current date, which repeated a month or put one out of order once the user navigated forward (and from late in a month, even on the current week). Its 60-day cap still counts from the current date. `getNextMonthRange(laterInMonthStart, { currentDate, maxDays })`; `WeeklyView` names the week on screen `viewedWeekStart`. New unit tests and `e2e/extended-sections.spec.js`. Updated Section 2. | Claude Code |
| 2026-11 | 1.0.76 | Curator, from a review of its issue history (no site change; the curator lives outside the repo). #382: Today's **Due** follows the 30-day Verified clock instead of the week — a confirmed show is due at day 25+, never-verified shows are a separate folded backlog, and both are grouped by host with **Confirm all N**. #385: **Check ↗** on a row or host group opens the best link on file in the companion window, or a Facebook search when there is none. #383: *Correct it* applied with nothing altered only confirms (it used to mark the show Updated); *Last night* becomes **Ended**, "ended as of", defaulting to yesterday. #384: every panel action stamps at once on every tab, Input included; Input's Submit files and logs. #386: a night off can be removed, **End all shows…** on a venue, To prune is its own card, stale "click Save" wording gone. (1.0.73 is #380's, on its own branch.) |
| 2026-11 | 1.0.77 | #395, #393: CI no longer runs the full Playwright suite on a data publish. A PR whose only changed file is `js/data.json` runs the validators, the unit tests, the generated-page build and a four-test smoke subset (`e2e/data-smoke.spec.js`, tagged `@data-smoke`, `npm run test:smoke`): the calendar renders, the A to Z view holds every active venue, a venue detail opens, the submit page builds its tag list, and no page errors. Every other PR and every push to main run the full suite as before, and it now also runs nightly against the live data and on demand. The Ticketed spec no longer depends on live data (#393), which had blocked a valid publish. No application behaviour changed. | Claude Code |
| 2026-11 | 1.0.78 | #399: when `js/data.json` fails to load, the page no longer renders an empty week. `loadData()` returns `false` and `init()` stops before the navigation and view; `#main-content` shows "Couldn't load the schedule" (or that the browser is offline) with a **Retry** button that reloads. The raw error text is console-only. New `e2e/data-load-error.spec.js`. Updated Section 11. | Claude Code |
| 2026-11 | 1.0.79 | #400: the calendar no longer jumps back to today on every filter change or search keystroke. `WeeklyView` remembers the week it last scrolled for (`_scrolledWeek`) and scrolls to today only when the viewed week changes: first render or week navigation. New `e2e/weekly-scroll.spec.js`. Updated Section 2 "Auto-Scroll". | Claude Code |
| 2026-11 | 1.0.80 | #401: the calendar's Today is the night under way until **1 AM** (owner's decision; the ticket proposed 4 AM). New `displayToday()`, `isPastDay()` and `NIGHT_ROLLOVER_HOUR` in `js/utils/date.js`; `isToday()` and `isCurrentWeek()` read it, and so do the initial `weekStart`, `goToCurrentWeek()`, `WeeklyView.scrollToToday()` and the jump-to-today button. Matching, Ended and the 30-day clocks stay on calendar dates. DayCard's private `isPast()` is gone. New unit tests and `e2e/night-rollover.spec.js`; five real-data specs pin the page clock to noon (`e2e/helpers/clock.js`) so their Today agrees with Node's after midnight. New Section 2 "Tonight Lasts Until 1 AM". | Claude Code |
| 2026-11 | 1.0.81 | #463: `?print=<day>` prints one night's shows as plain text for a social media post, with a Copy button. `<day>` is `today`, `yesterday`, `tomorrow` or `MMDDYYYY`; the three words count from `displayToday()`, so until 1 AM "today" is the night under way, as on the calendar. Anything else says what is accepted. Specials first, then alphabetical; nights off and Ended cards left out. New `js/utils/print.js` (`parsePrintDate`, `printableShows`, `formatShowLine`, `formatPrintout`), `readLocation()` gains `print`, `app.js` gains `renderPrintout()`. New `test/print.test.mjs`, `e2e/print-view.spec.js`. New Section 2 "Plain-Text Printout". | Claude Code |
| 2026-11 | 1.0.82 | #465: a show on its night off sorts to the bottom of that day, after the rest and before Ended, in a new unheaded **closed** section, instead of keeping New, Updated, Featured or Verified (owner's decision). Only that night moves; Ended wins over closed. `sectionOf()` returns `closed` via `getScheduleExclusion()`; `sectionReason()` gives "Closed: <reason> (night off)". New unit tests in `test/sections.test.mjs`. Updated Section 2 "Sections", ADR-017 amendment. | Claude Code |
| 2026-11 | 1.0.83 | #467: Microsoft Clarity replaced by **GoatCounter**, and the consent banner removed (owner's decision): GoatCounter sets no cookies and collects no personal data. `js/analytics.js` adds the GoatCounter script on the production host only; it also clears the old `kd_analytics_consent` key. `.consent-banner` CSS and `--z-consent` removed. about.html Privacy rewritten. Section 23 rewritten and renamed "Analytics"; §20 Privacy updated. | Claude Code |
| 2026-12 | 1.0.84 | #474: the data-publish summary words an ending "ended as of <date>", as the curator's *Ended* action does, instead of "last night <date>": since #383 the curator enters `activePeriod.end` as any day, often the day the owner found out, so the summary does not claim it was a show night. Wording only; the site still counts Ended from `end` (§11) until #380 derives a final show. Updated Section 16. | Claude Code |
| 2026-12 | 1.0.85 | #380 §2–§3: the two dates named. New §2 "Card Date and Current Date" says which date every date rule reads. In code, `asOf` becomes `currentDate` and card-night parameters become `cardDate`; the options of `sectionOf` / `sectionReason` / `groupShows` are now `{ cardDate, currentDate }` (were `{ date, asOf }`), and the `currentDate` parameter of `getScheduleContext` (it held the card date) is now `cardDate`. Also a doc-comment typo fixed ("bans" → "banners"). No behaviour change. | Claude Code |
| 2026-12 | 1.0.86 | #380 §4 (owner, 2026-11-05; #476 folded in): Ended counts from the **final show**, derived from `activePeriod.end` (now "ended as of", any day) as the last night the show ran on or before it, skipping nights off (`finalShow()`). Rule 1: a card after the final show is bannered on its nights within 14 days, plus always the first missed night (`firstMissedNight()`), so a monthly show gets one Ended card. Rule 2: a card on or before it reads normally until the current date is past it, so a final show tonight reads normally tonight (#378 bannered from `end` itself). Late entries go quiet. The prune timer counts from the same date (`pruneDueFrom()`, `PRUNE_AFTER_DAYS`); the validator mirrors both and its warning names the final show; the curator's To prune list reads the repo's helper. Debug text "Ended: final show …". "Last night" reworded across the docs, ADR-016 §5 and ADR-020 §1/§3/§4 amended, schema description updated. §11 "Show Lifespan" updated. | Claude Code |
| 2026-12 | 1.0.87 | #380 §5 (owner, 2026-11-05): the surfaces with no date of their own (detail table, map compact card, host section, KJ views, generated pages) list shows through `listedEntries()` instead of `activeEntries()`: a known ending reads **"Ending on <final show>"**, a recent one **"Ended"** for the calendar's listing window (14 days, or the first missed night if later), then it drops off. A Split's old half is never labelled; a start is still not announced. The map's All filter keeps a venue whose only show is listed as Ended. `build-pages.js` loads the rule from `date.js`; an ended show on a generated page has no event markup. ADR-020 §6 and ADR-016 §4 amended |
| 2026-12 | 1.0.88 | #380 §6 (owner, 2026-11-05): "Upcoming closures" looks **30 days** ahead (`UPCOMING_CLOSURE_DAYS`, was a hard-coded 60; day 30 outside) from the current date, and lists only closures on nights the show would actually run — not off its pattern, outside its lifespan or after its final show. The map compact card now carries the same line under its schedule. |
| 2026-12 | 1.0.89 | #380 §7 (owner, 2026-11-05): search is **per show**. `showMatchesSearch(venue, entry, query)` matches the venue's name, city, tags and "dedicated" (true of every show there) or that show's own resolved host, so a KJ search lists only that KJ's nights (Wicked Wings). The calendar filters each show in `getVenueEventsForDate()`; the A–Z list matches a venue fact or a listed show's host. A venue host every show overrides matches nothing. The map stays search-free (#217). The last part of #380 |
| 2026-12 | 1.0.90 | #484 (owner): the curator flags **venues gone quiet** and asks, never decides. A Today card lists every active venue whose shows have all ended, the latest final show more than `PRUNE_AFTER_DAYS` ago, with nothing coming up: **Deactivate** (`active: false`, shows kept), **Keep active** (a private `keptActive` note in `notes.json`, asked again once a later show there ends) or the editor's Delete venue. To prune no longer lists such a venue's shows, because the schema needs one show on every venue, active or not; its warning about emptying a venue said "deactivate it", which never passed, and now says so. §11 "Show Lifespan" updated. No change to the site or the data shape. | Claude Code |
| 2026-12 | 1.0.91 | #486: the curator's editor is a **view of its own**, no longer a drawer squeezed beside the screen it was opened from. It takes the whole screen under the header (the poster stays in view on Input), and Back, Done and Esc return to the same place. The curator's screens wrap at half-screen width, text is larger, the venue form no longer clips, and keyboard focus is visible. No change to what any action writes, to the site, or to the data shape. | Claude Code |
| 2026-12 | 1.0.92 | #403 (owner, 2026-12-03): the map's floating card leads with **"Tonight: <times>"** when a show runs on the current date, and folds seven identical nightly lines into one **"Every night"** line. No show tonight (or a night off) means no lead line and no "Next" line, just the plain schedule: the date filter is how a user finds another night. Section 4 and the card-date table updated. | Claude Code |
| 2026-12 | 1.0.93 | #491 (owner, 2026-12-24): a major holiday's day card carries a notice that hours and openings may not be as posted, and to contact the venue. Eight holidays, derived from the card date (`holidayOn()`), not stored. Section 2 gains "Holiday Notice". | Claude Code |

---

*This document is the authoritative record of application behavior. See `CLAUDE.md` for development workflow, architecture decisions, and project history. See `README.md` for public-facing documentation.*
