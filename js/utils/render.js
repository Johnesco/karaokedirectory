/**
 * Shared rendering utilities
 * Provides reusable HTML generation for venue display components
 */

import { escapeHtml } from './string.js';
import { formatScheduleEntry, formatActivePeriodText, formatDateMonthDay, scheduleMatchesDate, WEEKDAYS, getVenueExclusionForDate, getUpcomingExclusions, getScheduleExclusion, formatTimeRange, isPastOnceEvent, activeEntries, listedEntries, startOfToday } from './date.js';
import { buildMapUrl, buildDirectionsUrl, createSocialLinks, formatAddress, sanitizeUrl } from './url.js';
import { isFreshLens, renderFreshness } from './freshness.js';

/**
 * Resolve the effective host for a single show.
 * Per-show host overrides venue host; falls back to null when neither is set.
 * @param {Object} venue - Venue data
 * @param {Object} scheduleEntry - One entry from venue.schedule
 * @returns {Object|null} Host object ({ name?, affiliation?, website?, socials? }) or null
 */
export function resolveHostFor(venue, scheduleEntry) {
    return scheduleEntry?.host ?? venue?.host ?? null;
}

/**
 * Enumerate every host associated with a venue: the venue-level host (if any)
 * plus each schedule entry that carries its own per-show host. Single source of
 * truth for "who hosts here" — consumed by host search (venueMatchesHost), the
 * KJ index, and the KJ dossier.
 *
 * Full-object override semantics mean a per-show host does not inherit the venue
 * host; both still appear here because both are genuinely associated with the
 * venue (the venue host covers the non-overridden shows).
 *
 * Per-show hosts come only from the shows a date-less view lists on
 * `currentDate` (`listedEntries`, #380 §5): running, ending, or ended within
 * the listing window. A KJ whose show ended longer ago is no longer associated
 * with the venue, and one whose show has not started yet is not announced.
 *
 * @param {Object} venue
 * @param {Date} [currentDate] - The current date (defaults to today)
 * @returns {Array<{ host: Object, scope: 'venue'|'show', scheduleEntry: Object|null }>}
 */
export function getVenueHosts(venue, currentDate = startOfToday()) {
    const hosts = [];
    if (venue?.host) hosts.push({ host: venue.host, scope: 'venue', scheduleEntry: null });
    for (const { entry } of listedEntries(venue?.schedule, currentDate)) {
        if (entry.host) hosts.push({ host: entry.host, scope: 'show', scheduleEntry: entry });
    }
    return hosts;
}

/**
 * @param {Object} venue
 * @returns {boolean} True if any schedule entry carries its own host
 */
function hasPerShowHosts(venue) {
    return getVenueHosts(venue).some(h => h.scope === 'show');
}

/**
 * Human label for one schedule entry. Shared by the schedule table's Day column
 * and the host section's attribution, so the two name a show the same way.
 *
 * `short` drops the event name from one-time entries, leaving the date. The
 * table needs the name — it is the row's identity. The host section does not:
 * listing four Highball nights in full repeats "Karaoke with Xpider @ Highball!"
 * four times to say something the host's own name already said.
 *
 * @param {Object} entry
 * @param {Object} [options]
 * @param {boolean} [options.short=false]
 * @returns {string}
 */
function scheduleEntryLabel(entry, { short = false } = {}) {
    const f = formatScheduleEntry(entry, { showEvery: true });
    if (entry.frequency !== 'once') return `${f.frequencyPrefix}${f.day}`;
    return short ? f.day : `${f.frequencyPrefix} — ${f.day}`;
}

/**
 * Render a schedule table for venue details.
 * When any schedule entry has its own host (multi-host venue, e.g. The Highball),
 * a Host column is added. Otherwise the column is omitted and host info lives
 * in the venue-level "Presented By" section as before.
 *
 * Under the freshness lens (?fresh=1, #259) a Verified column is added too,
 * on the same conditional pattern — so the four surfaces that share this
 * table (modal, map expanded card, A–Z full card) all get it
 * from one place, and the default page's markup is untouched. It appears only
 * when some show here is verified (#267): an unverified show says nothing,
 * so a venue with nothing verified gets no column at all.
 * @param {Object} venue - Full venue object (needs .schedule and optionally .host)
 * @returns {string} HTML string for schedule table
 */
