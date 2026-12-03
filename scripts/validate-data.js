#!/usr/bin/env node
/**
 * Validate js/data.json against schema/venue.schema.json (via Ajv) plus the
 * supplementary checks JSON Schema cannot express: cross-row constraints
 * (unique venue ids, tag-id and host-ref cross-reference) and data-quality
 * heuristics (minute-typo detection, noon end-time after evening start).
 *
 * Registry hygiene (unreferenced or same-named kjs/companies entries), stale
 * venues (active, but every event is in the past) and shows whose confirmed
 * night is 30 or more days past (#330), or is not a night the show runs at all
 * (ADR-015, #275), are reported as warnings — worth a look, but not a build
 * failure. So are the lifespan checks (ADR-016): a show that ended more than
 * 30 days ago, an exclusion outside its show's lifespan, a venue with nothing
 * running today, and two lives of one show that overlap.
 *
 * js/data.json stands in for a database until it converts to one. The schema
 * is its column types and this script is its constraints — where a table would
 * carry a CHECK or an exclusion constraint, the rule lives here.
 *
 * Exits non-zero on failure — suitable as a pre-commit / CI gate. Enforced
 * by .github/workflows/ci.yml.
 */

const fs = require('fs');
const path = require('path');
const Ajv = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

const ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(ROOT, 'schema', 'venue.schema.json');
// Defaults to the canonical data file; an explicit path lets the migration
// script validate a candidate file before it overwrites anything.
const DATA_PATH = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(ROOT, 'js', 'data.json');

console.log('Reading:', DATA_PATH);

const src = fs.readFileSync(DATA_PATH, 'utf-8');

let data;
try {
    data = JSON.parse(src);
} catch (e) {
    console.log('JSON PARSE ERROR:', e.message);
    const posMatch = e.message.match(/position (\d+)/);
    if (posMatch) {
        const pos = parseInt(posMatch[1], 10);
        const lines = src.substring(0, pos).split('\n');
        console.log('Approximate line in JSON:', lines.length);
        console.log('Context:', src.substring(pos - 30, pos + 30));
    }
    process.exit(1);
}
console.log('JSON is valid!\n');

// ---- Schema validation (Ajv) ----
const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf-8'));
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(schema);
const schemaOk = validate(data);

const issues = [];
const warnings = [];

function venueLabel(idx) {
    const v = data.listings[idx];
    return v?.name ? `${v.name} (${v.id || '?'})` : `index ${idx}`;
}

function fmtSchemaError(e) {
    const m = (e.instancePath || '').match(/^\/listings\/(\d+)(.*)$/);
    if (m) {
        const rest = m[2] || '';
        return `${venueLabel(+m[1])}${rest} — ${e.message}`;
    }
    return `${e.instancePath || '(root)'} — ${e.message}`;
}

if (!schemaOk) {
    for (const e of validate.errors) issues.push(fmtSchemaError(e));
}

// ---- Supplementary checks ----
const VALID_TAGS = Object.keys(data.tagDefinitions || {});
const KJS = data.kjs || {};
const COMPANIES = data.companies || {};
const CITIES = data.cities || {};

// City names, indexed for lookup. `address.city` stores the display name rather
// than the id, so the check is name-based; the id exists so a city can become a
// link target later (ADR-011) without another migration (#170).
const CITY_NAMES = new Map(
    Object.entries(CITIES).map(([id, c]) => [c.name, id])
);

// Registry ids actually pointed at by a host, so unused entries can be reported.
const referenced = { kjs: new Set(), companies: new Set(), cities: new Set() };

function fail(venue, msg) {
    issues.push(`${venue.name || 'index ?'} (${venue.id || '?'}): ${msg}`);
}

/**
 * Host ref cross-reference: kjId/companyId must resolve in the registries —
 * the same class of check as tag ids against tagDefinitions (ADR-007). Legacy
 * inline hosts carry neither id and are skipped.
 */
function checkHostRef(venue, host, where) {
    for (const [key, registry, label] of [
        ['kjId', KJS, 'kjs'],
        ['companyId', COMPANIES, 'companies'],
    ]) {
        const id = host?.[key];
        if (!id) continue;
        referenced[label].add(id);
        if (!(id in registry)) {
            fail(venue, `${where} ${key} "${id}" is not defined in ${label}`);
        }
    }
}

