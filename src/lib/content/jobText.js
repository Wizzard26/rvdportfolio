// Stellentext einlesen (Grundlage fürs Anschreiben). On-demand, ein Abruf pro
// Klick, nie im Hintergrund. Quellen nach Verlässlichkeit:
//   1. Bundesagentur-Anzeige → offizielle Detail-API (Referenznummer aus der URL).
//   2. Stelle auf der Firmen-Website oder im Bewerbermanagement der Firma
//      (Personio, Recruitee, …) → Seite abrufen, bevorzugt die strukturierte
//      JobPosting-Beschreibung (JSON-LD), sonst den Hauptinhalt als Text.
//   3. Jobportale (Stepstone, Indeed, LinkedIn, XING, …) werden NIE abgerufen
//      (HARD RULE: kein Portal-Scraping) → der Text wird von Hand eingefügt.
// Fremde Domains, die weder zur Firma noch zu einem bekannten Bewerbermanagement
// gehören, werden ebenfalls nicht abgerufen. Ergebnis ist immer reiner Text.

import { fetchJobDetail, refnrFromUrl } from './radarBundesagentur';
import { fetchPage, normalizeUrl } from './radarFingerprint';
import { decodeEntities, htmlToText, tidyMarkdown } from './htmlText';

const MAX_TEXT = 15000;
const MIN_TEXT = 400; // weniger ist fast immer Navigation/Cookie-Banner (Stelle per JS geladen)

// Jobportale/Aggregatoren: nie automatisch abrufen.
const PORTALS = [
    'stepstone.', 'indeed.', 'linkedin.com', 'xing.com', 'monster.', 'glassdoor.', 'kununu.com',
    'jobware.de', 'stellenanzeigen.de', 'meinestadt.de', 'jobs.de', 'get-in-it.de', 'gulp.de',
    'freelancermap.', 'heise.de', 'jobvector.de', 'absolventa.de', 'karriere.at', 'yourfirm.de',
    'stellenwerk.de', 'talent.com', 'jooble.', 'kimeta.de', 'joblift.', 'careerjet.', 'experteer.',
    'hokify.', 'jobtensor.', 'jobanzeiger.de', 'ingenieur.de', 't3n.de', 'instaffo.', 'malt.',
    'twago.', 'upwork.com', 'freelance.de', 'projektwerk.', 'stellenmarkt.', 'google.com',
];

// Bewerbermanagement-Systeme: hosten die Karriereseite der Firma selbst.
const ATS = [
    'personio.de', 'personio.com', 'recruitee.com', 'greenhouse.io', 'lever.co', 'softgarden.io',
    'softgarden.de', 'workable.com', 'smartrecruiters.com', 'join.com', 'bamboohr.com', 'teamtailor.com',
    'rexx-systems.com', 'dvinci-hr.com', 'd-vinci.de', 'onlyfy.jobs', 'prescreen.io', 'concludis.de',
    'umantis.com', 'myworkdayjobs.com', 'ashbyhq.com', 'breezy.hr', 'heyrecruit.de', 'kenjo.io',
    'factorialhr.com', 'connectoor.de', 'jobbase.io', 'talention.de', 'jobs.b-ite.com', 'mysoftgarden.de',
];

const hostMatches = (host, d) => host === d || host.endsWith(`.${d}`);

function domainOf(raw) {
    return normalizeUrl(raw)?.domain || '';
}

// Darf diese URL abgerufen werden? → { kind: 'ba'|'fetch'|'portal'|'fremd', host, refnr }
export function classifyJobUrl(url, companyDomains = []) {
    const n = normalizeUrl(url);
    if (!n) return { kind: 'ungueltig', host: '' };
    const host = n.domain;
    if (hostMatches(host, 'arbeitsagentur.de')) {
        const refnr = refnrFromUrl(n.url);
        return refnr ? { kind: 'ba', host, refnr } : { kind: 'portal', host };
    }
    const isPortal = PORTALS.some((p) => (p.endsWith('.')
        ? host.startsWith(p) || host.includes(`.${p}`) // „indeed." = indeed.de, de.indeed.com …
        : hostMatches(host, p)));
    if (isPortal) return { kind: 'portal', host };
    const own = companyDomains.map(domainOf).filter(Boolean);
    if (own.some((d) => hostMatches(host, d)) || ATS.some((d) => hostMatches(host, d))) return { kind: 'fetch', host };
    return { kind: 'fremd', host };
}

// Alle JobPosting-Objekte aus den JSON-LD-Blöcken einer Seite.
function jsonLdJobPostings(html) {
    const out = [];
    const walk = (node, depth) => {
        if (!node || depth > 6) return;
        if (Array.isArray(node)) { node.forEach((x) => walk(x, depth + 1)); return; }
        if (typeof node !== 'object') return;
        const types = [].concat(node['@type'] || []).map((t) => String(t).toLowerCase());
        if (types.includes('jobposting')) out.push(node);
        if (node['@graph']) walk(node['@graph'], depth + 1);
    };
    for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
        const raw = m[1].trim();
        if (!raw) continue;
        try { walk(JSON.parse(raw), 0); } catch { /* defektes JSON überspringen */ }
    }
    return out;
}

const norm = (t) => (t || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9äöüß]+/g, ' ').trim();

function pickPosting(postings, { url, title }) {
    const withText = postings.filter((p) => String(p.description || '').trim());
    if (withText.length <= 1) return withText[0] || null;
    const path = (u) => { try { return new URL(u).pathname.replace(/\/+$/, ''); } catch { return ''; } };
    const byUrl = withText.find((p) => p.url && path(String(p.url)) === path(url));
    if (byUrl) return byUrl;
    const t = norm(title);
    if (t) {
        const byTitle = withText.find((p) => { const o = norm(p.title); return o && (o === t || o.includes(t) || t.includes(o)); });
        if (byTitle) return byTitle;
    }
    return null;
}