export function renderScheduleTable(venue) {
    // What a date-less view lists (#380 §5): shows running today, a known
    // ending labelled "Ending on …", and a recently ended show labelled "Ended".
    // A not-yet-started show waits for its first night (ADR-016).
    const listed = listedEntries(venue?.schedule);
    const schedule = listed.map(l => l.entry);
    if (schedule.length === 0) {
        return '<p>No schedule information available.</p>';
    }

    const showHostColumn = hasPerShowHosts(venue);
    const showVerifiedColumn = isFreshLens() && schedule.some(entry => entry.lastVerified);

    const rows = listed.map(item => {
        const { entry } = item;
        const formatted = formatScheduleEntry(entry, { showEvery: true });
        const dayLabel = scheduleEntryLabel(entry);

        const eventLink = renderEventLink(entry);

        const hostCell = showHostColumn
            ? `<td data-label="Host">${escapeHtml(formatHostDisplay(resolveHostFor(venue, entry)))}</td>`
            : '';

        // An unverified show leaves the cell empty, and the <480px stacked
        // layout hides empty cells (td:empty) — which is the point (#267).
        const verifiedCell = showVerifiedColumn
            ? `<td data-label="Verified">${renderFreshness(entry, { block: 'venue-detail' })}</td>`
            : '';

        // data-label drives the stacked card layout on small phones (<480px),
        // where the table collapses to label/value rows — see components.css.
        return `
            <tr>
                <td data-label="Day">${dayLabel}${eventLink}${renderListedState(item)}</td>
                <td data-label="Time">${formatted.time}</td>
                ${hostCell}
                ${verifiedCell}
            </tr>
        `;
    }).join('');

    return `
        <table class="venue-detail__schedule-table">
            <thead>
                <tr>
                    <th>Day</th>
                    <th>Time</th>
                    ${showHostColumn ? '<th>Host</th>' : ''}
                    ${showVerifiedColumn ? '<th>Verified</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${rows}
            </tbody>
        </table>
    `;
}

/**
 * The link (or marker) that follows a show in a schedule list.
 *
 * A ticketed show (#390) reads as tickets: its event link takes the ticket
 * icon and the title "Tickets", and a ticketed show with no link still gets
 * the icon, so the fact is visible wherever the show is listed. Any other
 * show keeps the plain "Event page" link, or nothing.
 *
 * @param {Object} entry - Schedule entry
 * @returns {string} HTML string with a leading space, or ''
 */
export function renderEventLink(entry) {
    const ticketed = Boolean(entry?.ticketed);
    if (entry?.eventUrl) {
        const title = ticketed ? 'Tickets' : 'Event page';
        const icon = ticketed ? 'fa-ticket' : 'fa-arrow-up-right-from-square';
        return ` <a href="${escapeHtml(sanitizeUrl(entry.eventUrl) || '')}" target="_blank" rel="noopener noreferrer" class="schedule-event-link" title="${title}"><i class="fa-solid ${icon}"></i></a>`;
    }
    return ticketed
        ? ' <span class="schedule-event-link schedule-event-link--ticketed" title="Ticketed"><i class="fa-solid fa-ticket" aria-hidden="true"></i><span class="sr-only">Ticketed</span></span>'
        : '';
}

/**
 * The seven entries of a show that runs every night at the same times (#403),
 * or null. All seven must be running weekly entries, one per weekday, that
 * would print the same line: same times, same event link, same ticketed flag.
 * @param {Array<{entry: Object, state: string}>} listed - From listedEntries
 * @returns {Object[]|null} The seven entries, or null when they do not collapse
 */