/**
 * A window that ends before it starts is empty — the thing it bounds would
 * never appear. JSON Schema cannot compare two fields, so the CHECK lives here.
 * Applies at both levels, venue and show (ADR-016). ISO dates sort as text.
 */
function checkPeriodOrder(venue, period, where) {
    if (period?.start && period?.end && period.start > period.end) {
        fail(venue, `${where} starts ${period.start}, after it ends ${period.end}`);
    }
}

// Generous box around the Austin metro. Every venue in the directory sits well
// inside it; the point is to catch a sign flip or a wrong-city geocode, not to
// police the edges of the service area.
const AUSTIN_BOX = { minLat: 29.0, maxLat: 31.5, minLng: -99.0, maxLng: -96.5 };

/**
 * Nearest candidate by edit distance, for the "did you mean" hint. Returns null
 * when nothing is close enough to be a plausible typo — suggesting a wildly
 * different value is worse than suggesting nothing.
 *
 * Shared by the tag and city checks (#170): both are closed vocabularies where a
 * wrong value is almost always one edit from a right one.
 */
function findClosest(input, candidates) {
    const lower = String(input).toLowerCase();
    let best = null;
    let bestDist = Infinity;
    for (const c of candidates) {
        const dist = levenshtein(lower, String(c).toLowerCase());
        if (dist < bestDist) {
            bestDist = dist;
            best = c;
        }
    }
    return bestDist <= Math.max(2, Math.ceil(lower.length / 3)) ? best : null;
}


function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            dp[i][j] = Math.min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)
            );
        }
    }
    return dp[m][n];
}

const idCounts = {};
for (const venue of data.listings) {
    if (venue.id) idCounts[venue.id] = (idCounts[venue.id] || 0) + 1;

    // Tag cross-reference: every tag id must exist in tagDefinitions.
    // The nearest-match hint is a real curator affordance — a mistyped tag is
    // almost always one edit away from a valid one.
    if (Array.isArray(venue.tags)) {
        for (const tag of venue.tags) {
            if (!VALID_TAGS.includes(tag)) {
                const suggestion = findClosest(tag, VALID_TAGS);
                fail(venue, `tag "${tag}" is not defined in tagDefinitions` +
                    (suggestion ? ` — did you mean "${suggestion}"?` : ''));
            }
        }
    }

    // City cross-reference: the third closed vocabulary, after tags and hosts.
    // Free text let "Hutto/Round Rock" and "Lake Travis" live alongside the real
    // city names for as long as the field existed (#170). Nearest-match hint for
    // the same reason as tags — a wrong city is usually one edit from a right one.
    const city = venue.address?.city;
    if (city) {
        if (CITY_NAMES.has(city)) {
            referenced.cities.add(CITY_NAMES.get(city));
        } else {
            const suggestion = findClosest(city, [...CITY_NAMES.keys()]);
            fail(venue, `city "${city}" is not in the cities registry` +
                (suggestion ? ` — did you mean "${suggestion}"?` : ''));
        }
    }

    // Coordinate sanity. The frame is fixed at Austin-metro, so anything well
    // outside it is a transposed sign or a bad geocode (see #127, where a venue
    // landed 200 miles west). A warning, not a failure — the box is generous
    // and a legitimate outlying venue should not break the build.
    if (venue.coordinates) {
        const { lat, lng } = venue.coordinates;
        if (typeof lat === 'number' && typeof lng === 'number') {
            if (lat < AUSTIN_BOX.minLat || lat > AUSTIN_BOX.maxLat) {
                warnings.push(`${venue.name} (${venue.id}): latitude ${lat} is outside the Austin-metro box`);
            }
            if (lng < AUSTIN_BOX.minLng || lng > AUSTIN_BOX.maxLng) {
                warnings.push(`${venue.name} (${venue.id}): longitude ${lng} is outside the Austin-metro box`);
            }
        }
    }

    // NOTE: audit-for-supabase.js also warned on socials URLs without an http
    // scheme. Not ported — schema/venue.schema.json types every URL field with
    // `format: "uri"`, so Ajv already rejects them as hard errors. Verified
    // against a planted `instagram.com/nope`. Re-adding it as a warning would
    // duplicate a stronger check with a weaker one.

    checkHostRef(venue, venue.host, 'host');
    checkPeriodOrder(venue, venue.activePeriod, 'activePeriod');

    if (Array.isArray(venue.schedule)) {
        venue.schedule.forEach((entry, i) => {
            const prefix = `schedule[${i}]`;
            checkHostRef(venue, entry.host, `${prefix}.host`);
            checkPeriodOrder(venue, entry.activePeriod, `${prefix}.activePeriod`);
            // A placement window has the same shape and the same CHECK (#322).
            checkPeriodOrder(venue, entry.featured, `${prefix}.featured`);

            // Minute-typo heuristic — start times should land on :00/:15/:30/:45.
            // Catches things like 17:03 that should have been 17:00.
            if (entry.startTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.startTime)) {
                const mins = entry.startTime.slice(3);
                if (!['00', '15', '30', '45'].includes(mins)) {
                    fail(venue, `${prefix} startTime "${entry.startTime}" has an unusual minute — typo? expected :00/:15/:30/:45`);
                }
            }

            // Karaoke "ending at noon" after an evening start is almost certainly
            // a typo for midnight or a PM hour (Maggie Mae's case from #41).
            if (entry.endTime === '12:00' && entry.startTime) {
                const startH = parseInt(entry.startTime.slice(0, 2), 10);
                if (startH >= 14) {
                    fail(venue, `${prefix} endTime "12:00" (noon) for a ${entry.startTime} start — likely typo`);
                }
            }
        });
    }
}