function postingMeta(p) {
    const s = (v) => (v == null ? '' : String(v)).trim();
    let location = '';
    for (const l of [].concat(p.jobLocation || [])) {
        const a = (l && l.address) || {};
        location = typeof a === 'string' ? a : [s(a.postalCode), s(a.addressLocality)].filter(Boolean).join(' ');
        if (location) break;
    }
    let salary = '';
    const bs = p.baseSalary;
    if (bs && typeof bs === 'object') {
        const v = bs.value || {};
        const amount = typeof v === 'object' ? [s(v.minValue), s(v.maxValue)].filter(Boolean).join('–') || s(v.value) : s(v);
        if (amount) salary = [amount, s(bs.currency), s(v.unitText || bs.unitText)].filter(Boolean).join(' ');
    }
    return {
        title: decodeEntities(s(p.title)),
        company: decodeEntities(s(p.hiringOrganization && (p.hiringOrganization.name || p.hiringOrganization))),
        datePosted: s(p.datePosted).slice(0, 10),
        validThrough: s(p.validThrough).slice(0, 10),
        employmentType: [].concat(p.employmentType || []).map(s).join(', '),
        location,
        salary,
    };
}

// Hauptinhalt einer normalen HTML-Seite: Navigation/Kopf/Fuß/Formulare raus,
// bevorzugt <main> bzw. das größte <article>.
function mainContentText(html) {
    let body = html.replace(/<head\b[\s\S]*?<\/head>/i, ' ');
    body = body.replace(/<(nav|header|footer|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    const main = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
    const articles = [...body.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map((m) => m[1]);
    const biggestArticle = articles.sort((a, b) => b.length - a.length)[0];
    const pick = [main, biggestArticle].map((x) => (x ? htmlToText(x, { max: MAX_TEXT }) : '')).find((t) => t.length >= MIN_TEXT);
    return pick || htmlToText(body, { max: MAX_TEXT });
}

/**
 * Stellentext zu einer URL holen.
 * @param {{ url: string, companyDomains?: string[], title?: string }} opts
 * @returns Erfolg: { ok, text, source: 'ba'|'jsonld'|'html', url, meta, hint }
 *          Fehler: { ok:false, reason: 'ungueltig'|'portal'|'fremd'|'offline'|'abruf'|'kein-text', error, url }
 */
export async function fetchJobText({ url, companyDomains = [], title = '' }) {
    const c = classifyJobUrl(url, companyDomains);
    const target = normalizeUrl(url)?.url || url;

    if (c.kind === 'ungueltig') return { ok: false, reason: 'ungueltig', error: 'Keine gültige URL.', url };
    if (c.kind === 'portal') {
        return { ok: false, reason: 'portal', url: target,
            error: `${c.host} ist ein Jobportal und wird nicht automatisch abgerufen. Bitte die Anzeige öffnen und den Text unten einfügen.` };
    }
    if (c.kind === 'fremd') {
        return { ok: false, reason: 'fremd', url: target,
            error: `${c.host} gehört nicht erkennbar zur Firma (Website-Feld) und ist kein bekanntes Bewerbermanagement-System. Website der Firma eintragen oder den Text unten einfügen.` };
    }

    if (c.kind === 'ba') {
        const d = await fetchJobDetail(c.refnr);
        if (!d.ok && /\b404\b/.test(d.error || '')) {
            return { ok: false, reason: 'offline', error: 'Die Anzeige ist bei der Bundesagentur nicht mehr online (404). Falls du den Text noch hast, unten einfügen.', url: target };
        }
        if (!d.ok) return { ok: false, reason: 'abruf', error: `Bundesagentur: ${d.error}`, url: target };
        if (!d.beschreibung) return { ok: false, reason: 'kein-text', error: 'Bundesagentur liefert keine Beschreibung (Anzeige evtl. nur extern verlinkt).', url: target };
        return {
            ok: true, source: 'ba', url: target, text: tidyMarkdown(d.beschreibung).slice(0, MAX_TEXT),
            meta: { title: d.titel, company: d.arbeitgeber, salary: d.verguetung },
            hint: d.partner && !/arbeitsagentur/i.test(d.partner) ? `Eingestellt über: ${d.partner}` : '',
        };
    }

    const page = await fetchPage(target);
    if (!page.ok && (page.status === 404 || page.status === 410)) {
        return { ok: false, reason: 'offline', error: `Die Anzeige ist nicht mehr erreichbar (${page.status}). Falls du den Text noch hast, unten einfügen.`, url: target };
    }
    if (!page.ok) return { ok: false, reason: 'abruf', error: page.error, url: target };

    const posting = pickPosting(jsonLdJobPostings(page.html), { url: target, title });
    if (posting) {
        const text = htmlToText(decodeEntities(String(posting.description)), { max: MAX_TEXT });
        if (text.length >= 150) return { ok: true, source: 'jsonld', url: target, text, meta: postingMeta(posting), hint: '' };
    }

    const text = mainContentText(page.html);
    if (text.length < MIN_TEXT) {
        return { ok: false, reason: 'kein-text', url: target,
            error: 'Kaum Text auf der Seite gefunden — die Stelle wird vermutlich per JavaScript nachgeladen. Bitte den Text unten einfügen.' };
    }
    return {
        ok: true, source: 'html', url: target, text, meta: {},
        hint: 'Aus dem Seiteninhalt herausgelöst — bitte auf Navigations- oder Cookie-Reste prüfen und kürzen.',
    };
}
