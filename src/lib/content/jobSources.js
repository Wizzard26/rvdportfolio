// Weitere Stellenquellen fürs Radar (Testphase): offizielle APIs von Aggregatoren,
// die Stellen aus Karriereseiten/Bewerbermanagement-Systemen bündeln. Kein Scraping.
// Nur serverseitig nutzen — Schlüssel stehen in der Umgebung.
//
//  - jobs-database.de  (JOBSDB_API_KEY + JOBSDB_API_BASE, Free: 10.000 Jobs/Woche; Links unverändert lassen)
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
    jobsdb: { label: 'jobs-database.de', keyEnv: 'JOBSDB_API_KEY', note: 'Export aller DE-Stellen aus Karriereseiten (alle Berufe, keine Suche) → wird seitenweise geladen, 24 h zwischengespeichert und hier gefiltert. Free: 10.000 Stellen/Woche.' },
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
const NOT_COMPANY_HOST = /(breezy|oraclecloud|workday|taleo|icims|avature|eightfold|pinpointhq|comeet|jobylon|factorial|concludis|umantis|haufe|hrworks|personio|softgarden|greenhouse|lever|workable|recruitee|ashbyhq|teamtailor|smartrecruiters|join\.com|jobs-database|nomado24|indeed|stepstone|linkedin|xing|arbeitsagentur|myworkdayjobs|successfactors|bamboohr|jobvite|onlyfy|rexx|dvinci|kununu)/i;

function salaryText(min, max, currency, period) {
    if (!min && !max) return '';
    const f = (n) => Number(n).toLocaleString('de-DE');
    return `${min ? f(min) : ''}${min && max ? '–' : ''}${max ? f(max) : ''} ${currency || ''}${period ? ` / ${period}` : ''}`.trim();
}

// ─── jobs-database.de ──────────────────────────────────────────────────────
// Zugang = persönlicher Export aller DE-Stellen (alle Berufe), keine Suche:
// GET <JOBSDB_API_BASE>/jobs?limit=500&cursor=… (X-API-Key) → { jobs, next_cursor }.
// Jede gelieferte Stelle zählt aufs Wochenkontingent (Free: 10.000) → geladene
// Seiten 24 h im Server-Speicher sammeln, nur beim ersten Abruf oder auf Wunsch
// höchstens JOBSDB_PAGES_PER_RUN Seiten nachladen und erst hier nach Suchbegriff filtern.
const JOBSDB_PAGE = 500;
const JOBSDB_TTL_MS = 24 * 60 * 60 * 1000;
const jobsDbPool = () => (globalThis.__jobsDbPool ||= { base: '', jobs: [], cursor: '', done: false, at: 0 });

function mapJobsDb(j) {
    const link = str(j.job_url);
    return {
        source: 'jobsdb', id: str(j.id),
        title: str(j.title),
        company: str(j.company_name),
        companyDomain: NOT_COMPANY_HOST.test(link) ? '' : hostOf(link),
        url: link,
        city: str(j.city), region: first(j.bundesland, j.state), country: str(j.country_iso2),
        remote: str(j.workplace_type) === 'onsite' ? '' : str(j.workplace_type),
        salary: str(j.salary_text) || salaryText(j.salary_min, j.salary_max, j.salary_currency, j.salary_period),
        postedAt: first(j.date_posted, j.first_seen_date).slice(0, 10),
        ats: hostOf(link),
        description: str(j.description).slice(0, 4000),
        active: j.is_active !== false,
        origin: { ...j, description: j.description ? `${str(j.description).slice(0, 300)} …` : '' },
    };
}

// Suchwort → Muster am Wortanfang („IT“ soll nicht in „mit“/„Arbeit“ treffen).
// Kurze Großschreib-Begriffe (IT, PHP, SAP) zählen nur als ganzes Wort in dieser Schreibung.
const escapeRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function wordMatcher(word) {
    const w = escapeRe(word);
    if (word.length <= 4 && word === word.toUpperCase() && /[A-Z]/.test(word)) return new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, 'u');
    return new RegExp(`(?<![\\p{L}\\p{N}])${w}`, 'iu');
}