for (const [id, count] of Object.entries(idCounts)) {
    if (count > 1) issues.push(`Duplicate ID: ${id} (${count} times)`);
}

// ---- Committed data is refs-only (#124 Phase 5) ----
// The schema accepts BOTH host shapes on purpose: the inline form is the submit
// form's intake contract, carrying a KJ or company we don't have a registry
// entry for yet (ADR-007 amendment). That tolerance is for submissions, not for
// this file — js/data.json should be all refs, or identity goes back to being a
// string and `?kj=` goes back to substring matching.
//
// A hard failure, because there is no case where a committed inline host is
// right: the curator creates the registry entry as part of accepting the
// submission.
for (const venue of data.listings) {
    const check = (host, where) => {
        if (!host) return;
        if (host.kjId || host.companyId) return;
        const named = host.name || host.affiliation || '(unnamed)';
        fail(venue, `${where} is an inline host ("${named}") — js/data.json is ` +
            'refs-only. Add the KJ/company to the registry and reference it by id.');
    };
    check(venue.host, 'host');
    (venue.schedule || []).forEach((entry, i) => check(entry.host, `schedule[${i}].host`));
}

// ---- Registry hygiene (warnings — bad smells, not broken data) ----
// An unreferenced entry is dead weight; two entries with the same name are the
// duplication ADR-007 exists to remove, creeping back in.
for (const [label, registry] of [['kjs', KJS], ['companies', COMPANIES], ['cities', CITIES]]) {
    const namesSeen = new Map();

    for (const [id, entry] of Object.entries(registry)) {
        if (!referenced[label].has(id)) {
            const by = label === 'cities' ? 'a venue' : 'a host';
            warnings.push(`${label}["${id}"] (${entry.name}) is never referenced by ${by}`);
        }

        const key = (entry.name || '').trim().toLowerCase();
        if (!key) continue;
        if (!namesSeen.has(key)) namesSeen.set(key, []);
        namesSeen.get(key).push(id);
    }

    for (const [, ids] of namesSeen) {
        if (ids.length > 1) {
            warnings.push(`${label} entries share the name "${registry[ids[0]].name}": ${ids.join(', ')} — merge?`);
        }
    }
}

// ---- Stale venue check (#135) ----
// An active venue whose events are all in the past has nothing to advertise, but
// still renders a marker on the map and a card in the A-Z listing. Warned rather
// than failed: the fix needs real-world knowledge (did they stop hosting, or is
// our data just behind?), and only the curator can tell those apart.
const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