function nightlyRun(listed) {
    const weekly = listed.filter(item => item.state === 'running' && item.entry.frequency === 'every');
    if (weekly.length !== 7) return null;
    const first = weekly[0].entry;
    const days = new Set(weekly.map(item => String(item.entry.day).toLowerCase()));
    if (days.size !== 7) return null;
    const same = weekly.every(({ entry }) =>
        entry.startTime === first.startTime && entry.endTime === first.endTime &&
        (entry.eventUrl || '') === (first.eventUrl || '') && !!entry.ticketed === !!first.ticketed);
    return same ? weekly.map(item => item.entry) : null;
}

/**
 * Render a compact schedule list (div per entry, no table) for summary cards.
 * Used by MapView's marker-popup card where a table would be too heavy.
 * @param {Object[]} schedule - Array of schedule entries
 * @param {Object} [options]
 * @param {boolean} [options.collapseNightly=false] - Fold seven identical
 *   nightly entries into one "Every night" line (#403, the map card only)
 * @returns {string} HTML string of <div> elements, or empty string
 */
export function renderScheduleCompact(schedule, { collapseNightly = false } = {}) {
    const listed = listedEntries(schedule);   // #380 §5, as renderScheduleTable
    if (listed.length === 0) return '';
    const nightly = collapseNightly ? nightlyRun(listed) : null;
    let nightlyDone = false;
    return listed.map(item => {
        if (nightly && nightly.includes(item.entry)) {
            if (nightlyDone) return '';
            nightlyDone = true;
            const time = formatTimeRange(item.entry.startTime, item.entry.endTime);
            return `<div>Every night: ${time}${renderEventLink(item.entry)}</div>`;
        }
        const { fullText } = formatScheduleEntry(item.entry, { showEvery: false });
        const eventLink = renderEventLink(item.entry);
        return `<div>${fullText}${eventLink}${renderListedState(item)}</div>`;
    }).join('');
}

/**
 * The map card's "Tonight" line (#403, owner 2026-12-03): one line per show
 * that runs on the current date, earliest first. A venue with no show tonight,
 * or whose show is on a night off, gets nothing: no "Next" line and no
 * highlight, just its plain schedule. Finding what is on some other night is
 * what the map's date filter is for.
 * @param {Object} venue - Venue object (needs .schedule)
 * @param {Date} [currentDate] - The viewing day, as the map's Today filter reads it
 * @returns {string} HTML, or '' when nothing runs tonight
 */
export function renderTonightLine(venue, currentDate = startOfToday()) {
    const tonight = (venue?.schedule || [])
        .filter(entry => scheduleMatchesDate(entry, currentDate) && !getScheduleExclusion(entry, currentDate))
        .sort((x, y) => (x.startTime || '').localeCompare(y.startTime || ''));
    if (tonight.length === 0) return '';
    return tonight.map(entry => {
        const time = formatTimeRange(entry.startTime, entry.endTime);
        const name = entry.frequency === 'once' && entry.eventName ? `${escapeHtml(entry.eventName)}, ` : '';
        return `<div class="map-venue-card__tonight"><span class="map-venue-card__tonight-label">Tonight:</span> ${name}${time}</div>`;
    }).join('');
}

/**
 * The label a date-less view puts on a show with a known ending (#380 §5):
 * "Ending on Nov 11" (its final show, still ahead or tonight) or "Ended" (in
 * the listing window). Never "Closed": that word is for one-night closures,
 * and the venue may well still be open. A running show gets nothing.
 * @param {{ state: string, finalShow: string|null }} item - From listedEntries
 * @returns {string} HTML with a leading space, or ''
 */
export function renderListedState(item) {
    if (item?.state === 'ending') {
        return ` <span class="schedule-state schedule-state--ending">Ending on ${escapeHtml(formatDateMonthDay(item.finalShow))}</span>`;
    }
    if (item?.state === 'ended') {
        return ' <span class="schedule-state schedule-state--ended">Ended</span>';
    }
    return '';
}