async function searchJobsDb({ q, limit, devOnly = true, more = false, next = '' }) {
    const offset = Math.max(0, Number(next) || 0);
    const key = (process.env.JOBSDB_API_KEY || '').trim();
    const base = (process.env.JOBSDB_API_BASE || '').trim().replace(/\/+$/, '');
    if (!key) throw new SourceError('JOBSDB_API_KEY fehlt in der Server-Konfiguration.');
    if (!base) throw new SourceError('JOBSDB_API_BASE (Export-URL aus der Zugangs-Mail) fehlt in der Server-Konfiguration.');
    const pool = jobsDbPool();
    if (pool.base !== base || Date.now() - pool.at > JOBSDB_TTL_MS) Object.assign(pool, { base, jobs: [], cursor: '', done: false, at: Date.now() });

    // Nachladen nur beim ersten Abruf oder auf ausdrücklichen Wunsch („weitere Seiten“).
    const maxPages = !pool.jobs.length || (more && !offset) ? Math.max(1, Math.min(20, Number(process.env.JOBSDB_PAGES_PER_RUN) || 4)) : 0;
    let loaded = 0;
    for (let i = 0; i < maxPages && !pool.done; i += 1) {
        const url = `${base}/jobs?limit=${JOBSDB_PAGE}${pool.cursor ? `&cursor=${encodeURIComponent(pool.cursor)}` : ''}`;
        const body = await getJson(url, { headers: { 'X-API-Key': key, Accept: 'application/json' } });
        const list = Array.isArray(body?.jobs) ? body.jobs : [];
        pool.jobs.push(...list.map(mapJobsDb));
        loaded += list.length;
        pool.cursor = str(body?.next_cursor);
        pool.done = !pool.cursor || !list.length;
    }

    // Alle Suchwörter müssen vorkommen (Titel, Firma, Beschreibung); Entwickler-Filter
    // vor dem Kürzen auf limit, sonst bleiben zu wenige Treffer übrig.
    const matchers = q.split(/\s+/).filter(Boolean).map(wordMatcher);
    const hits = pool.jobs
        .filter((j) => j.active && (!devOnly || isDevTitle(j.title)))
        .filter((j) => { const text = `${j.title} ${j.company} ${j.description}`; return matchers.every((m) => m.test(text)); })
        .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
    // next = Position für „Weitere Treffer anzeigen“: nur blättern, nichts nachladen.
    return Object.assign(hits.slice(offset, offset + limit), { meta: { next: offset + limit < hits.length ? String(offset + limit) : '', free: true, pool: pool.jobs.length, loaded, done: pool.done, matches: hits.length } });
}

// ─── Nomado24 ──────────────────────────────────────────────────────────────
// GET https://api.nomado24.de/api/public/v2/jobs?q=…&country=DE&limit=… (ohne Key).
// Weiterblättern über nextCursor; mit cursor dürfen nur cursor + limit gesendet werden.
async function searchNomado({ q, limit, next = '' }) {
    const lim = Math.min(100, limit);
    const url = next
        ? `https://api.nomado24.de/api/public/v2/jobs?cursor=${encodeURIComponent(next)}&limit=${lim}`
        : `https://api.nomado24.de/api/public/v2/jobs?q=${encodeURIComponent(q)}&country=DE&limit=${lim}`;
    const body = await getJson(url, { headers: { Accept: 'application/json' } });
    const p = body?.pagination || {};
    const jobs = (body?.data || []).map((j) => ({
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
    return Object.assign(jobs, { meta: { next: p.hasNext && p.nextCursor ? str(p.nextCursor) : '', free: true } });
}

// ─── TheirStack ────────────────────────────────────────────────────────────
// POST https://api.theirstack.com/v1/jobs/search (Bearer). Jede gelieferte Stelle
// kostet 1 Credit → Limit bewusst klein halten (Free: max. 25 pro Abfrage).
// Weiterblättern über page (gleiches limit); jede weitere Seite kostet wieder Credits.
async function searchTheirStack({ q, limit, devOnly = true, maxAgeDays = 30, next = '' }) {
    const lim = Math.min(25, limit);
    const page = Math.max(0, Number(next) || 0);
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
            limit: lim,
            page,
        }),
    });
    const list = body?.data || [];
    const jobs = list.map((j) => {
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
    const total = Number(body?.metadata?.total_results) || 0;
    const more = list.length >= lim && (!total || (page + 1) * lim < total);
    return Object.assign(jobs, { meta: { next: more ? String(page + 1) : '', free: false, matches: total || undefined } });
}

// Kontostand (kostenlos): GET /v1/billing/credit-balance → { credits, used_credits,
// credits_left, earliest_expiration }. Monatliches Kontingent, erneuert zum Ablaufdatum.
export async function getTheirStackCredits() {
    const key = (process.env.THEIRSTACK_API_KEY || '').trim();
    if (!key) return null;
    try {
        const b = await getJson('https://api.theirstack.com/v1/billing/credit-balance', { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
        const total = Number(b?.credits) || 0;
        const used = Number(b?.used_credits) || 0;
        return { total, used, left: b?.credits_left != null ? Number(b.credits_left) : Math.max(0, total - used), renews: str(b?.earliest_expiration).slice(0, 10) };
    } catch {
        return null;
    }
}

const SEARCH = { jobsdb: searchJobsDb, nomado: searchNomado, theirstack: searchTheirStack };

export async function searchJobSource(source, { q = 'Shopware', limit = 25, devOnly = true, more = false, next = '' } = {}) {
    const fn = SEARCH[source];
    if (!fn) return { ok: false, error: 'Unbekannte Quelle.' };
    const query = str(q).slice(0, 100);
    if (!query) return { ok: false, error: 'Bitte einen Suchbegriff angeben.' };
    try {
        const all = await fn({ q: query, limit: Math.max(1, Math.min(100, Number(limit) || 25)), devOnly: !!devOnly, more: !!more, next: str(next).slice(0, 2000) });
        const jobs = devOnly ? all.filter((j) => isDevTitle(j.title)) : all;
        return { ok: true, jobs, filtered: all.length - jobs.length, meta: all.meta || null };
    } catch (e) {
        if (!(e instanceof SourceError)) console.error('[jobSources]', source, e);
        return { ok: false, error: e instanceof SourceError ? e.message : 'Abfrage fehlgeschlagen.' };
    }
}