/** Local YYYY-MM-DD, to compare against the data's date strings as text. */
function isoOf(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const TODAY_ISO = isoOf(TODAY);

// For entryRunsOn (below). Declared up here because the ended-show check calls
// it (through lastNightRunIso) before the confirmed-dates section is reached.
const ENTRY_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];

// A show's lifespan (ADR-016). A mirror of `isActiveOn` in js/utils/date.js,
// for the same reason `entryRunsOn` below mirrors `scheduleMatchesDate`.
function inLifespan(thing, iso) {
    const p = thing?.activePeriod;
    if (!p) return true;
    return (!p.start || p.start <= iso) && (!p.end || iso <= p.end);
}
function hasEnded(entry, iso) {
    const end = entry?.activePeriod?.end;
    return Boolean(end) && end < iso;
}

for (const venue of data.listings) {
    if (venue.active === false) continue;
    const schedule = Array.isArray(venue.schedule) ? venue.schedule : [];

    // A recurring show that has ended is as spent as a past one-time event.
    const hasRecurring = schedule.some(e => e.frequency !== 'once' && !hasEnded(e, TODAY_ISO));
    const hasUpcoming = schedule.some(e => {
        if (e.frequency !== 'once' || !e.date) return false;
        return new Date(e.date + 'T00:00:00') >= TODAY;
    });
    if (hasRecurring || hasUpcoming) {
        // Something is coming, but is anything running now? Every surface with
        // no date of its own lists only shows running today (ADR-016), so a
        // venue whose shows all start later shows an empty schedule until then.
        // That is right between KJs; for a venue that has not opened yet, the
        // venue's own activePeriod keeps it hidden instead.
        const listedToday = schedule.some(e => inLifespan(e, TODAY_ISO));
        if (!listedToday && inLifespan(venue, TODAY_ISO)) {
            const first = schedule
                .map(e => e.activePeriod?.start)
                .filter(s => s && s > TODAY_ISO)
                .sort()[0];
            warnings.push(
                `${venue.name} (${venue.id}) has no show running today — the first starts ${first}, ` +
                'so its schedule lists nothing until then. If the venue itself opens that day, ' +
                'put the start on the venue\'s activePeriod instead'
            );
        }
        continue;
    }

    const lastDate = schedule.map(e => e.date).filter(Boolean).sort().pop();
    warnings.push(
        `${venue.name} (${venue.id}) is active but has no upcoming events` +
        (lastDate ? ` — most recent was ${lastDate}` : ' — no dated entries at all')
    );
}

// ---- Spent one-time events (#169) ----
// `once` does not mean "happens only once" — it means the date is not on a
// predictable cadence, so it has to be listed explicitly. A venue or KJ may
// legitimately carry many, and this check says nothing about how many there are.
//
// It reports individual rows whose date has passed: those can never match again
// and only pad the schedule table with history. Thirty days is the grace period
// — long enough not to nag about last weekend, short enough that a year-old row
// gets noticed.
//
// Warned, not failed: deleting rows is curation, and only the curator knows
// whether a past date is finished or about to be rescheduled (#135).
// Mirrors PRUNE_AFTER_DAYS in js/utils/date.js (this script is CommonJS and
// cannot import it); test/validate-data.test.mjs keeps the two equal.
const STALE_ONCE_DAYS = 30;
const staleCutoff = new Date(TODAY);
staleCutoff.setDate(staleCutoff.getDate() - STALE_ONCE_DAYS);

for (const venue of data.listings) {
    for (const entry of venue.schedule || []) {
        if (entry.frequency !== 'once' || !entry.date) continue;
        if (new Date(entry.date + 'T00:00:00') >= staleCutoff) continue;
        warnings.push(
            `${venue.name} (${venue.id}) has a spent one-time event on ${entry.date}` +
            (entry.eventName ? ` ("${entry.eventName}")` : '') +
            ` — more than ${STALE_ONCE_DAYS} days past and can never match again`
        );
    }
}

