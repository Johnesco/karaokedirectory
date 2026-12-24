/**
 * DayCard Component
 * Displays venues for a specific day in the weekly calendar view.
 *
 * Applies CSS state classes based on date and content:
 * - .day-card--today: Current day (purple border highlight)
 * - .day-card--past: Days before today (collapsed by default, click to expand)
 * - .day-card--empty: No venues match current filters/search (collapsed to header-only)
 *
 * Filtering:
 * - Respects showDedicated state for dedicated venue filter
 * - Respects searchQuery state for search filtering
 */

import { Component } from './Component.js';
import { renderVenueCard } from './VenueCard.js';
import { formatDateShort, isToday, isPastDay as isPast, getDayDisplayName, getDayName, getScheduleExclusion, isEndedOn, holidayOn } from '../utils/date.js';
import { getVenueEventsForDate } from '../services/venues.js';
import { renderDisclosureButton } from '../utils/disclosure.js';
import { getState } from '../core/state.js';
import { groupShows } from '../utils/sections.js';

export class DayCard extends Component {
    /**
     * @param {HTMLElement|string} container
     * @param {Object} props
     * @param {Date} props.date - The card date: the night this card represents
     * @param {Set<string>} [props.venueIds] - Render only these venue ids.
     *   Extended sections pass the deduplicated set they counted, so the card
     *   shows exactly what its header claims. Omit for the primary week, which
     *   shows everything (#206).
     */

    template() {
        const { date, venueIds = null } = this.props;
        const showDedicated = getState('showDedicated');
        const searchQuery = getState('searchQuery');
        // One entry per matching schedule entry, so a venue with two events
        // on the same day renders two cards (each with its own event title/time).
        //
        // The venueIds narrowing exists because this component used to be the
        // only thing deciding what a day contains. ExtendedSection computed a
        // deduplicated list, wrote its header and notice from it, then called
        // renderDayCard(date) — which re-derived the full list here and rendered
        // that instead, so header, notice and body all disagreed (#206).
        const allEvents = getVenueEventsForDate(date, { includeDedicated: showDedicated, searchQuery });
        const events = venueIds ? allEvents.filter(e => venueIds.has(e.venue.id)) : allEvents;
        // Footer count is unique venues that are actually open — exclude
        // venues whose only event today is suppressed by an exclusion, or
        // whose show reads "Ended" on this night (#373, #378).
        const openVenueIds = new Set(
            events
                .filter(e => !getScheduleExclusion(e.schedule, date))
                .filter(e => !isEndedOn(e.schedule, e.venue.schedule, date))
                .map(e => e.venue.id)
        );
        const uniqueVenueCount = openVenueIds.size;

        const dayName = getDayDisplayName(date);
        const dateStr = formatDateShort(date);
        const dayOfWeek = getDayName(date);
        const todayClass = isToday(date) ? 'day-card--today' : '';
        const pastClass = isPast(date) ? 'day-card--past' : '';
        const emptyClass = events.length === 0 ? 'day-card--empty' : '';

        // Past days collapse and expand on click. That interaction is spec'd
        // (§2) but was mouse-only: the header carried a delegated click and no
        // button, tabindex, role or aria-expanded (#167).
        //
        // The button does NOT wrap the header's content, though the ticket words
        // it that way — a <button> may only contain phrasing content, and this
        // header holds an <h2>. Instead it is a transparent overlay stretched
        // across the header (see .day-card__toggle in views.css): the whole
        // header stays clickable, the heading stays a heading, and keyboard and
        // screen-reader users get a real control with a real state.
        const isPastDay = isPast(date);
        const contentId = `day-content-${date.toISOString().slice(0, 10)}`;
        const toggle = isPastDay
            ? renderDisclosureButton({
                controls: contentId,
                expanded: false,
                // dateStr already leads with the weekday abbreviation, so
                // pairing it with dayName read "Sunday, Sun 8/2".
                label: `Show venues for ${dayName} ${dateStr.replace(/^\S+\s/, '')}`,
                className: 'day-card__toggle',
            })
            : '';

        // A major holiday (#491): shows are listed as on any other night, so say
        // that tonight they may not run as posted. Only on a card with shows.
        const holiday = holidayOn(date);
        const holidayNotice = holiday && events.length > 0
            ? `<p class="day-card__holiday" role="note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> <strong>${holiday}:</strong> hours and openings may not be as posted. Contact the venue before you go.</p>`
            : '';

        return `
            <article class="panel day-card day-card--${dayOfWeek} ${todayClass} ${pastClass} ${emptyClass}">
                <header class="panel__header panel__header--sticky day-card__header">
                    <h2 class="panel__title panel__title--display day-card__day">${dayName}</h2>
                    <span class="day-card__date">${dateStr}</span>
                    ${isToday(date) ? '<span class="day-card__today-badge">Today</span>' : ''}
                    <span class="day-card__expand-indicator" aria-hidden="true">
                        <i class="fa-solid fa-chevron-down"></i>
                    </span>
                    ${toggle}
                </header>

                <div class="panel__body day-card__content" id="${contentId}">
                    ${holidayNotice}
                    ${events.length > 0
                        ? this.renderEvents(events, date)
                        : '<p class="day-card__empty">No karaoke scheduled</p>'
                    }
                </div>

                ${events.length > 0 ? `
                    <footer class="day-card__footer">
                        <span class="day-card__count">${uniqueVenueCount} venue${uniqueVenueCount !== 1 ? 's' : ''}</span>
                    </footer>
                ` : ''}
            </article>
        `;
    }

    /**
     * A day's shows, grouped into sections (ADR-017, #324). Headed sections
     * (New, Featured, Verified) are boxed in their own colour so where one
     * ends is visible; specials and the remainder carry no heading and sit on
     * the card's own background. Empty sections are never rendered.
     */
    renderEvents(events, cardDate) {
        const groups = groupShows(events, { cardDate });
        return groups.map(({ key, label, events: shows }) => `
            <section class="day-card__section day-card__section--${key}${label ? ' day-card__section--boxed' : ''}"
                     data-section="${key}"${label ? ` aria-label="${label}"` : ''}>
                ${label ? `<h3 class="day-card__section-title">${label}</h3>` : ''}
                ${this.renderList(shows, cardDate)}
            </section>
        `).join('');
    }

    renderList(events, cardDate) {
        return `
            <ul class="day-card__venues">
                ${events.map(({ venue, schedule }) => `
                    <li class="day-card__venue-item">
                        ${renderVenueCard(venue, { mode: 'compact', date: cardDate, schedule, showSchedule: true })}
                    </li>
                `).join('')}
            </ul>
        `;
    }

}

/**
 * Render a day card without component instance
 * @param {Date} date - Date to render
 * @param {Set<string>} [venueIds] - Restrict to these venue ids (see the class
 *   doc). Omit to render every venue scheduled that day.
 * @returns {string} HTML string
 */
export function renderDayCard(date, venueIds = null) {
    const container = document.createElement('div');
    const card = new DayCard(container, { date, venueIds });
    return card.template();
}
