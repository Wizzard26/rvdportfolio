// Weitere Stellenquellen fürs Radar (Testphase): offizielle APIs von Aggregatoren,
// die Stellen aus Karriereseiten/Bewerbermanagement-Systemen bündeln. Kein Scraping.
// Nur serverseitig nutzen — Schlüssel stehen in der Umgebung.
//
//  - jobs-database.de  (JOBSDB_API_KEY, Free: 10.000 Jobs/Woche; Links unverändert lassen)
//  - Nomado24          (ohne Schlüssel, Remote/Hybrid; Quellenangabe mit Link Pflicht)
//  - TheirStack        (THEIRSTACK_API_KEY, Free: 350 Credits/Monat, 1 Credit je Stelle)
//
// Jede Quelle liefert einheitliche Datensätze:
// { source, id, title, company, companyDomain, url, city, region, country, remote,
//   salary, postedAt, ats, description, origin }

const TIMEOUT_MS = 20000;

// „Nur Entwickler-Stellen“: Titel-Muster (TheirStack filtert serverseitig → spart Credits,
// die übrigen Quellen werden nachträglich gefiltert).
const DEV_TITLE_WORDS = ['Entwickler', 'Developer', 'Engineer', 'Programmierer', 'Softwareentwickler', 'Webentwickler', 'Architect'];
const DEV_TITLE_RE = /entwickler|developer|engineer|programmier|architekt|architect|devops|full.?stack|backend|frontend/i;
const NON_DEV_RE = /\b(sales|vertrieb|customer success|marketing|recruit|account manager)\b/i;
export const isDevTitle = (t) => DEV_TITLE_RE.test(t || '') && !NON_DEV_RE.test(t || '');

export const JOB_SOURCES = {
    jobsdb: { label: 'jobs-database.de', keyEnv: 'JOBSDB_API_KEY', note: 'Karriereseiten von ~164 Bewerbermanagement-Systemen. Free-Key: 10.000 Stellen/Woche.' },
    nomado: { label: 'Nomado24', keyEnv: '', note: 'Remote-/Hybrid-Stellen (DE/EU), ohne Schlüssel. Keine Original-Links – Anzeige auf nomado24.de.' },
    theirstack: { label: 'TheirStack', keyEnv: 'THEIRSTACK_API_KEY', note: 'Mit Beschreibung, Firmen-Domain und Tech-Stack. Free: 350 Credits/Monat – jede gelieferte Stelle kostet 1 Credit.' },
};

export function jobSourceStatus() {
    return Object.entries(JOB_SOURCES).map(([id, s]) => ({
        id, label: s.label, note: s.note, ready: !s.keyEnv || !!(process.env[s.keyEnv] || '').trim(), keyEnv: s.keyEnv,
    }));
}

class SourceError extends Error {}

async function getJson(url, init = {}) {
    let res;
    try {
        res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
    } catch (e) {
        throw new SourceError(e?.name === 'TimeoutError' ? 'Zeitüberschreitung.' : 'Nicht erreichbar.');
    }
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    if (!res.ok) {
        const msg = (body?.error?.message || body?.message || body?.detail || body?.error || '').toString().slice(0, 200);
        if (res.status === 401 || res.status === 403) throw new SourceError('Schlüssel fehlt oder ist ungültig.');
        if (res.status === 402) throw new SourceError('Kontingent/Credits aufgebraucht (402).');
        if (res.status === 429) throw new SourceError('Ratenlimit erreicht – später erneut versuchen.');
        throw new SourceError(`HTTP ${res.status}${msg ? `: ${msg}` : ''}`);
    }
    return body;
}

const str = (v) => (v == null ? '' : String(v)).trim();
const first = (...vals) => vals.map(str).find(Boolean) || '';
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// ATS-/Portal-Hosts liefern keine Firmen-Domain.
const NOT_COMPANY_HOST = /(personio|softgarden|greenhouse|lever|workable|recruitee|ashbyhq|teamtailor|smartrecruiters|join\.com|jobs-database|nomado24|indeed|stepstone|linkedin|xing|arbeitsagentur|myworkdayjobs|successfactors|bamboohr|jobvite|onlyfy|rexx|dvinci|kununu)/i;

function salaryText(min, max, currency, period) {
    if (!min && !max) return '';
    const f = (n) => Number(n).toLocaleString('de-DE');
    return `${min ? f(min) : ''}${min && max ? '–' : ''}${max ? f(max) : ''} ${currency || ''}${period ? ` / ${period}` : ''}`.trim();
}