// ---- Ended shows (ADR-016, #380) ----
// The recurring twin of the check above, with the same 30-day grace, counted
// from the show's FINAL SHOW — the last night it ran before its `end` — not
// from the end itself (#380): `end` is "ended as of", any day, often the day
// the owner found out. A show past its final show by more than
// STALE_ONCE_DAYS can no longer match a date anyone is likely to look at. We keep no history of shows — git holds
// what was published — so it is due for removal: the curator's "To prune" tab
// lists it, and removes it when asked (never automatically). Warned, not
// failed, for the reason above, and because a date-driven failure would turn
// CI red on a day nothing changed.
//
// Exclusions outside a show's lifespan are reported here too: the show is not
// running that night, so the exclusion can never apply.
const staleCutoffIso = isoOf(staleCutoff);

// A record added after its own end (#322): the created date or the lifespan
// is wrong. A warning, because either could be the stale one.
function checkCreatedAfterEnd(thing, where) {
    const end = thing?.activePeriod?.end;
    if (thing?.created && end && thing.created > end) {
        warnings.push(`${where} was created ${thing.created}, after its activePeriod ends ${end} — one of them is wrong`);
    }
}

for (const venue of data.listings) {
    checkCreatedAfterEnd(venue, `${venue.name} (${venue.id})`);
    for (const entry of venue.schedule || []) {
        const label = `${entry.day || entry.date || '?'} ${entry.startTime || ''}`.trim();
        checkCreatedAfterEnd(entry, `${venue.name} (${venue.id}) ${label}`);
        // A show cannot have changed before it existed (#329). A Split's
        // `changed` equals the new entry's first night; a later correction moves
        // it forward. A warning: either date could be the wrong one.
        if (entry.changed && entry.activePeriod?.start && entry.changed < entry.activePeriod.start) {
            warnings.push(
                `${venue.name} (${venue.id}) ${label} changed ${entry.changed}, before its first night ` +
                `${entry.activePeriod.start} — a show cannot change before it starts`
            );
        }
        // A spent placement (#322, ADR-017): it no longer shows anywhere, so
        // it is clutter — the same shape as the ended-show warning below, but
        // with no grace period, since nothing reads a past placement.
        const featuredEnd = entry.featured?.end;
        if (featuredEnd && featuredEnd < TODAY_ISO) {
            warnings.push(`${venue.name} (${venue.id}) ${label} featured placement ended ${featuredEnd} — remove it`);
        }
        const end = entry.activePeriod?.end;
        const finalIso = end ? lastNightRunIso(entry) : null;
        if (finalIso && finalIso < staleCutoffIso) {
            warnings.push(
                `${venue.name} (${venue.id}) ${label} ended as of ${end}` +
                (finalIso !== end ? ` (final show ${finalIso})` : '') +
                `, more than ${STALE_ONCE_DAYS} days after its final show — ` +
                'remove it (ADR-016: no history is kept; git has what was published)'
            );
        }
        for (const ex of entry.exclusions || []) {
            if (ex?.date && !inLifespan(entry, ex.date)) {
                warnings.push(
                    `${venue.name} (${venue.id}) ${label} excludes ${ex.date}, which is outside the show's ` +
                    'activePeriod — it can never apply'
                );
            }
        }
    }
}

// ---- Overlapping lives of one show (ADR-016) ----
// The exclusion constraint a table would carry. Two recurring entries at one
// venue with the same frequency and day are two lives of the same slot, and
// they must not both be alive on the same night: the likely cause is a change
// that opened the new entry without ending the old one, which renders both.
// Start time is left out of the key on purpose, so a change of time is caught
// too. No venue in the data runs two shows on one day pattern; if one ever
// does, this is the warning that says so.
{
    const OPEN_START = '0000-01-01';
    const OPEN_END = '9999-12-31';
    const overlaps = (a, b) =>
        (a?.start || OPEN_START) <= (b?.end || OPEN_END) &&
        (b?.start || OPEN_START) <= (a?.end || OPEN_END);

    for (const venue of data.listings) {
        const recurring = (venue.schedule || [])
            .map((entry, i) => ({ entry, i }))
            .filter(({ entry }) => entry.frequency !== 'once');
        for (let a = 0; a < recurring.length; a += 1) {
            for (let b = a + 1; b < recurring.length; b += 1) {
                const x = recurring[a].entry;
                const y = recurring[b].entry;
                if (x.frequency !== y.frequency || x.day !== y.day) continue;
                if (!overlaps(x.activePeriod, y.activePeriod)) continue;
                warnings.push(
                    `${venue.name} (${venue.id}) schedule[${recurring[a].i}] and schedule[${recurring[b].i}] ` +
                    `are both ${x.frequency} ${x.day} and alive on the same nights — ` +
                    'end the old one the day before the new one starts'
                );
            }
        }
    }
}

