/**
 * VenueCard Component
 * Displays venue information in compact or full mode
 *
 * This class is never mounted. `renderVenueCard()` below constructs one purely
 * to call `template()` for its string, so `render()` and `afterRender()` never
 * run. It carried an `afterRender` binding clicks on `.venue-card__link` until
 * #117 — dead twice over, since the container it bound to was a detached div
 * and `attachVenueSelectionListener` already catches the same click bubbling
 * up to `.venue-card` (the link is a <button>, so nothing skips it).
 */

import { Component } from './Component.js';
import { escapeHtml } from '../utils/string.js';
import { formatTimeRange, getScheduleExclusion, isAnnouncedOn, hasEnded, isEndedOn } from '../utils/date.js';
import { buildMapUrl, formatAddress, sanitizeUrl } from '../utils/url.js';
import { isDebugMode, getDebugHtml } from '../utils/debug.js';
import { renderFreshness } from '../utils/freshness.js';
import { renderTags } from '../utils/tags.js';
import { formatHostDisplay, resolveHostFor, renderScheduleContext, renderVenueDetailSections } from '../utils/render.js';

export class VenueCard extends Component {
    /**
     * @param {HTMLElement|string} container
     * @param {Object} props
     * @param {Object} props.venue - Venue data
     * @param {string} [props.mode='compact'] - Display mode: 'compact' | 'full'
     * @param {Date} [props.date] - The card date: the night this card represents
     * @param {Object} [props.schedule] - Specific schedule entry to render (overrides date-based auto-pick)
     * @param {boolean} [props.showSchedule=true] - Show schedule info
     */
    init() {
        this.state = {
            expanded: false
        };
    }

    template() {
        const { venue, mode = 'compact', date, schedule, showSchedule = true } = this.props;

        if (mode === 'compact') {
            return this.compactTemplate(venue, date, showSchedule, schedule);
        }
        return this.fullTemplate(venue);
    }