/**
 * Render an active period notice with icon
 * @param {Object} activePeriod - Object with start and/or end date strings
 * @returns {string} HTML string or empty if no active period
 */
export function renderActivePeriod(activePeriod) {
    const text = formatActivePeriodText(activePeriod);
    if (!text) return '';

    return `<p class="venue-detail__active-period"><i class="fa-solid fa-calendar-check"></i> ${text}</p>`;
}

/**
 * Render an "Upcoming closures" line listing a venue's closures within the
 * next 30 days (`UPCOMING_CLOSURE_DAYS`, #380 §6; e.g. "Dec 25 (Christmas),
 * Dec 26 (Repairs)"). Shared by the detail view and the map's compact card.
 * Returns an empty string when there are none.
 * @param {Object} venue - Venue object (needs .schedule)
 * @returns {string} HTML string or empty
 */
export function renderUpcomingClosures(venue) {
    const upcoming = getUpcomingExclusions(venue);
    if (!upcoming.length) return '';

    const list = upcoming.map(ex => {
        const label = formatDateMonthDay(ex.date);
        return ex.reason ? `${escapeHtml(label)} (${escapeHtml(ex.reason)})` : escapeHtml(label);
    }).join(', ');

    return `<p class="venue-detail__upcoming-closures"><i class="fa-solid fa-ban"></i> Upcoming closures: ${list}</p>`;
}

/**
 * One host's details — name, affiliation, website, socials.
 * @param {Object} host
 * @param {Object} options
 * @param {string} [options.socialSize]
 * @param {string} [options.shows] - Which shows this host covers, when the
 *   venue has more than one host. Omitted for the single-host case.
 * @returns {string} HTML string
 */
function renderHostBlock(host, { socialSize = 'fa-lg', shows = '' } = {}) {
    const hostSocialsHtml = host.socials
        ? createSocialLinks(host.socials, { size: socialSize })
        : '';

    return `
        <div class="venue-detail__host">
            ${host.name ? `<p class="venue-detail__host-name">${escapeHtml(host.name)}</p>` : ''}
            ${host.affiliation ? `<p class="venue-detail__host-affiliation">${escapeHtml(host.affiliation)}</p>` : ''}
            ${shows ? `<p class="venue-detail__host-shows">${escapeHtml(shows)}</p>` : ''}
            ${host.website ? `
                <a href="${escapeHtml(sanitizeUrl(host.website) || '')}" target="_blank" rel="noopener noreferrer" class="venue-detail__host-website">
                    <i class="fa-solid fa-globe"></i> Website
                </a>
            ` : ''}
            ${hostSocialsHtml ? `
                <p class="venue-detail__socials-label">KJ Social Media</p>
                <div class="venue-detail__host-socials">${hostSocialsHtml}</div>
            ` : ''}
        </div>
    `;
}

/**
 * Render the "Presented By" section for venue details.
 *
 * Takes the venue, not a host. It used to take `venue.host`, which meant a venue
 * whose hosts all live on schedule entries got no section at all — The Highball
 * has no venue-level host and six one-time shows, each with its own host ref, so
 * all four detail surfaces showed nothing (#223). `getVenueHosts` already
 * enumerates both scopes and is what search and the KJ index use.
 *
 * Hosts are deduplicated by display identity rather than object identity:
 * hydrateVenues builds a fresh object per entry from the registry refs, so the
 * same KJ named on four separate entries would otherwise render four times.
 *
 * When more than one distinct host is present each block names the shows it
 * covers, so several hosts never read as one host for everything. A venue-level
 * host among per-show ones covers whatever the overrides do not — full-object
 * override semantics, per CLAUDE.md.
 *
 * @param {Object} venue - Full venue object
 * @param {Object} options - Options for social links
 * @returns {string} HTML string, empty when the venue has no host at all
 */