// Does a schedule entry run on a given date? A deliberate mirror of
// `scheduleMatchesDate` in js/utils/date.js — the calendar's own matcher —
// because this script is CommonJS and that module is ESM, and the scripts
// layer already mirrors app logic rather than importing it (see the escapeHtml
// and resolveHostFor mirrors in build-pages.js). The rules it copies (weekday,
// ordinal-of-month, "last", exclusions) have not changed in the project's
// history; test/date.test.mjs pins the real one against the same cases.
// The last night a recurring show ran on or before its `end` (#380): a mirror
// of pruneDueFrom in js/utils/date.js — its cadence, inside its lifespan,
// skipping nights off; the end itself when no night falls in the year before.
function lastNightRunIso(entry) {
    const end = entry?.activePeriod?.end;
    if (!end) return null;
    const d = new Date(end + 'T00:00:00');
    for (let i = 0; i <= 366; i += 1) {
        const iso = isoOf(d);
        if (entryRunsOn(entry, d, iso)) return iso;
        d.setDate(d.getDate() - 1);
    }
    return end;
}

function entryRunsOn(entry, date, iso) {
    if (!inLifespan(entry, iso)) return false;   // ADR-016, as scheduleMatchesDate
    if (entry.exclusions?.some(ex => ex?.date === iso)) return false;
    if (entry.frequency === 'once') return entry.date === iso;
    if (!entry.day || ENTRY_WEEKDAYS[date.getDay()] !== entry.day) return false;
    if (entry.frequency === 'every') return true;
    if (entry.frequency === 'last') {
        const nextWeek = new Date(date);
        nextWeek.setDate(nextWeek.getDate() + 7);
        return nextWeek.getMonth() !== date.getMonth();
    }
    return ORDINALS.indexOf(entry.frequency) === Math.ceil(date.getDate() / 7) - 1;
}

// ---- Confirmed show dates (ADR-015, #275) ----
// `lastVerified` is the SHOW date the latest evidence confirms — a night this
// show runs — not the day the evidence was seen. That makes two things
// checkable that were not before:
//
//   - A date the entry does not actually match can never render the Announced
//     marker, so the confirmation is invisible. Warned, because the date is
//     still a true record of what was confirmed; only the display is lost.
//   - A FUTURE date is now normal, not a typo: a flier for Oct 1 confirms
//     Oct 1. Only an absurd one fails, which keeps the fat-finger guard
//     (typing 2126 for 2026) without rejecting ordinary lookahead.
//
// 30 days or more — the one verification clock (#330), the day a show leaves
// the site's Verified section — is still a warning
// rather than a failure: only the curator can re-confirm a show, and a stale
// date is still a true statement about the last night anyone confirmed.
// Entries WITHOUT the field are not reported: it is opt-in and never
// backfilled, so on day one that would be 142 warnings saying nothing.
// Coverage is printed in the Data Quality block instead.
// Mirrors VERIFIED_WINDOW_DAYS in js/utils/date.js — this script is CommonJS and
// cannot import it. test/validate-data.test.mjs fails if the two ever differ.
const STALE_VERIFIED_DAYS = 30;
const FUTURE_VERIFIED_LIMIT_DAYS = 366;
const verifiedCutoff = new Date(TODAY);
verifiedCutoff.setDate(verifiedCutoff.getDate() - STALE_VERIFIED_DAYS);
const futureLimit = new Date(TODAY);
futureLimit.setDate(futureLimit.getDate() + FUTURE_VERIFIED_LIMIT_DAYS);