// ─── jobs-database.de ──────────────────────────────────────────────────────
// GET <JOBSDB_API_BASE>/search?q=… (X-API-Key). Base-URL kommt mit dem Zugang
// (Standard: https://api.jobs-database.de/v1). Feldnamen sind nur teilweise
// dokumentiert → tolerant lesen; Rohdaten bleiben unter origin sichtbar.
async function searchJobsDb({ q, limit }) {
    const key = (process.env.JOBSDB_API_KEY || '').trim();
    if (!key) throw new SourceError('JOBSDB_API_KEY fehlt in der Server-Konfiguration.');
    const base = ((process.env.JOBSDB_API_BASE || '').trim() || 'https://api.jobs-database.de/v1').replace(/\/+$/, '');
    const url = `${base}/search?q=${encodeURIComponent(q)}&limit=${limit}`;
    const body = await getJson(url, { headers: { 'X-API-Key': key, Accept: 'application/json' } });
    const list = Array.isArray(body) ? body : (body?.data || body?.jobs || body?.results || body?.items || []);
    return list.map((j) => {
        const loc = j.location || {};
        const link = first(j.url, j.apply_url, j.link);
        return {
            source: 'jobsdb', id: str(j.id),
            title: first(j.title, j.name),
            company: first(j.organization?.name, j.organization, j.company?.name, j.company),
            companyDomain: first(j.organization?.domain, j.company_domain, j.domain) || (NOT_COMPANY_HOST.test(link) ? '' : hostOf(link)),
            url: link,
            city: first(j.city, loc.city), region: first(j.region, loc.region), country: first(j.country, j.country_code, loc.country, loc.country_code),
            remote: first(j.work_model, j.remote, j.workplace_type),
            salary: first(j.salary, j.salary_text) || salaryText(j.salary_min, j.salary_max, j.salary_currency, j.salary_period),
            postedAt: first(j.posted_at, j.date_posted, j.published_at, j.created_at).slice(0, 10),
            ats: first(j.ats, j.source, j.source_system),
            description: '',
            origin: j,
        };
    });
}

// ─── Nomado24 ──────────────────────────────────────────────────────────────
// GET https://api.nomado24.de/api/public/v2/jobs?q=…&country=DE&limit=… (ohne Key).
async function searchNomado({ q, limit }) {
    const url = `https://api.nomado24.de/api/public/v2/jobs?q=${encodeURIComponent(q)}&country=DE&limit=${Math.min(100, limit)}`;
    const body = await getJson(url, { headers: { Accept: 'application/json' } });
    return (body?.data || []).map((j) => ({
        source: 'nomado', id: str(j.id),
        title: str(j.title),
        company: str(j.company?.name),
        companyDomain: '',
        // Englischsprachige Anzeigen kommen mit /en/-Link → deutsche Oberfläche erzwingen.
        url: first(j.sourceUrl, j.canonicalUrl).replace(/^(https:\/\/www\.nomado24\.de)\/(en|fr)\//, '$1/de/'),
        city: str(j.location?.city), region: str(j.location?.regionCode), country: str(j.location?.countryCode),
        remote: str(j.workArrangement),
        salary: salaryText(j.salary?.min, j.salary?.max, j.salary?.currency, j.salary?.period),
        postedAt: str(j.publishedAt).slice(0, 10),
        ats: str(j.source?.name),
        description: '',
        origin: j,
    }));
}

// ─── TheirStack ────────────────────────────────────────────────────────────
// POST https://api.theirstack.com/v1/jobs/search (Bearer). Jede gelieferte Stelle
// kostet 1 Credit → Limit bewusst klein halten (Free: max. 25 pro Abfrage).
async function searchTheirStack({ q, limit, devOnly = true, maxAgeDays = 30 }) {
    const key = (process.env.THEIRSTACK_API_KEY || '').trim();
    if (!key) throw new SourceError('THEIRSTACK_API_KEY fehlt in der Server-Konfiguration.');
    const body = await getJson('https://api.theirstack.com/v1/jobs/search', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
            job_country_code_or: ['DE'],
            job_description_contains_or: [q],
            ...(devOnly ? { job_title_or: DEV_TITLE_WORDS } : {}),
            posted_at_max_age_days: maxAgeDays,
            limit: Math.min(25, limit),
            page: 0,
        }),
    });
    return (body?.data || []).map((j) => {
        const loc = (j.locations || [])[0] || {};
        return {
            source: 'theirstack', id: str(j.id),
            title: str(j.job_title),
            company: first(j.company_object?.name, j.company),
            companyDomain: first(j.company_domain, j.company_object?.domain),
            url: first(j.final_url, j.url),
            city: first(loc.city, loc.name), region: str(loc.state), country: first(loc.country_code, j.country_code),
            remote: j.remote ? 'remote' : (j.hybrid ? 'hybrid' : ''),
            salary: first(j.salary_string) || salaryText(j.min_annual_salary, j.max_annual_salary, j.salary_currency, 'Jahr'),
            postedAt: str(j.date_posted).slice(0, 10),
            ats: hostOf(first(j.url, j.final_url)),
            description: str(j.description).slice(0, 4000),
            technologies: (j.technology_slugs || []).slice(0, 15),
            origin: { ...j, description: j.description ? `${str(j.description).slice(0, 300)} …` : '' },
        };
    });
}

const SEARCH = { jobsdb: searchJobsDb, nomado: searchNomado, theirstack: searchTheirStack };

export async function searchJobSource(source, { q = 'Shopware', limit = 25, devOnly = true } = {}) {
    const fn = SEARCH[source];
    if (!fn) return { ok: false, error: 'Unbekannte Quelle.' };
    const query = str(q).slice(0, 100);
    if (!query) return { ok: false, error: 'Bitte einen Suchbegriff angeben.' };
    try {
        const all = await fn({ q: query, limit: Math.max(1, Math.min(100, Number(limit) || 25)), devOnly: !!devOnly });
        const jobs = devOnly ? all.filter((j) => isDevTitle(j.title)) : all;
        return { ok: true, jobs, filtered: all.length - jobs.length };
    } catch (e) {
        return { ok: false, error: e instanceof SourceError ? e.message : 'Abfrage fehlgeschlagen.' };
    }
}