export function renderHostSection(venue, options = {}) {
    const entries = getVenueHosts(venue);
    if (entries.length === 0) return '';

    const { socialSize = 'fa-lg' } = options;

    const byIdentity = new Map();
    for (const { host, scope, scheduleEntry } of entries) {
        const key = JSON.stringify([host.name || '', host.affiliation || '', host.website || '']);
        if (!byIdentity.has(key)) byIdentity.set(key, { host, venueScoped: false, shows: [] });
        const record = byIdentity.get(key);
        if (scope === 'venue') record.venueScoped = true;
        else if (scheduleEntry) record.shows.push(scheduleEntryLabel(scheduleEntry, { short: true }));
    }

    const distinct = [...byIdentity.values()];
    const blocks = distinct.map(({ host, venueScoped, shows }) => {
        // A lone host needs no attribution — it hosts everything the venue runs.
        if (distinct.length === 1) return renderHostBlock(host, { socialSize });
        const label = venueScoped
            ? (shows.length ? `All other nights, plus ${shows.join(', ')}` : 'All other nights')
            : shows.join(', ');
        return renderHostBlock(host, { socialSize, shows: label });
    }).join('');

    return `
        <section class="venue-detail__section">
            <h3>Presented By</h3>
            ${blocks}
        </section>
    `;
}

/**
 * Abbreviate a full day name to 3 letters
 * @param {string} dayName - Full day name (e.g., "Wednesday")
 * @returns {string} 3-letter abbreviation (e.g., "Wed")
 */
function abbreviateDay(dayName) {
    return dayName.charAt(0).toUpperCase() + dayName.slice(1, 3).toLowerCase();
}

/**
 * Build the "Also ..." text for a venue's other schedule entries.
 * Every variant starts with "Also" so the more-nights indicator reads
 * uniformly under the time row.
 * @param {Object[]} otherEntries - Schedule entries other than the current card's match
 * @param {Object[]} allEntries - All schedule entries for the venue
 * @returns {string} Formatted text like "Also Tue, Wed", "Also every day", etc.
 */
function buildAlsoText(otherEntries, allEntries) {
    // All 7 weekdays, all "every" frequency -> the venue runs daily
    const everyEntries = allEntries.filter(e => e.frequency === 'every');
    const uniqueDays = new Set(everyEntries.map(e => e.day.toLowerCase()));
    if (everyEntries.length === allEntries.length && uniqueDays.size === 7) {
        return 'Also every day';
    }

    // Group entries by day name for same-day ordinal combining
    // e.g., "second Friday" + "fourth Friday" → "2nd & 4th Fri"
    const groups = [];
    const dayMap = new Map(); // day name → array of entries

    for (const entry of otherEntries) {
        if (entry.frequency === 'once') {
            // One-time events get their own entry: "Mar 15"
            const dateObj = new Date(entry.date + 'T12:00:00');
            groups.push({ sort: dateObj.getTime(), text: formatDateMonthDay(entry.date) });
        } else {
            const dayKey = entry.day.toLowerCase();
            if (!dayMap.has(dayKey)) {
                dayMap.set(dayKey, []);
            }
            dayMap.get(dayKey).push(entry);
        }
    }

    // Ordinal abbreviation map
    const ordinalAbbrev = {
        first: '1st', second: '2nd', third: '3rd',
        fourth: '4th', fifth: '5th', last: 'Last'
    };

    // Process day-grouped entries
    for (const [dayKey, entries] of dayMap) {
        const abbrevDay = abbreviateDay(entries[0].day);
        const dayIdx = WEEKDAYS.indexOf(dayKey);
        const sortKey = dayIdx >= 0 ? dayIdx : 7;

        // Check if all entries for this day are "every"
        const allEvery = entries.every(e => e.frequency === 'every');
        if (allEvery) {
            groups.push({ sort: sortKey, text: abbrevDay });
        } else {
            // Combine ordinals: "2nd & 4th Fri"
            const ordinals = entries.map(e => ordinalAbbrev[e.frequency] || e.frequency);
            groups.push({ sort: sortKey, text: `${ordinals.join(' & ')} ${abbrevDay}` });
        }
    }

    // Sort: weekday entries by day order, then once events by date
    groups.sort((a, b) => a.sort - b.sort);

    return `Also ${groups.map(g => g.text).join(', ')}`;
}