let verifiedEntries = 0;
let totalEntries = 0;
for (const venue of data.listings) {
    for (const entry of venue.schedule || []) {
        totalEntries += 1;
        if (!entry.lastVerified) continue;
        verifiedEntries += 1;

        const label = `${entry.day || entry.date || '?'} ${entry.startTime || ''}`.trim();
        const verified = new Date(entry.lastVerified + 'T00:00:00');
        if (Number.isNaN(verified.getTime())) continue;   // malformed: the schema already reported it

        if (verified > futureLimit) {
            fail(venue, `${label} has lastVerified ${entry.lastVerified}, more than ${FUTURE_VERIFIED_LIMIT_DAYS} days away — that is a typo, not lookahead`);
            continue;
        }

        // Does the show actually run that night? `scheduleMatchesDate` is the
        // same function the calendar uses, so this asks exactly the question
        // the marker will ask at render time.
        if (!entryRunsOn(entry, verified, entry.lastVerified)) {
            warnings.push(
                `${venue.name} (${venue.id}) ${label} is confirmed for ${entry.lastVerified},` +
                ' which is not a night this show runs — the Announced marker will never render'
            );
            continue;
        }

        if (verified >= TODAY) continue;                  // an upcoming night cannot be stale
        if (entry.frequency === 'once') continue;         // a spent one-time event is not re-confirmable
        if (hasEnded(entry, TODAY_ISO)) continue;         // nor is a show that has ended (ADR-016)
        if (verified > verifiedCutoff) continue;          // inside the window: fewer than 30 days
        warnings.push(
            `${venue.name} (${venue.id}) ${label} was last confirmed for ${entry.lastVerified}` +
            ` — ${STALE_VERIFIED_DAYS} or more days ago, so it is no longer in the site's Verified section`
        );
    }
}

// ---- Derived tags stored on the venue ----
//
// `dedicated` and `special-event` are DERIVED at render time — the first from
// the `dedicated` flag, the second from a schedule entry being `frequency:
// "once"`. Storing either in `tags` is redundant, and it used to render the
// badge twice (#208). renderTags now deduplicates, so this is a tidiness
// warning rather than a correctness one.
//
// Warned, not failed: whether "hosts one-time events" belongs on the venue as
// well as the event is an editorial call, and js/data.json is curator-owned.
const DERIVED_TAGS = {
    'special-event': 'derived from a schedule entry with frequency "once"',
    dedicated: 'derived from the venue\'s `dedicated` flag',
};

for (const venue of data.listings) {
    for (const tag of venue.tags || []) {
        if (!DERIVED_TAGS[tag]) continue;
        if (tag === 'dedicated' && !venue.dedicated) continue;   // stored but not derived: not a duplicate
        warnings.push(
            `${venue.name} (${venue.id}) stores the derived tag "${tag}" — ${DERIVED_TAGS[tag]}, ` +
            `so the venue does not need to list it`
        );
    }
}

// ---- Presentation fields in tagDefinitions (ADR-014, #238) ----
// Tag colours are authored in css/components.css. The schema still accepts
// color/textColor so a not-yet-migrated curator master cannot hard-fail CI,
// but anything carrying them is a master that needs re-syncing: the fields do
// nothing, and their presence means the master predates the migration.
for (const [tid, def] of Object.entries(data.tagDefinitions || {})) {
    const stale = ['color', 'textColor'].filter(k => k in (def || {}));
    if (stale.length) {
        warnings.push(
            `tagDefinitions["${tid}"] still carries ${stale.join(' + ')} — ignored since ` +
            `ADR-014 (colours live in css/components.css); strip it from the curator master`
        );
    }
}