    compactTemplate(venue, cardDate, showSchedule, schedule) {
        // `schedule` is required in compact mode: the caller already knows which
        // entry matched the date it is rendering, so it passes that entry.
        //
        // A getScheduleForDate() fallback used to sit here for callers that
        // omitted it. It matched on weekday alone with no frequency check — so
        // a "first Monday" show would have been picked for any Monday — and
        // then fell back to schedule[0], an unrelated entry with the wrong
        // time. Nothing ever reached it (getVenueEventsForDate always supplies
        // the matched entry), so it was a wrong-time bug one call site away
        // from activating rather than a live one. Deleted in #160.
        if (!schedule) {
            console.warn(`VenueCard: compact mode needs a schedule entry (venue: ${venue?.id})`);
        }

        const timeDisplay = schedule
            ? formatTimeRange(schedule.startTime, schedule.endTime)
            : '';

        // Detect special event
        const isSpecialEvent = schedule?.frequency === 'once';
        // Excluded: a recurring entry suppressed on this specific date (e.g. holiday, private event)
        const exclusion = (schedule && cardDate) ? getScheduleExclusion(schedule, cardDate) : null;
        // Announced: this is the night the latest evidence confirms (ADR-015,
        // #275) — `lastVerified` IS that night, so the marker is a date match.
        // A public marker, the one per-occurrence signal besides the star,
        // because "this one is confirmed for tonight" is exactly the news a
        // calendar is for. Data comes from the curator's poster flow.
        const announced = (schedule && cardDate) ? isAnnouncedOn(schedule, cardDate) : false;
        // No `venue-card--compact` modifier: the compact card IS the base
        // `.venue-card`, and the modifier carried no rules — it was emitted on
        // every card in the calendar and styled nothing (#166). `--full` is the
        // variant that genuinely differs.
        const classes = ['venue-card'];
        if (isSpecialEvent) classes.push('venue-card--special-event');
        if (exclusion) classes.push('venue-card--excluded');
        // Ended (#373, #378, #380): decided per card. A night after the show's
        // final show reads "Ended" (within the grace); its own nights do once
        // the final show has passed. One diagonal banner across the whole card,
        // so nobody mistakes it for a live show. Without a date, whether it has.
        const ended = !schedule ? false
            : cardDate ? isEndedOn(schedule, venue.schedule, cardDate)
            : hasEnded(schedule, venue.schedule);
        if (ended) classes.push('venue-card--ended');
        const cardClass = classes.join(' ');
        const eventName = isSpecialEvent ? (schedule.eventName || 'Special Event') : null;
        const exclusionBanner = exclusion
            ? `<div class="venue-card__exclusion-banner"><i class="fa-solid fa-ban"></i> Closed${exclusion.reason ? `: ${escapeHtml(exclusion.reason)}` : ' tonight'}</div>`
            : '';

        // Build tag list, injecting the tags derived from THIS show: the
        // 'special-event' tag for one-time events, then 'ticketed' when the
        // show needs a ticket (#390). Both are facts about the show, not the
        // venue, so neither is stored in venue.tags.
        const isTicketed = Boolean(schedule?.ticketed);
        const derivedTags = [
            ...(isSpecialEvent ? ['special-event'] : []),
            ...(isTicketed ? ['ticketed'] : []),
        ];
        const tags = derivedTags.length
            ? [...derivedTags, ...(venue.tags || [])]
            : venue.tags;
        // A ticketed show's event link is where the tickets are.
        const linkTitle = isTicketed ? 'Tickets' : 'Event page';
        const linkIcon = isTicketed ? 'fa-ticket' : 'fa-arrow-up-right-from-square';

        // Schedule context: frequency label + "+N more" indicator (HTML-ready).
        // Passes the card date so the "Also" list can exclude same-day entries
        // (avoids "Also May 30" appearing on a card already rendered for May 30).
        const { frequencyHtml, moreNightsHtml } = renderScheduleContext(venue, schedule, cardDate);

        // formatAddress escapes its own fields (#160) — do not wrap this in
        // escapeHtml, or the separators it emits get escaped too.
        const fullAddress = formatAddress(venue.address);
        const mapsUrl = buildMapUrl(venue.address, venue.name);

        // The host for THIS show, not the venue's default. The card already has
        // the matched entry — it uses it three lines up for the time and the
        // special-event badge — but read venue.host here, so a venue whose hosts
        // all live on schedule entries showed no host at all, and one with both a
        // venue host and an override would have shown the wrong one (#223).
        const hostDisplay = formatHostDisplay(resolveHostFor(venue, schedule));

        // Debug info for schedule matching
        const debugHtml = getDebugHtml(venue, cardDate, schedule);

        return `
            <div class="${cardClass}" data-venue-id="${escapeHtml(venue.id)}">
                ${ended ? '<div class="venue-card__ended-banner" role="note"><span>Ended</span></div>' : ''}
                ${exclusionBanner}
                ${debugHtml}
                <h3 class="venue-card__name">
                    <button class="venue-card__link" type="button">
                        ${escapeHtml(venue.name)}
                    </button>
                </h3>
                ${renderTags(tags, { dedicated: venue.dedicated })}
                ${eventName ? `<div class="venue-card__event-name"><i class="fa-solid fa-star"></i> ${schedule?.eventUrl ? `<a href="${escapeHtml(sanitizeUrl(schedule.eventUrl) || '')}" target="_blank" rel="noopener noreferrer" class="venue-card__event-link" title="${linkTitle}">${escapeHtml(eventName)} <i class="fa-solid ${linkIcon}"></i></a>` : escapeHtml(eventName)}</div>` : ''}
                ${announced ? '<div class="venue-card__announced" title="Confirmed for this night"><i class="fa-solid fa-bullhorn"></i> Announced</div>' : ''}
                ${showSchedule && timeDisplay ? `
                    <div class="venue-card__time">
                        <i class="fa-regular fa-clock"></i> ${frequencyHtml}${timeDisplay}
                        ${!eventName && schedule?.eventUrl ? `<a href="${escapeHtml(sanitizeUrl(schedule.eventUrl) || '')}" target="_blank" rel="noopener noreferrer" class="venue-card__event-link" title="${linkTitle}"><i class="fa-solid ${linkIcon}"></i></a>` : ''}
                    </div>
                ` : ''}
                ${showSchedule ? moreNightsHtml : ''}
                <div class="venue-card__location">
                    <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="venue-card__map-link">
                        <i class="fa-solid fa-location-dot"></i>
                        ${fullAddress}
                    </a>
                </div>
                ${hostDisplay ? `
                    <div class="venue-card__host-info">
                        Presented by ${escapeHtml(hostDisplay)}
                    </div>
                ` : ''}
                ${renderFreshness(schedule, { block: 'venue-card', tag: 'div' })}
            </div>
        `;
    }

    fullTemplate(venue) {
        // Inline-expanded card for the Alphabetical view. Delegates to the same
        // shared section renderer the modal and map detail use, so the A–Z card
        // shows the same facts (per-show hosts, exclusions, upcoming closures,
        // active period). `actions: false` drops the View Map / Directions / Share
        // button row to keep the long A–Z list light — full actions live in the
        // modal opened on click.
        // `.venue-card__header` survives here and only here: this is the one
        // template where it holds two children, so its flex row and gap are
        // real. The compact card put a single <h3> inside it, making the flex
        // container and its gap inert on all 239 calendar cards (#224).
        return `
            <div class="venue-card venue-card--full venue-detail venue-detail--inline" data-venue-id="${escapeHtml(venue.id)}">
                <div class="venue-card__header">
                    <h3 class="venue-card__name">
                        <button class="venue-card__link" type="button">
                            ${escapeHtml(venue.name)}
                        </button>
                    </h3>
                    ${renderTags(venue.tags, { dedicated: venue.dedicated })}
                </div>
                ${renderVenueDetailSections(venue, { actions: false })}
            </div>
        `;
    }

}

/**
 * Create a venue card without a component instance
 * Useful for rendering lists
 * @param {Object} venue - Venue data
 * @param {Object} options - Render options
 * @returns {string} HTML string
 */
export function renderVenueCard(venue, options = {}) {
    const { mode = 'compact', date = null, schedule = null, showSchedule = true } = options;

    // Create a temporary container and component
    const container = document.createElement('div');
    const card = new VenueCard(container, { venue, mode, date, schedule, showSchedule });
    return card.template();
}