/**
 * Render schedule context for compact venue cards
 * Combines the frequency label (e.g., "Every Friday") and the "Also ..." indicator
 * into a single output for display after the time.
 * @param {Object} venue - Venue data object (needs schedule array)
 * @param {Object|null} schedule - The matched schedule entry for this card
 * @param {Date|null} [cardDate] - The card date: the night the card represents; if given, schedule entries on the same date are excluded from the "Also" list (avoids "Also May 30" on a card already on May 30)
 * @returns {{ frequencyLabel: string, moreCount: number, moreText: string }} Schedule context parts
 */
export function getScheduleContext(venue, schedule, cardDate = null) {
    // Build frequency label for non-once events
    let frequencyLabel = '';
    if (schedule && schedule.frequency !== 'once') {
        const formatted = formatScheduleEntry(schedule, { showEvery: true });
        frequencyLabel = `${formatted.frequencyPrefix}${formatted.day}`;
    }

    // "Other" entries: everything that isn't the matched one, and (if a date is
    // provided) isn't a different entry that also matches the same date.
    // The second clause prevents the "Also" list from listing today's other
    // events as if they were on another night.
    //
    // Past one-time events are dropped too: "Also May 30" reads as an invitation,
    // not a record, and there's no way to tell from the text that it's gone. Same
    // reasoning as the map card (#88). Recurring entries are never affected —
    // isPastOnceEvent() only ever returns true for `once`.
    //
    // Recurring entries are read as of the card's own date (ADR-016): a card
    // for a night after a show moved lists the new nights, and a card before it
    // does not mention a show that has not started.
    const live = activeEntries(venue.schedule, cardDate || startOfToday());
    const otherEntries = live.filter(s => {
        if (s === schedule) return false;
        if (cardDate && scheduleMatchesDate(s, cardDate)) return false;
        if (isPastOnceEvent(s)) return false;
        return true;
    });

    const moreCount = otherEntries.length;
    let moreText = '';
    if (moreCount > 0) {
        moreText = buildAlsoText(otherEntries, live);
    }

    return { frequencyLabel, moreCount, moreText };
}

/**
 * Render the full venue-detail sections (location, schedule, host, socials, contact)
 * shared by VenueModal, MapView's expanded card, and the A–Z full card.
 *
 * Emits ONE block: `.venue-detail__*`. It used to take a `classPrefix` and the
 * four callers passed four different ones, so the same markup came out under
 * four names and the stylesheet carried a hand-maintained 4x17 matrix to dress
 * them identically. It had already drifted — `.venue-card__phone` was emitted
 * and styled nowhere (#161).
 *
 * Callers put a surface modifier on their OWN wrapper and style the differences
 * through it:
 *
 *   (none)                    the modal — the reference treatment
 *   .venue-detail--compact    MapView's floating card: tighter, smaller type
 *   .venue-detail--inline     A–Z full card: sits inside a list item
 *
 * Their own wrappers, headers, titles and close buttons stay per-surface — those
 * genuinely differ (modal backdrop vs floating card) and are not
 * this function's markup.
 *
 * @param {Object} venue - Venue data object
 * @param {Object} [options]
 * @param {string} [options.hostSocialSize='fa-lg'] - Font Awesome size class for host socials ('' for compact)
 * @param {boolean} [options.actions=true] - Render the View Map / Directions / Share row
 * @returns {string} HTML string of <section> elements
 */