// ---- Zip/coordinate cluster check (#241) ----
//
// A venue's zip is validated for shape only, and the Austin-metro box above is
// far too coarse to catch a zip that is wrong by one suburb: a curator export
// once moved a Pflugerville venue to an Austin zip 14.7 km away and every gate
// stayed green. Conversely a bad geocode can drop a pin 26 km from the address
// it claims (oak-hill-social, geocoded to the east half of US-290).
//
// The check: flag a venue whose coordinates sit far from the centroid of the
// OTHER venues sharing its zip. Zip -> city consistency was considered and
// rejected — real ZIPs straddle municipalities, and two already do here
// legitimately (78641 Leander/Cedar Park, 78734 Lakeway/Austin).
//
// Threshold 12 km, tuned against the data rather than guessed: the genuine
// errors measured 14.7 km and 26 km, while the widest legitimate spreads are
// 8.2 km (78665, Round Rock) and 10.4 km (78641, suburban ZIPs are large).
// A warning, not a failure, same stance as the Austin-box check.
//
// Coverage is partial by construction — a zip with a single venue has no
// cluster to check against — so the count is printed rather than implied.
{
    const CLUSTER_KM = 12;
    const kmBetween = (a, b) => {
        const dLat = (a.lat - b.lat) * 111;
        const dLng = (a.lng - b.lng) * 96; // ~km per degree longitude at 30°N
        return Math.hypot(dLat, dLng);
    };
    const byZip = new Map();
    for (const v of data.listings) {
        const zip = v.address?.zip;
        if (!zip || typeof v.coordinates?.lat !== 'number' || typeof v.coordinates?.lng !== 'number') continue;
        if (!byZip.has(zip)) byZip.set(zip, []);
        byZip.get(zip).push(v);
    }
    let checkable = 0;
    for (const [zip, vs] of byZip) {
        if (vs.length < 2) continue;
        checkable += vs.length;
        for (const v of vs) {
            const others = vs.filter(o => o !== v);
            const centroid = {
                lat: others.reduce((s, o) => s + o.coordinates.lat, 0) / others.length,
                lng: others.reduce((s, o) => s + o.coordinates.lng, 0) / others.length,
            };
            const km = kmBetween(v.coordinates, centroid);
            if (km > CLUSTER_KM) {
                warnings.push(
                    `${v.name} (${v.id}): coordinates sit ${km.toFixed(1)} km from the ` +
                    `${others.length} other venue(s) in zip ${zip} — wrong zip or bad geocode?`
                );
            }
        }
    }
    zipClusterCoverage = { checkable, total: data.listings.filter(v => v.coordinates).length };
}

// ---- Output ----
console.log('=== Summary ===');
console.log('Total venues:', data.listings.length);
const withCoords = data.listings.filter(v => v.coordinates?.lat && v.coordinates?.lng).length;
console.log('With coordinates:', withCoords);

const kjCount = Object.keys(KJS).length;
const companyCount = Object.keys(COMPANIES).length;
if (kjCount || companyCount) {
    console.log('Registered KJs:', kjCount);
    console.log('Registered companies:', companyCount);
}

if (issues.length > 0) {
    console.log(`\n=== ${issues.length} Issue(s) Found ===`);
    issues.forEach(issue => console.log('- ' + issue));
} else {
    console.log('\nNo issues found!');
}

if (warnings.length > 0) {
    console.log(`\n=== ${warnings.length} Warning(s) — not fatal ===`);
    warnings.forEach(warning => console.log('- ' + warning));
}

console.log('\n=== Data Quality (informational) ===');
if (zipClusterCoverage) {
    console.log(`Zip cluster check: ${zipClusterCoverage.checkable} of ${zipClusterCoverage.total} geocoded venues share a zip with another venue and were checked; the rest have no cluster to compare against`);
}

const names = data.listings.map(v => v.name);
const dupeNames = names.filter((n, i) => names.indexOf(n) !== i);
if (dupeNames.length > 0) {
    console.log('Duplicate venue names:', [...new Set(dupeNames)].join(', '));
} else {
    console.log('No duplicate venue names');
}

const cities = [...new Set(data.listings.map(v => v.address?.city))].sort();
console.log('Cities covered:', cities.length);

const verifiedPct = totalEntries ? Math.round((verifiedEntries / totalEntries) * 100) : 0;
console.log(`Verified schedule entries: ${verifiedEntries} of ${totalEntries} (${verifiedPct}%)`);

const lats = data.listings.map(v => v.coordinates?.lat).filter(Boolean);
const lngs = data.listings.map(v => v.coordinates?.lng).filter(Boolean);
if (lats.length > 0) {
    console.log('Lat range:', Math.min(...lats).toFixed(3), 'to', Math.max(...lats).toFixed(3));
    console.log('Lng range:', Math.min(...lngs).toFixed(3), 'to', Math.max(...lngs).toFixed(3));
}

if (issues.length > 0) {
    console.log('\nValidation FAILED. Fix the issues above.');
    process.exit(1);
}