export function renderVenueDetailSections(venue, { hostSocialSize = 'fa-lg', actions = true } = {}) {
    const addressHtml = formatAddress(venue.address);
    const mapUrl = buildMapUrl(venue.address, venue.name);
    const directionsUrl = buildDirectionsUrl(venue.address, venue.name);
    const socialLinksHtml = createSocialLinks(venue.socials, { size: 'fa-lg' });

    // "Closed today" banner when a recurring show is excluded on the current date
    const todayExclusion = getVenueExclusionForDate(venue, new Date());
    const exclusionBanner = todayExclusion
        ? `<div class="venue-detail__exclusion-banner"><i class="fa-solid fa-ban"></i> Closed Today${todayExclusion.reason ? `: ${escapeHtml(todayExclusion.reason)}` : ''}</div>`
        : '';

    return `
        ${exclusionBanner}
        <section class="venue-detail__section">
            <h3><i class="fa-solid fa-location-dot"></i> Location</h3>
            <address class="venue-detail__address">${addressHtml}</address>
            ${actions ? `<div class="venue-detail__map-links">
                <a href="${mapUrl}" target="_blank" rel="noopener noreferrer" class="btn btn--secondary">
                    <i class="fa-solid fa-map"></i> View Map
                </a>
                <a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn--secondary">
                    <i class="fa-solid fa-diamond-turn-right"></i> Directions
                </a>
                <button class="btn btn--secondary venue-detail__share" type="button">
                    <i class="fa-solid fa-share-from-square"></i> Share
                </button>
            </div>` : ''}
        </section>

        <section class="venue-detail__section">
            <h3><i class="fa-regular fa-calendar"></i> Schedule</h3>
            ${renderScheduleTable(venue)}
            ${renderActivePeriod(venue.activePeriod)}
            ${renderUpcomingClosures(venue)}
        </section>

        ${renderHostSection(venue, { socialSize: hostSocialSize })}

        ${socialLinksHtml ? `
            <section class="venue-detail__section">
                <h3><i class="fa-solid fa-share-nodes"></i> Venue Social Media</h3>
                <div class="venue-detail__socials">${socialLinksHtml}</div>
            </section>
        ` : ''}

        ${venue.phone ? `
            <section class="venue-detail__section">
                <h3><i class="fa-solid fa-phone"></i> Contact</h3>
                <a href="tel:${escapeHtml(venue.phone)}" class="venue-detail__phone">${escapeHtml(venue.phone)}</a>
            </section>
        ` : ''}
    `;
}

/**
 * Render the schedule context HTML for compact venue cards.
 * Wraps getScheduleContext and returns the two HTML fragments the caller
 * needs to embed: an inline frequency badge (placed before the time in
 * the time row) and a separate more-nights block (placed below the time).
 *
 * Centralizes assembly + escaping so VenueCard doesn't duplicate the
 * markup or forget to escape user-provided data (day/event names).
 *
 * @param {Object} venue - Venue data (needs venue.schedule)
 * @param {Object|null} schedule - The matched schedule entry for this card
 * @returns {{ frequencyHtml: string, moreNightsHtml: string }}
 */
export function renderScheduleContext(venue, schedule, cardDate = null) {
    const { frequencyLabel, moreCount, moreText } = getScheduleContext(venue, schedule, cardDate);

    const frequencyHtml = frequencyLabel
        ? `<span class="venue-card__frequency">${escapeHtml(frequencyLabel)}</span> &middot; `
        : '';

    let moreNightsHtml = '';
    if (moreCount > 0) {
        moreNightsHtml = `<div class="venue-card__more-nights"><i class="fa-regular fa-calendar-days"></i> ${escapeHtml(moreText)}</div>`;
    }

    return { frequencyHtml, moreNightsHtml };
}

/**
 * Render a compact host display line (for venue cards)
 * Shows "Presented by [name]" format
 * @param {Object} host - Host object with name and/or affiliation
 * @returns {string} Formatted host display string or empty
 */
export function formatHostDisplay(host) {
    if (!host) return '';

    const { name, affiliation } = host;

    if (name && affiliation) {
        return `${name} (${affiliation})`;
    }

    return name || affiliation || '';
}
