import { getContentDb } from './db';
import { createShare } from './sharesStore';
import { applyShareDefaults } from './shareDefaults';
import { companyKey, sameCompany, sameTitle, urlKey, baRefFromUrl, findOpportunityGroups } from './radarDedupe';
import { nameIssue, isSuspiciousName, cleanLegalName } from './radarNames';
import { PLATTFORMEN, FRONTENDS, THEMES } from '@/lib/radarTech';
import { jobRelevance, isRelevantJob, hasShopOrItContext } from '@/lib/content/radarRelevance';

// Bewerbungs- & Akquise-Radar (Phase 1): interne Listen potenzieller Arbeitgeber.
// Recherchieren/priorisieren ja – Versand immer von Hand. Fingerprinter (Phase 2)
// setzt später obendrauf.

export const COMPANY_TYPES = ['inhouse_shop', 'agentur', 'hersteller', 'dienstleister', 'unbekannt'];
export const OPP_TYPES = ['job_inhouse', 'job_agentur', 'initiativ', 'freelance'];
export const OPP_STATUS = ['neu', 'geprueft', 'shortlist', 'beworben', 'gespraech', 'angebot', 'absage', 'verworfen'];
export const PIPELINES = ['bewerbung', 'akquise'];
const BLOCK_MONTHS = 6; // „nicht billig machen": 6 Monate Sperre der anderen Pipeline

const csv = (s) => (s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
function normalizeDomain(input) {
    return (input || '').toString().trim().toLowerCase()
        .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
}

// ─── Technikprofil (Scan + Handkorrektur) ─────────────────────────────────
// Der Scan schreibt in radar_tech_snapshots; manuelle Werte an der Firma
// (plattform_/frontend_/theme_manuell) schlagen den Scan und werden von Re-Scans
// nie überschrieben.
const SNAP_COL = (col) => `(SELECT ${col} FROM radar_tech_snapshots s WHERE s.company_id = c.id ORDER BY erhoben_am DESC, id DESC LIMIT 1)`;
const PLAT_SQL = `COALESCE(NULLIF(c.plattform_manuell, ''), ${SNAP_COL('plattform')})`;
const VERSION_SQL = `CASE WHEN c.plattform_manuell != '' THEN c.version_manuell ELSE ${SNAP_COL('version')} END`;
const EOL_SQL = `CASE WHEN c.plattform_manuell = 'shopware5' THEN 1 WHEN c.plattform_manuell != '' THEN 0 ELSE ${SNAP_COL('version_eol')} END`;

// Snapshot mit Handkorrekturen überlagern (auch ohne Scan → Minimal-Objekt).
function withPlatformOverride(c, snap) {
    const plat = (c?.plattform_manuell || '').trim();
    const fe = (c?.frontend_manuell || '').trim();
    const theme = (c?.theme_manuell || '').trim();
    if (!plat && !fe && !theme) return snap || null;
    const out = { ...(snap || {}), scan: snap || null };
    if (plat) Object.assign(out, { plattform: plat, version: (c.version_manuell || '').trim(), version_eol: plat === 'shopware5' ? 1 : 0, plattform_confidence: 1, manuell: true });
    if (fe) Object.assign(out, { frontend: fe, frontend_manuell: true });
    if (theme) Object.assign(out, { theme_typ: theme, theme_manuell: true });
    return out;
}

// ─── Firmen ───────────────────────────────────────────────────────────────

function companyFields(d) {
    const typ = COMPANY_TYPES.includes(d.typ) ? d.typ : 'unbekannt';
    const team = ['ja', 'nein', 'unklar'].includes(d.inhouse_team) ? d.inhouse_team : 'unklar';
    return {
        domain: normalizeDomain(d.domain),
        name: (d.name || '').trim(),
        rechtsform: (d.rechtsform || '').trim(),
        handelsregister: (d.handelsregister || '').trim(),
        ust_id: (d.ust_id || '').trim(),
        geschaeftsfuehrer: (d.geschaeftsfuehrer || '').trim(),
        strasse: (d.strasse || '').trim(),
        plz: (d.plz || '').trim(),
        ort: (d.ort || '').trim(),
        region: (d.region || '').trim(),
        distanz_km: Math.max(0, parseInt(d.distanz_km, 10) || 0),
        typ,
        themengebiete: (d.themengebiete || '').trim(),
        inhouse_team: team,
        karriere_url: (d.karriere_url || '').trim(),
        linkedin_url: (d.linkedin_url || '').trim(),
        github_org: (d.github_org || '').trim(),
        notiz: (d.notiz || '').trim(),
        plattform_manuell: PLATTFORMEN.includes(d.plattform_manuell) ? d.plattform_manuell : '',
        version_manuell: PLATTFORMEN.includes(d.plattform_manuell) ? (d.version_manuell || '').toString().trim().slice(0, 20) : '',
        frontend_manuell: FRONTENDS.includes(d.frontend_manuell) ? d.frontend_manuell : '',
        theme_manuell: THEMES.includes(d.theme_manuell) ? d.theme_manuell : '',
        aktiv: d.aktiv ? 1 : 0,
        now: Date.now(),
    };
}

// Eignung je Firma: wo lohnt sich eine Bewerbung, wo (nur) Akquise?
//  - Bewerbung: Firma beschäftigt Entwickler → Inhouse-Team, Agentur, oder eine
//    Karriereseite vorhanden.
//  - Akquise: Firma braucht externe Hilfe → Shop ohne Inhouse-Team, oder EOL-
//    Plattform (Migrations-/Freelance-Aufhänger).
// Ein Ziel kann für beides taugen. Nur Heuristik aus vorhandenen Signalen.
const BEWERBUNG_SQL = "(c.inhouse_team='ja' OR c.typ='agentur' OR c.karriere_url != '')";
const AKQUISE_SQL = `((c.typ='inhouse_shop' AND c.inhouse_team != 'ja') OR ${EOL_SQL}=1)`;
export function eignungOf(c) {
    const bewerbung = c.inhouse_team === 'ja' || c.typ === 'agentur' || !!(c.karriere_url && String(c.karriere_url).trim());
    const akquise = (c.typ === 'inhouse_shop' && c.inhouse_team !== 'ja') || Number(c.version_eol) === 1;
    if (bewerbung && akquise) return 'beides';
    if (bewerbung) return 'bewerbung';
    if (akquise) return 'akquise';
    return 'unklar';
}

// Firma gilt als „beworben", solange eine Chance im laufenden Bewerbungsprozess ist.
// Abgesagte Prozesse zählen separat („Absage"): Sie bleiben als Erinnerung sichtbar,
// lassen sich aber per Archivieren/Verwerfen wegsortieren.
export const LAUFEND_STATUS = ['beworben', 'gespraech', 'angebot'];
const LAUFEND_SQL = `'${LAUFEND_STATUS.join("','")}'`;
const BEWORBEN_EXISTS = `EXISTS (SELECT 1 FROM radar_opportunities o WHERE o.company_id = c.id AND o.status IN (${LAUFEND_SQL}))`;
// Noch nicht bearbeitete Chancen (vor der Bewerbung) — nur diese prüft der Stellen-Check.
export const OFFEN_STATUS = ['neu', 'geprueft', 'shortlist'];
const OFFEN_SQL = `'${OFFEN_STATUS.join("','")}'`;
const ABSAGE_EXISTS = "EXISTS (SELECT 1 FROM radar_opportunities o WHERE o.company_id = c.id AND o.status = 'absage')";
// Zähler-Spalten für Listen (beworben_count = laufend, absage_count = abgesagt).
const COUNT_COLS = `
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id AND o.status IN (${LAUFEND_SQL})) AS beworben_count,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id AND o.status = 'absage') AS absage_count`;

// Gemeinsamer WHERE-Bau für Liste + Zähler (Suche, Typ, Status, Plattform, PLZ, Eignung, Quelle, Beworben).
// Zeitfenster „hinzugefügt" für die Liste: neu (7/30 Tage) oder veraltet (> 90 Tage).
const DAY_MS = 24 * 60 * 60 * 1000;
export const SEIT_FILTER = { 7: 'letzte 7 Tage', 30: 'letzte 30 Tage', alt: 'älter als 90 Tage' };

function radarCompanyWhere({ q = '', typ = '', status = 'aktiv', plattform = '', plz = '', eignung = '', quelle = '', beworben = '', merk = '', seit = '' }) {
    const where = ['1=1'];
    const p = {};
    if (seit === '7' || seit === '30') { where.push('c.created_at >= @seitTs'); p.seitTs = Date.now() - Number(seit) * DAY_MS; }
    else if (seit === 'alt') { where.push('c.created_at < @seitTs'); p.seitTs = Date.now() - 90 * DAY_MS; }
    if (q) { where.push('(c.name LIKE @q OR c.domain LIKE @q OR c.ort LIKE @q OR c.themengebiete LIKE @q)'); p.q = `%${q}%`; }
    if (typ) { where.push('c.typ = @typ'); p.typ = typ; }
    if (quelle) { where.push('c.quelle = @quelle'); p.quelle = quelle; }
    if (beworben === 'ja') where.push(BEWORBEN_EXISTS);
    else if (beworben === 'nein') where.push(`NOT ${BEWORBEN_EXISTS}`);
    else if (beworben === 'absage') where.push(`${ABSAGE_EXISTS} AND NOT ${BEWORBEN_EXISTS}`);
    if (merk === 'ja') where.push('c.merk = 1');
    else if (merk === 'nein') where.push('c.merk = 0');
    if (plz) { where.push('c.plz LIKE @plz'); p.plz = `${plz}%`; } // PLZ-Bereich (Präfix)
    if (status === 'aktiv') where.push('c.aktiv = 1 AND c.archiviert = 0');
    else if (status === 'verworfen') where.push("c.verworfen_grund != '' AND c.archiviert = 0");
    else if (status === 'archiviert') where.push('c.archiviert = 1');
    else if (status === 'offen') where.push("c.archiviert = 0 AND c.verworfen_grund = ''"); // nicht weggelegt
    // 'alle' = keine Status-Einschränkung
    if (plattform) {
        where.push(`${PLAT_SQL} = @plattform`);
        p.plattform = plattform;
    }
    if (eignung === 'bewerbung') where.push(BEWERBUNG_SQL);
    else if (eignung === 'akquise') where.push(AKQUISE_SQL);
    else if (eignung === 'beides') where.push(`${BEWERBUNG_SQL} AND ${AKQUISE_SQL}`);
    return { where, p };
}

export function countCompanies({ q = '', typ = '', status = 'aktiv', plattform = '', plz = '', eignung = '', quelle = '', beworben = '', merk = '', seit = '' } = {}) {
    const { where, p } = radarCompanyWhere({ q, typ, status, plattform, plz, eignung, quelle, beworben, merk, seit });
    return getContentDb().prepare(`SELECT COUNT(*) n FROM radar_companies c WHERE ${where.join(' AND ')}`).get(p).n;
}

// Sortierungen der Radar-Liste.
// „Neue Stelle“ = in den letzten 7 Tagen gefunden und noch unbearbeitet (Status neu).
const NEW_OPP_DAYS = 7;
const NEW_OPP_SQL = (since) => `(SELECT MAX(o.gefunden_am) FROM radar_opportunities o WHERE o.company_id = c.id AND o.status = 'neu' AND o.gefunden_am >= ${Number(since)})`;
const newSince = () => Date.now() - NEW_OPP_DAYS * DAY_MS;

// sql darf eine Funktion sein (Zeitfenster wird pro Abfrage berechnet).
export const RADAR_SORTS = {
    standard: { label: 'Neue Stellen zuerst, dann Prio', sql: () => `(${NEW_OPP_SQL(newSince())} IS NULL) ASC, ${NEW_OPP_SQL(newSince())} DESC, c.prio_score DESC, c.updated_at DESC` },
    prio: { label: 'Prio', sql: 'c.prio_score DESC, c.updated_at DESC' },
    neu: { label: 'Neueste zuerst', sql: 'c.created_at DESC, c.id DESC' },
    stelle: { label: 'Neueste Stelle', sql: 'last_opp_at DESC, c.created_at DESC' },
    aktualisiert: { label: 'Zuletzt geändert', sql: 'c.updated_at DESC, c.id DESC' },
    alt: { label: 'Älteste zuerst', sql: 'c.created_at ASC, c.id ASC' },
};

export function getCompanies({ q = '', typ = '', pipeline = '', sort = 'standard', status = 'aktiv', plattform = '', plz = '', eignung = '', quelle = '', beworben = '', merk = '', seit = '', limit = 0, offset = 0 } = {}) {
    const db = getContentDb();
    const { where, p } = radarCompanyWhere({ q, typ, status, plattform, plz, eignung, quelle, beworben, merk, seit });
    const sortDef = (RADAR_SORTS[sort] || RADAR_SORTS.standard).sql;
    const order = typeof sortDef === 'function' ? sortDef() : sortDef;
    const lim = limit ? `LIMIT ${Math.max(1, Number(limit) || 50)} OFFSET ${Math.max(0, Number(offset) || 0)}` : '';
    const params = { ...p };
    if (pipeline) params.pipeline = pipeline;
    const rows = db.prepare(`
        SELECT c.*,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id) AS opp_count,
            ${COUNT_COLS},
            (SELECT MAX(o.gefunden_am) FROM radar_opportunities o WHERE o.company_id = c.id) AS last_opp_at,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id AND o.status = 'neu' AND o.gefunden_am >= ${Number(newSince())}) AS new_opp_count,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id AND o.check_status = 'offline') AS offline_count,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id AND o.status IN (${OFFEN_SQL})) AS open_count,
            ${PLAT_SQL} AS plattform,
            ${VERSION_SQL} AS version,
            ${EOL_SQL} AS version_eol,
            (SELECT MAX(gesperrt_bis) FROM radar_outreach_blocks b WHERE b.company_id = c.id
                ${pipeline ? 'AND b.pipeline = @pipeline' : ''}) AS blocked_until
        FROM radar_companies c
        WHERE ${where.join(' AND ')}
        ORDER BY ${order} ${lim}
    `).all(params);
    const now = Date.now();
    return rows.map((r) => ({ ...r, blocked: !!(r.blocked_until && r.blocked_until > now), eignung: eignungOf(r) }));
}

export function getCompany(id) {
    const db = getContentDb();
    const c = db.prepare('SELECT * FROM radar_companies WHERE id = ?').get(Number(id));
    if (!c) return null;
    const opportunities = db.prepare('SELECT * FROM radar_opportunities WHERE company_id = ? ORDER BY created_at DESC, id DESC').all(c.id);
    const contacts = db.prepare('SELECT * FROM radar_contacts WHERE company_id = ? ORDER BY id').all(c.id);
    const blocks = db.prepare('SELECT * FROM radar_outreach_blocks WHERE company_id = ? ORDER BY gesperrt_bis DESC').all(c.id);
    return { ...c, opportunities, contacts, blocks };
}

export function createCompany(data) {
    const db = getContentDb();
    const f = companyFields(data);
    // Dedupe: gleiche Domain wird nie doppelt angelegt (egal ob manuell, Import,
    // Scan oder CC-Discovery) — bestehende Firma auffüllen und deren ID zurückgeben.
    if (f.domain) {
        const existing = getCompanyByDomain(f.domain);
        if (existing) {
            db.prepare(`UPDATE radar_companies SET
                name=CASE WHEN name='' THEN @name ELSE name END,
                rechtsform=CASE WHEN rechtsform='' THEN @rechtsform ELSE rechtsform END,
                handelsregister=CASE WHEN handelsregister='' THEN @handelsregister ELSE handelsregister END,
                ust_id=CASE WHEN ust_id='' THEN @ust_id ELSE ust_id END,
                geschaeftsfuehrer=CASE WHEN geschaeftsfuehrer='' THEN @geschaeftsfuehrer ELSE geschaeftsfuehrer END,
                strasse=CASE WHEN strasse='' THEN @strasse ELSE strasse END,
                plz=CASE WHEN plz='' THEN @plz ELSE plz END,
                ort=CASE WHEN ort='' THEN @ort ELSE ort END,
                region=CASE WHEN region='' THEN @region ELSE region END,
                themengebiete=CASE WHEN themengebiete='' THEN @themengebiete ELSE themengebiete END,
                karriere_url=CASE WHEN karriere_url='' THEN @karriere_url ELSE karriere_url END,
                linkedin_url=CASE WHEN linkedin_url='' THEN @linkedin_url ELSE linkedin_url END,
                github_org=CASE WHEN github_org='' THEN @github_org ELSE github_org END,
                notiz=CASE WHEN notiz='' THEN @notiz ELSE notiz END,
                updated_at=@now WHERE id=@id`).run({ id: existing.id, ...f });
            return existing.id;
        }
    }
    return db.prepare(`
        INSERT INTO radar_companies (domain, name, rechtsform, handelsregister, ust_id, geschaeftsfuehrer,
            strasse, plz, ort, region, distanz_km, typ,
            themengebiete, inhouse_team, karriere_url, linkedin_url, github_org, notiz, plattform_manuell, version_manuell, frontend_manuell, theme_manuell, aktiv, created_at, updated_at)
        VALUES (@domain, @name, @rechtsform, @handelsregister, @ust_id, @geschaeftsfuehrer,
            @strasse, @plz, @ort, @region, @distanz_km, @typ,
            @themengebiete, @inhouse_team, @karriere_url, @linkedin_url, @github_org, @notiz, @plattform_manuell, @version_manuell, @frontend_manuell, @theme_manuell, @aktiv, @now, @now)
    `).run(f).lastInsertRowid;
}

export function updateCompany(id, data) {
    const f = companyFields(data);
    const db = getContentDb();
    db.prepare(`
        UPDATE radar_companies SET domain=@domain, name=@name, rechtsform=@rechtsform, strasse=@strasse,
            plz=@plz, ort=@ort, region=@region, distanz_km=@distanz_km, typ=@typ, themengebiete=@themengebiete,
            inhouse_team=@inhouse_team, karriere_url=@karriere_url, linkedin_url=@linkedin_url,
            github_org=@github_org, notiz=@notiz, plattform_manuell=@plattform_manuell,
            version_manuell=@version_manuell, frontend_manuell=@frontend_manuell, theme_manuell=@theme_manuell,
            aktiv=@aktiv, updated_at=@now WHERE id=@id
    `).run({ id: Number(id), ...f });
    updateLeadScore(db, Number(id)); // Plattform fließt in die Prio ein
}

// Arbeitgeber-Recherche: manuell erfasste Felder (kununu-Fund + korrigierte
// Firmenidentität). Bewusst getrennt von updateCompany, damit der Scan diese
// Handrecherche nie überschreibt und das Bewerbungsformular schlank bleibt.
export function setArbeitgeberInfo(id, data = {}) {
    const norm = (v) => (v || '').toString().trim();
    getContentDb().prepare(`UPDATE radar_companies SET
        rechtsform=@rechtsform, handelsregister=@handelsregister, ust_id=@ust_id, geschaeftsfuehrer=@geschaeftsfuehrer,
        kununu_url=@kununu_url, kununu_score=@kununu_score, kununu_gehalt=@kununu_gehalt, updated_at=@now WHERE id=@id`)
        .run({
            id: Number(id),
            rechtsform: norm(data.rechtsform), handelsregister: norm(data.handelsregister),
            ust_id: norm(data.ust_id), geschaeftsfuehrer: norm(data.geschaeftsfuehrer),
            kununu_url: norm(data.kununu_url), kununu_score: norm(data.kununu_score),
            kununu_gehalt: norm(data.kununu_gehalt), now: Date.now(),
        });
}

export function deleteCompany(id) {
    const db = getContentDb();
    const cid = Number(id);
    db.transaction(() => {
        db.prepare('DELETE FROM radar_opportunities WHERE company_id = ?').run(cid);
        db.prepare('DELETE FROM radar_contacts WHERE company_id = ?').run(cid);
        db.prepare('DELETE FROM radar_outreach_blocks WHERE company_id = ?').run(cid);
        db.prepare('DELETE FROM radar_tech_snapshots WHERE company_id = ?').run(cid);
        db.prepare('DELETE FROM radar_findings WHERE company_id = ?').run(cid);
        db.prepare('DELETE FROM radar_companies WHERE id = ?').run(cid);
    })();
}

// Archivieren statt löschen: legt die Firma weg (raus aus aktiven Ansichten,
// Prio 0), Bestand bleibt erhalten und kann reaktiviert werden. Der Import prüft
// gegen das Archiv, damit weggelegte Shops nicht wieder hereinkommen.
export function archiveCompany(id, on = true) {
    const db = getContentDb();
    const now = Date.now();
    const cid = Number(id);
    if (on) {
        db.prepare('UPDATE radar_companies SET archiviert=1, archiviert_am=?, aktiv=0, prio_score=0, prio_grund=?, updated_at=? WHERE id=?')
            .run(now, 'archiviert', now, cid);
    } else {
        db.prepare('UPDATE radar_companies SET archiviert=0, archiviert_am=0, aktiv=1, verworfen_grund=\'\', updated_at=? WHERE id=?').run(now, cid);
        updateLeadScore(db, cid);
    }
}

// Manuell verwerfen (kein Interesse/Absage) — landet mit Grund im Verworfen-Tab.
// Bewusst getrennt vom Archivieren (weglegen) und vom Auto-Verwerfen des Re-Scans
// (Karteileiche/weg-migriert). Reaktivieren geht über archiveCompany(id, false).
export function verwerfenCompany(id, grund = '') {
    const g = (grund || '').toString().trim() || 'manuell verworfen';
    getContentDb().prepare('UPDATE radar_companies SET verworfen_grund=@g, aktiv=0, archiviert=0, prio_score=0, prio_grund=@g, updated_at=@now WHERE id=@id')
        .run({ g, now: Date.now(), id: Number(id) });
}

// ─── Merkliste (kuratierte, sortierbare Bewerbungs-Reihenfolge) ──────────────
export function toggleMerk(id, on = true) {
    const db = getContentDb();
    const cid = Number(id);
    if (on) {
        const max = db.prepare('SELECT COALESCE(MAX(merk_order), 0) m FROM radar_companies WHERE merk = 1').get().m;
        db.prepare('UPDATE radar_companies SET merk=1, merk_order=@ord, updated_at=@now WHERE id=@id').run({ ord: max + 1, now: Date.now(), id: cid });
    } else {
        db.prepare('UPDATE radar_companies SET merk=0, merk_order=0, updated_at=@now WHERE id=@id').run({ now: Date.now(), id: cid });
    }
}

export function countMerkliste() {
    return getContentDb().prepare('SELECT COUNT(*) n FROM radar_companies WHERE merk = 1').get().n;
}

export function getMerkliste() {
    const rows = getContentDb().prepare(`
        SELECT c.*,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id) AS opp_count,
            ${COUNT_COLS},
            ${PLAT_SQL} AS plattform,
            ${VERSION_SQL} AS version,
            ${EOL_SQL} AS version_eol
        FROM radar_companies c
        WHERE c.merk = 1
        ORDER BY c.merk_order ASC, c.id ASC
    `).all();
    return rows.map((r) => ({ ...r, eignung: eignungOf(r) }));
}

export function reorderMerkliste(orderedIds) {
    const db = getContentDb();
    const known = new Set(db.prepare('SELECT id FROM radar_companies WHERE merk = 1').all().map((r) => r.id));
    const ids = orderedIds.map(Number).filter((id) => known.has(id));
    if (!ids.length) return;
    const now = Date.now();
    const upd = db.prepare('UPDATE radar_companies SET merk_order=@ord, updated_at=@now WHERE id=@id');
    db.transaction(() => { ids.forEach((id, i) => upd.run({ ord: i + 1, now, id })); })();
}

// ─── Duplikate erkennen & zusammenführen ────────────────────────────────────
function domainRoot(domain) {
    return (domain || '').toString().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/.]/)[0] || '';
}

// Firmen-Gruppen nach Ähnlichkeit (radarDedupe.sameCompany: gleicher Namensschlüssel,
// oder gleiche PLZ + gleicher Namensanfang). Liefert Map companyId → Gruppen-ID.
function companyGroupMap(rows) {
    const parent = new Map(rows.map((r) => [r.id, r.id]));
    const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
    const named = rows.map((r) => ({ ...r, name: r.name || domainRoot(r.domain) }));
    for (let i = 0; i < named.length; i += 1) {
        for (let j = i + 1; j < named.length; j += 1) {
            if (sameCompany(named[i], named[j])) {
                const a = find(named[i].id); const b = find(named[j].id);
                if (a !== b) parent.set(a, b);
            }
        }
    }
    return new Map(rows.map((r) => [r.id, find(r.id)]));
}

// Gruppen von ≥2 Firmen, die wahrscheinlich dieselbe sind (mögliche Dubletten).
export function getDuplicateGroups() {
    const rows = getContentDb().prepare(`
        SELECT c.*,
            (SELECT COUNT(*) FROM radar_opportunities o WHERE o.company_id = c.id) AS opp_count,
            ${COUNT_COLS}
        FROM radar_companies c
    `).all();
    const groupOf = companyGroupMap(rows);
    const map = new Map();
    for (const r of rows) {
        const g = groupOf.get(r.id);
        if (!map.has(g)) map.set(g, []);
        map.get(g).push(r);
    }
    // Sieger-Vorschlag zuerst: mit Domain > mehr Chancen > älter.
    return [...map.values()].filter((g) => g.length >= 2)
        .map((g) => g.sort((a, b) => (b.domain ? 1 : 0) - (a.domain ? 1 : 0) || b.opp_count - a.opp_count || a.id - b.id))
        .sort((a, b) => b.length - a.length);
}

// Stellen-Dubletten (gleiche BA-Referenz, gleicher Link, oder ähnlicher Titel bei
// derselben Firma bzw. deren Firmen-Dubletten). Sieger-Vorschlag zuerst.
export function getOpportunityDuplicateGroups() {
    const db = getContentDb();
    const companies = db.prepare('SELECT id, name, domain, plz FROM radar_companies').all();
    const groupOf = companyGroupMap(companies);
    const names = new Map(companies.map((c) => [c.id, c.name || c.domain || `#${c.id}`]));
    const opps = db.prepare('SELECT * FROM radar_opportunities').all()
        .map((o) => ({ ...o, company_name: names.get(o.company_id) || `#${o.company_id}` }));
    return findOpportunityGroups(opps, (cid) => String(groupOf.get(cid) ?? cid));
}

export function countDuplicateGroups() {
    return getDuplicateGroups().length + getOpportunityDuplicateGroups().length;
}

// Firma per Namen finden — Umlaut-sicher und tolerant gegenüber Rechtsform-Varianten
// (ersetzt den früheren exakten SQL-Vergleich, der „INGENIEURBÜRO“ nie traf).
export function findCompanyByName(name, plz = '') {
    const key = companyKey(name);
    if (!key || key.length < 3) return null;
    const rows = getContentDb().prepare('SELECT * FROM radar_companies').all();
    return rows.find((r) => companyKey(r.name) === key)
        || rows.find((r) => sameCompany({ name, plz }, r))
        || null;
}

// ─── Stellen-Abgleich vor dem Anlegen ───────────────────────────────────────

// Index aller Stellen für schnelle Abgleiche innerhalb eines Imports.
function buildOppIndex(db) {
    const idx = { byRef: new Map(), byUrl: new Map(), byCompany: new Map() };
    for (const o of db.prepare('SELECT id, company_id, typ, titel, quell_url, ba_refnr, status, verworfen_grund, check_status, weitere_quellen FROM radar_opportunities').all()) {
        indexOpp(idx, o);
    }
    return idx;
}
function indexOpp(idx, o) {
    const ref = (o.ba_refnr || baRefFromUrl(o.quell_url)).toUpperCase();
    if (ref) idx.byRef.set(ref, o);
    for (const u of [o.quell_url, ...(o.weitere_quellen || '').split('\n')]) {
        const k = urlKey(u);
        if (k) idx.byUrl.set(k, o);
    }
    if (!idx.byCompany.has(o.company_id)) idx.byCompany.set(o.company_id, []);
    idx.byCompany.get(o.company_id).push(o);
}

// Gibt es die Stelle schon? Reihenfolge: BA-Referenz → Link → Titel bei derselben Firma.
function matchOpp(idx, { companyId, titel, url = '', refnr = '' }) {
    const ref = (refnr || baRefFromUrl(url)).toUpperCase();
    if (ref && idx.byRef.has(ref)) return idx.byRef.get(ref);
    const k = urlKey(url);
    if (k && idx.byUrl.has(k)) return idx.byUrl.get(k);
    for (const o of idx.byCompany.get(Number(companyId)) || []) {
        if (o.typ === 'initiativ' || o.typ === 'freelance') continue;
        if (sameTitle(o.titel, titel)) return o;
    }
    return null;
}

const OFFLINE_RE = /nicht mehr ausgeschrieben|nicht mehr gelistet/i;

// Treffer übernimmt die neue Fundstelle: Eine als offline verworfene Stelle wird
// reaktiviert (neu ausgeschrieben), sonst landet der Link bei den weiteren Quellen.
function absorbIntoOpp(db, idx, o, { url = '', refnr = '', veroeffentlicht = '' }) {
    const now = Date.now();
    const ref = (refnr || baRefFromUrl(url)).toUpperCase();
    if (o.status === 'verworfen' && (o.check_status === 'offline' || OFFLINE_RE.test(o.verworfen_grund || ''))) {
        db.prepare(`UPDATE radar_opportunities SET status='neu', verworfen_grund='', check_status='', check_info='',
            quell_url=CASE WHEN @url != '' THEN @url ELSE quell_url END,
            ba_refnr=CASE WHEN @ref != '' THEN @ref ELSE ba_refnr END,
            veroeffentlicht_am=CASE WHEN @v != '' THEN @v ELSE veroeffentlicht_am END,
            gefunden_am=@now, updated_at=@now WHERE id=@id`).run({ url, ref, v: veroeffentlicht || '', now, id: o.id });
        Object.assign(o, { status: 'neu', verworfen_grund: '', check_status: '' });
        indexOpp(idx, { ...o, quell_url: url || o.quell_url, ba_refnr: ref || o.ba_refnr });
        return 'reactivated';
    }
    const known = new Set([o.quell_url, ...(o.weitere_quellen || '').split('\n')].map(urlKey).filter(Boolean));
    const k = urlKey(url);
    if (k && !known.has(k)) {
        o.weitere_quellen = [o.weitere_quellen, url].filter(Boolean).join('\n');
        db.prepare('UPDATE radar_opportunities SET weitere_quellen=?, updated_at=? WHERE id=?').run(o.weitere_quellen, now, o.id);
    }
    if (ref && !o.ba_refnr) {
        o.ba_refnr = ref;
        db.prepare("UPDATE radar_opportunities SET ba_refnr=? WHERE id=? AND ba_refnr=''").run(ref, o.id);
    }
    indexOpp(idx, o);
    return 'known';
}

// Übernahme aus weiteren Quellen (jobs-database.de, Nomado24, TheirStack): angehakte
// Stellen als Firma + Chance anlegen. Dubletten-Schutz wie beim BA-Import: bekannte
// Stellen bekommen nur den Link als weitere Quelle, offline verworfene werden reaktiviert.
const EXT_SOURCES = ['jobsdb', 'nomado', 'theirstack'];
const ATS_HOST = /(personio|softgarden|greenhouse|lever|workable|recruitee|ashbyhq|teamtailor|smartrecruiters|join\.com|jobs-database|nomado24|indeed|stepstone|linkedin|xing|arbeitsagentur|myworkday|successfactors|bamboohr|jobvite|onlyfy|rexx|dvinci|kununu|careers-page)/i;
export function importExternalJobs(jobs = [], source = '') {
    const db = getContentDb();
    const quelle = EXT_SOURCES.includes(source) ? source : 'liste';
    const idx = buildOppIndex(db);
    const seen = new Map();
    const out = { newCompanies: 0, newOpps: 0, known: 0, reactivated: 0, archived: 0, skipped: 0, items: [] };
    const run = db.transaction(() => {
        for (const raw of jobs) {
            const j = {
                title: String(raw?.title || '').trim().slice(0, 300),
                company: String(raw?.company || '').trim().slice(0, 200),
                domain: String(raw?.companyDomain || '').trim().toLowerCase().replace(/^www\./, '').slice(0, 200),
                url: String(raw?.url || '').trim().slice(0, 1000),
                city: String(raw?.city || '').trim().slice(0, 120),
                remote: String(raw?.remote || '').trim().slice(0, 60),
                salary: String(raw?.salary || '').trim().slice(0, 120),
                postedAt: /^\d{4}-\d{2}-\d{2}$/.test(raw?.postedAt || '') ? raw.postedAt : '',
                description: String(raw?.description || '').trim().slice(0, 6000),
                stack: (Array.isArray(raw?.technologies) ? raw.technologies : []).map(String).slice(0, 15).join(', '),
                ref: String(raw?.ref || ''),
            };
            if (!j.title || !j.company) { out.skipped += 1; out.items.push({ ref: j.ref, result: 'übersprungen' }); continue; }
            const domain = j.domain && !ATS_HOST.test(j.domain) ? j.domain : '';
            // Firma: Domain → Name (Umlaut-sicher, Rechtsform-tolerant) → neu anlegen.
            const key = domain || companyKey(j.company);
            let companyId = seen.get(key);
            if (!companyId) {
                const ex = (domain && getCompanyByDomain(domain)) || findCompanyByName(j.company);
                if (ex && ex.archiviert) { out.archived += 1; out.items.push({ ref: j.ref, result: 'Firma archiviert', companyId: ex.id }); continue; }
                if (ex) {
                    companyId = ex.id;
                    if (domain && !ex.domain) db.prepare("UPDATE radar_companies SET domain=? WHERE id=? AND domain=''").run(domain, ex.id);
                } else {
                    companyId = createCompany({ name: j.company, domain, ort: j.city, typ: 'unbekannt', inhouse_team: 'ja', aktiv: 1 });
                    db.prepare('UPDATE radar_companies SET quelle=? WHERE id=?').run(quelle, companyId);
                    out.newCompanies += 1;
                }
                seen.set(key, companyId);
            }
            const hit = matchOpp(idx, { companyId, titel: j.title, url: j.url });
            if (hit) {
                const r = absorbIntoOpp(db, idx, hit, { url: j.url, veroeffentlicht: j.postedAt });
                if (r === 'reactivated') out.reactivated += 1; else out.known += 1;
                out.items.push({ ref: j.ref, result: r === 'reactivated' ? 'reaktiviert' : 'schon im Radar', companyId: hit.company_id, oppId: hit.id });
                continue;
            }
            const c = db.prepare('SELECT typ FROM radar_companies WHERE id=?').get(companyId);
            const oppTyp = c && c.typ === 'agentur' ? 'job_agentur' : 'job_inhouse';
            const oppId = createOpportunity({
                company_id: companyId, typ: oppTyp, titel: j.title, quell_url: j.url, quelle,
                standort: j.city, veroeffentlicht_am: j.postedAt, remote_anteil: j.remote, gehalt_angabe: j.salary, stack_erkannt: j.stack,
            });
            if (j.description) db.prepare('UPDATE radar_opportunities SET beschreibung=? WHERE id=?').run(j.description, oppId);
            indexOpp(idx, { id: oppId, company_id: companyId, typ: oppTyp, titel: j.title, quell_url: j.url, ba_refnr: '', status: 'neu', verworfen_grund: '', check_status: '', weitere_quellen: '' });
            rescoreOpportunity(oppId);
            updateLeadScore(db, companyId);
            out.newOpps += 1;
            out.items.push({ ref: j.ref, result: 'übernommen', companyId, oppId });
        }
    });
    run();
    return out;
}

// Testseite „Weitere Quellen“: Ist die Stelle bzw. die Firma schon im Radar?
// jobs: einheitliche Datensätze aus jobSources.js. Liefert je Job
// { known: 'stelle' | 'firma' | '', companyId, companyName, oppId }.
export function annotateKnownJobs(jobs = []) {
    const db = getContentDb();
    const companies = db.prepare('SELECT id, name, domain, plz FROM radar_companies').all();
    const byDomain = new Map(companies.filter((c) => c.domain).map((c) => [c.domain.toLowerCase(), c]));
    const byKey = new Map();
    for (const c of companies) { const k = companyKey(c.name); if (k && k.length >= 3 && !byKey.has(k)) byKey.set(k, c); }
    const idx = buildOppIndex(db);
    return jobs.map((j) => {
        const dom = (j.companyDomain || '').toLowerCase().replace(/^www\./, '');
        const company = (dom && byDomain.get(dom)) || byKey.get(companyKey(j.company))
            || companies.find((c) => sameCompany({ name: j.company }, c)) || null;
        const opp = matchOpp(idx, { companyId: company?.id || 0, titel: j.title, url: j.url });
        return {
            known: opp ? 'stelle' : (company ? 'firma' : ''),
            companyId: opp?.company_id || company?.id || 0,
            companyName: company?.name || '',
            oppId: opp?.id || 0,
        };
    });
}

// Für den Hinweis beim manuellen Anlegen: vorhandene gleiche Stelle (mit Firmenname).
export function findDuplicateOpportunity({ companyId, titel = '', url = '' }) {
    if (!String(titel).trim() && !String(url).trim()) return null;
    const db = getContentDb();
    const o = matchOpp(buildOppIndex(db), { companyId, titel, url });
    if (!o) return null;
    const c = db.prepare('SELECT name, domain FROM radar_companies WHERE id = ?').get(o.company_id);
    return { id: o.id, titel: o.titel, status: o.status, company_id: o.company_id, company_name: c?.name || c?.domain || '' };
}

// Stellen-Dubletten in den Sieger zusammenführen: Links, BA-Referenz, Beschreibung
// u. a. wandern zum Sieger; die Dubletten werden gelöscht — außer sie tragen eine
// Freigabe oder einen Bewerbungsstatus, dann bleiben sie als „verworfen“ erhalten.
export function mergeOpportunities(survivorId, otherIds) {
    const db = getContentDb();
    const sid = Number(survivorId);
    const others = (otherIds || []).map(Number).filter((id) => id && id !== sid);
    const survivor = db.prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(sid);
    if (!survivor || !others.length) return { merged: 0 };
    let merged = 0;
    const companies = new Set([survivor.company_id]);
    const run = db.transaction(() => {
        for (const oid of others) {
            const o = db.prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(oid);
            if (!o) continue;
            companies.add(o.company_id);
            const s = db.prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(sid);
            const known = new Set([s.quell_url, ...(s.weitere_quellen || '').split('\n')].map(urlKey).filter(Boolean));
            const extra = [o.quell_url, ...(o.weitere_quellen || '').split('\n')]
                .filter((u) => { const k = urlKey(u); if (!k || known.has(k)) return false; known.add(k); return true; });
            const sets = {};
            if (extra.length) sets.weitere_quellen = [s.weitere_quellen, ...extra].filter(Boolean).join('\n');
            for (const f of ['ba_refnr', 'beschreibung', 'gehalt_angabe', 'standort', 'veroeffentlicht_am', 'frist', 'stunden_woche', 'remote_anteil', 'stack_erkannt']) {
                if (!s[f] && o[f]) sets[f] = o[f];
            }
            const moveShare = o.share_id && !s.share_id;
            if (moveShare) sets.share_id = o.share_id;
            const keys = Object.keys(sets);
            if (keys.length) {
                db.prepare(`UPDATE radar_opportunities SET ${keys.map((k) => `${k}=@${k}`).join(', ')}, updated_at=@now WHERE id=@id`)
                    .run({ ...sets, now: Date.now(), id: sid });
            }
            const keep = (o.share_id && !moveShare) || ['beworben', 'gespraech', 'angebot', 'absage'].includes(o.status);
            if (keep) {
                db.prepare("UPDATE radar_opportunities SET status='verworfen', verworfen_grund=?, updated_at=? WHERE id=?")
                    .run(`Duplikat von #${sid}`, Date.now(), oid);
            } else {
                db.prepare('DELETE FROM radar_opportunities WHERE id = ?').run(oid);
            }
            merged += 1;
        }
        for (const cid of companies) updateLeadScore(db, cid);
    });
    run();
    return { merged };
}

// Leere Felder des Siegers aus der Dublette auffüllen (nur wenn Sieger leer ist).
function fillEmptyFrom(db, sid, other) {
    const survivor = db.prepare('SELECT * FROM radar_companies WHERE id = ?').get(sid);
    const textFields = ['domain', 'name', 'rechtsform', 'handelsregister', 'ust_id', 'geschaeftsfuehrer', 'strasse', 'plz', 'ort', 'region', 'themengebiete', 'karriere_url', 'linkedin_url', 'github_org', 'kununu_url', 'kununu_score', 'kununu_gehalt', 'notiz'];
    const sets = {};
    for (const f of textFields) if ((survivor[f] === '' || survivor[f] == null) && other[f]) sets[f] = other[f];
    if ((survivor.inhouse_team === 'unklar' || !survivor.inhouse_team) && other.inhouse_team && other.inhouse_team !== 'unklar') sets.inhouse_team = other.inhouse_team;
    if ((survivor.typ === 'unbekannt' || !survivor.typ) && other.typ && other.typ !== 'unbekannt') sets.typ = other.typ;
    const keys = Object.keys(sets);
    if (!keys.length) return;
    db.prepare(`UPDATE radar_companies SET ${keys.map((k) => `${k}=@${k}`).join(', ')}, updated_at=@now WHERE id=@id`)
        .run({ ...sets, now: Date.now(), id: sid });
}

// Dubletten in den Sieger zusammenführen: Chancen (mit Dedup), Kontakte, Snapshots,
// Findings, Sperren umhängen; leere Sieger-Felder auffüllen; Dublette löschen.
export function mergeCompanies(survivorId, otherIds) {
    const db = getContentDb();
    const sid = Number(survivorId);
    const others = (otherIds || []).map(Number).filter((id) => id && id !== sid);
    if (!others.length || !db.prepare('SELECT 1 FROM radar_companies WHERE id = ?').get(sid)) return { merged: 0 };
    let merged = 0; let dupOpps = 0;
    const run = db.transaction(() => {
        for (const oid of others) {
            const other = db.prepare('SELECT * FROM radar_companies WHERE id = ?').get(oid);
            if (!other) continue;
            // Chancen umhängen; doppelte Stellen werden unten zusammengeführt.
            db.prepare('UPDATE radar_opportunities SET company_id=? WHERE company_id=?').run(sid, oid);
            db.prepare('UPDATE radar_contacts SET company_id=? WHERE company_id=?').run(sid, oid);
            db.prepare('UPDATE radar_tech_snapshots SET company_id=? WHERE company_id=?').run(sid, oid);
            db.prepare('UPDATE radar_findings SET company_id=? WHERE company_id=?').run(sid, oid);
            db.prepare('UPDATE radar_outreach_blocks SET company_id=? WHERE company_id=?').run(sid, oid);
            const wasMerk = !!other.merk;
            db.prepare('DELETE FROM radar_companies WHERE id=?').run(oid); // erst löschen (Domain-Unique!), dann auffüllen
            fillEmptyFrom(db, sid, other);
            if (wasMerk && !db.prepare('SELECT merk FROM radar_companies WHERE id=?').get(sid).merk) {
                const max = db.prepare('SELECT COALESCE(MAX(merk_order),0) m FROM radar_companies WHERE merk=1').get().m;
                db.prepare('UPDATE radar_companies SET merk=1, merk_order=? WHERE id=?').run(max + 1, sid);
            }
            merged += 1;
        }
        // Gleiche Stellen der zusammengeführten Firmen vereinen (Links/Infos bleiben erhalten).
        const opps = db.prepare('SELECT * FROM radar_opportunities WHERE company_id = ?').all(sid);
        for (const g of findOpportunityGroups(opps)) {
            mergeOpportunities(g[0].id, g.slice(1).map((o) => o.id));
            dupOpps += g.length - 1;
        }
        updateLeadScore(db, sid);
    });
    run();
    return { merged, dupOpps };
}

// ─── Chancen ────────────────────────────────────────────────────────────────

function oppFields(d) {
    const typ = OPP_TYPES.includes(d.typ) ? d.typ : 'initiativ';
    // Pipeline hängt NUR an der Art der Chance, nicht am Firmentyp: nur Freelance
    // ist Akquise. Eine Festanstellung bei einer Agentur ist eine Bewerbung.
    const pipeline = typ === 'freelance' ? 'akquise' : 'bewerbung';
    const status = OPP_STATUS.includes(d.status) ? d.status : 'neu';
    return {
        company_id: Number(d.company_id) || 0,
        typ,
        pipeline,
        titel: (d.titel || '').trim(),
        quell_url: (d.quell_url || '').trim(),
        quelle: (d.quelle || 'manuell').trim(),
        veroeffentlicht_am: (d.veroeffentlicht_am || '').trim(),
        frist: (d.frist || '').trim(),
        stunden_woche: (d.stunden_woche || '').trim(),
        remote_anteil: (d.remote_anteil || '').trim(),
        standort: (d.standort || '').trim(),
        gehalt_angabe: (d.gehalt_angabe || '').trim(),
        stack_erkannt: (d.stack_erkannt || '').trim(),
        status,
        verworfen_grund: (d.verworfen_grund || '').trim(),
        now: Date.now(),
    };
}

export function createOpportunity(data) {
    const db = getContentDb();
    const f = oppFields(data);
    return db.prepare(`
        INSERT INTO radar_opportunities (company_id, typ, pipeline, titel, quell_url, quelle, gefunden_am,
            veroeffentlicht_am, frist, stunden_woche, remote_anteil, standort, gehalt_angabe, stack_erkannt,
            status, verworfen_grund, created_at, updated_at)
        VALUES (@company_id, @typ, @pipeline, @titel, @quell_url, @quelle, @now,
            @veroeffentlicht_am, @frist, @stunden_woche, @remote_anteil, @standort, @gehalt_angabe, @stack_erkannt,
            @status, @verworfen_grund, @now, @now)
    `).run(f).lastInsertRowid;
}

export function getOpportunity(id) {
    return getContentDb().prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(Number(id)) || null;
}

// Stellenbeschreibung (z. B. aus BA-Detail) an einer Chance speichern; leere
// Gehaltsangabe optional nachtragen.
export function setOpportunityDescription(id, beschreibung, gehalt = '') {
    const db = getContentDb();
    db.prepare('UPDATE radar_opportunities SET beschreibung=?, updated_at=? WHERE id=?').run((beschreibung || '').slice(0, 6000), Date.now(), Number(id));
    if (gehalt) db.prepare("UPDATE radar_opportunities SET gehalt_angabe=@g WHERE id=@id AND gehalt_angabe=''").run({ g: gehalt, id: Number(id) });
}

// Batch-Job-Scan: Firmen mit Karriereseite, die abgesucht werden können.
export function getCompaniesForJobScan({ limit = 5 } = {}) {
    return getContentDb().prepare("SELECT id, karriere_url FROM radar_companies WHERE karriere_url != '' AND archiviert = 0 AND aktiv = 1 ORDER BY last_job_scan ASC, prio_score DESC, id ASC LIMIT ?").all(Math.max(1, Number(limit) || 5));
}
export function countCompaniesForJobScan() {
    return getContentDb().prepare("SELECT COUNT(*) n FROM radar_companies WHERE karriere_url != '' AND archiviert = 0 AND aktiv = 1 AND last_job_scan = 0").get().n;
}
export function markJobScanned(id) {
    getContentDb().prepare('UPDATE radar_companies SET last_job_scan = ? WHERE id = ?').run(Date.now(), Number(id));
}

// Phase 3A: extrahierte Stellen einer Karriereseite als Chancen-Entwürfe anlegen.
// Dedupe gegen bestehende Titel derselben Firma; Typ folgt dem Firmentyp (Agentur
// → Agenturstelle, sonst Inhouse-Stelle) und ist danach je Chance änderbar.
// filter: Relevanzfilter (nur Entwickler-Stellen, siehe radarRelevance.js). Ausgefilterte
// Titel kommen mit Grund zurück, damit man Fehlgriffe sieht und notfalls ohne Filter holt.
export function importCareerJobs(companyId, jobs, { filter = true } = {}) {
    const db = getContentDb();
    const c = db.prepare('SELECT typ FROM radar_companies WHERE id = ?').get(Number(companyId));
    if (!c) return { added: 0, skipped: 0, irrelevant: 0, ausgefiltert: [] };
    const typ = c.typ === 'agentur' ? 'job_agentur' : 'job_inhouse';
    // Abgleich per Link (auch firmenübergreifend) und ähnlichem Titel derselben Firma.
    const idx = buildOppIndex(db);
    let added = 0; let skipped = 0; let reactivated = 0; let irrelevant = 0;
    const ausgefiltert = [];
    for (const j of (jobs || [])) {
        const t = (j.titel || '').trim();
        if (!t) { skipped += 1; continue; }
        if (filter) {
            const rel = jobRelevance(t);
            if (!rel.relevant) { irrelevant += 1; if (ausgefiltert.length < 40) ausgefiltert.push({ titel: t, grund: rel.grund }); continue; }
        }
        const hit = matchOpp(idx, { companyId, titel: t, url: j.url || '' });
        if (hit) {
            if (absorbIntoOpp(db, idx, hit, { url: j.url || '' }) === 'reactivated') reactivated += 1;
            else skipped += 1;
            continue;
        }
        const id = createOpportunity({
            company_id: companyId, typ, titel: t,
            quell_url: j.url || '', quelle: 'karriereseite', standort: j.standort || '',
        });
        indexOpp(idx, { id, company_id: Number(companyId), typ, titel: t, quell_url: j.url || '', ba_refnr: '', status: 'neu', verworfen_grund: '', check_status: '', weitere_quellen: '' });
        rescoreOpportunity(id);
        added += 1;
    }
    return { added, skipped, reactivated, irrelevant, ausgefiltert };
}

// Aufräumen: bereits importierte, noch unbearbeitete Chancen aus Karriereseiten und
// BA-Suche, die den Relevanzfilter nicht bestehen → verwerfen. Nur Altbestand von vor
// dem Filter der jeweiligen Quelle, damit bewusst „ohne Filter“ importierte Stellen
// nicht wieder verschwinden.
const RELEVANZ_FILTER_SEIT = {
    karriereseite: Date.parse('2026-11-30T17:00:00+01:00'),
    bundesagentur: Date.parse('2026-11-30T17:20:00+01:00'),
};
function irrelevantCareerOpps(db) {
    return Object.entries(RELEVANZ_FILTER_SEIT).flatMap(([quelle, seit]) => db
        .prepare("SELECT id, titel, company_id FROM radar_opportunities WHERE quelle = ? AND status = 'neu' AND created_at < ?").all(quelle, seit))
        .filter((o) => !isRelevantJob(o.titel));
}
// Reparatur: vom Relevanzfilter verworfene Stellen, die nach der aktuellen Regel relevant
// sind, wieder öffnen; vom Aufräumen archivierte Arbeitgeber mit Shop-/IT-Bezug zurückholen.
const RELEVANZ_ARCHIV_GRUND = 'archiviert · nur nicht relevante Stellen (Relevanzfilter)';
function relevanceMisfires(db) {
    const opps = db.prepare("SELECT id, titel, company_id FROM radar_opportunities WHERE status = 'verworfen' AND verworfen_grund LIKE 'nicht relevant (%'").all();
    const reopen = opps.filter((o) => isRelevantJob(o.titel));
    const companies = db.prepare('SELECT id FROM radar_companies WHERE archiviert = 1 AND prio_grund = ?').all(RELEVANZ_ARCHIV_GRUND)
        .map((c) => c.id)
        .filter((cid) => reopen.some((o) => o.company_id === cid) || opps.some((o) => o.company_id === cid && hasShopOrItContext(o.titel)));
    return { reopen, companies };
}
export function countRelevanceMisfires() {
    const { reopen, companies } = relevanceMisfires(getContentDb());
    return { opps: reopen.length, companies: companies.length };
}
export function restoreRelevanceMisfires() {
    const db = getContentDb();
    const { reopen, companies } = relevanceMisfires(db);
    const now = Date.now();
    db.transaction(() => {
        for (const o of reopen) {
            db.prepare("UPDATE radar_opportunities SET status = 'neu', verworfen_grund = '', updated_at = ? WHERE id = ?").run(now, o.id);
        }
        for (const cid of companies) {
            db.prepare("UPDATE radar_companies SET archiviert = 0, archiviert_am = 0, aktiv = 1, prio_grund = '', updated_at = ? WHERE id = ?").run(now, cid);
            updateLeadScore(db, cid);
        }
    })();
    return { opps: reopen.length, companies: companies.length };
}

export function countIrrelevantCareerOpps() {
    return irrelevantCareerOpps(getContentDb()).length;
}
export function discardIrrelevantCareerOpps() {
    const db = getContentDb();
    const list = irrelevantCareerOpps(db);
    const now = Date.now();
    let archived = 0;
    db.transaction(() => {
        for (const o of list) {
            db.prepare("UPDATE radar_opportunities SET status = 'verworfen', verworfen_grund = @g, updated_at = @now WHERE id = @id AND status = 'neu'")
                .run({ g: `nicht relevant (${jobRelevance(o.titel).grund})`, now, id: o.id });
        }
        // Arbeitgeber aus der BA-Suche, die nur noch verworfene Stellen OHNE jeden Shop-/
        // E-Commerce-/IT-Bezug haben (Tankstellen-, Gastronomiebetriebe …), archivieren.
        // Wer z. B. einen E-Commerce-Manager sucht, bleibt (Akquise-Kontakt). Merkliste bleibt.
        for (const cid of new Set(list.map((o) => o.company_id))) {
            const c = db.prepare('SELECT quelle, merk, archiviert FROM radar_companies WHERE id = ?').get(cid);
            if (!c || c.merk || c.archiviert || c.quelle !== 'bundesagentur') continue;
            if (list.some((o) => o.company_id === cid && hasShopOrItContext(o.titel))) continue;
            const left = db.prepare(`SELECT COUNT(*) n FROM radar_opportunities WHERE company_id = ? AND status IN (${OFFEN_SQL}, ${LAUFEND_SQL})`).get(cid).n;
            if (left > 0) continue;
            db.prepare('UPDATE radar_companies SET archiviert=1, archiviert_am=@now, aktiv=0, prio_score=0, prio_grund=@g, updated_at=@now WHERE id=@id')
                .run({ now, g: RELEVANZ_ARCHIV_GRUND, id: cid });
            archived += 1;
        }
    })();
    return { discarded: list.length, archived };
}

// Remote-Angabe der Chance → Freigabe-Arbeitsmodell.
function mapWorkModel(remote) {
    const s = (remote || '').toLowerCase();
    if (/remote/.test(s)) return 'remote';
    if (/hybrid/.test(s)) return 'hybrid';
    if (/vor ?ort|onsite|präsenz/.test(s)) return 'vor_ort';
    return '';
}

// One-Click: aus einer Chance eine vorbefüllte Freigabe (Anschreiben + Token-Link)
// erzeugen und mit der Chance verknüpfen. Idempotent — existiert bereits eine
// gültige Freigabe, wird deren ID zurückgegeben (kein Duplikat).
export function createShareFromOpportunity(oppId) {
    const db = getContentDb();
    const opp = getOpportunity(oppId);
    if (!opp) return null;

    // Bereits verknüpft und Freigabe existiert noch → wiederverwenden.
    if (opp.share_id) {
        const exists = db.prepare('SELECT id FROM shares WHERE id = ?').get(opp.share_id);
        if (exists) return { id: opp.share_id, existing: true };
    }

    const company = db.prepare('SELECT * FROM radar_companies WHERE id = ?').get(opp.company_id) || {};
    const contact = db.prepare("SELECT * FROM radar_contacts WHERE company_id = ? ORDER BY (name != '') DESC, ist_entscheider DESC, id LIMIT 1").get(opp.company_id) || {};

    const firma = company.name || company.domain || '';
    const purpose = opp.typ === 'initiativ' ? 'initiativ' : (opp.pipeline === 'akquise' ? 'sonstiges' : 'bewerbung');
    const title = [opp.titel, firma].filter(Boolean).join(' – ') || `Freigabe – ${firma || 'Unbenannt'}`;

    // Akquise: einen technischen Aufhänger (z. B. EOL-Version) als Gesprächseinstieg
    // vorbefüllen. Bei Bewerbungen bewusst leer — der „Warum ihr"-Satz bleibt persönlich.
    let motivation = '';
    if (opp.pipeline === 'akquise') {
        const hooks = db.prepare("SELECT titel, beschreibung FROM radar_findings WHERE company_id = ? AND verwendbar_als = 'akquise_aufhaenger' ORDER BY CASE schwere WHEN 'hoch' THEN 0 WHEN 'mittel' THEN 1 ELSE 2 END, id DESC LIMIT 3").all(opp.company_id);
        if (hooks.length === 1) {
            motivation = `Beim Blick auf ${firma || 'Ihren Shop'} ist mir aufgefallen: ${hooks[0].beschreibung} Genau hier kann ich mit meiner Shopware-Erfahrung schnell unterstützen.`;
        } else if (hooks.length > 1) {
            const list = hooks.map((ho) => `• ${ho.titel}: ${ho.beschreibung}`).join('\n');
            motivation = `Beim Blick auf ${firma || 'Ihren Shop'} sind mir ein paar Punkte aufgefallen:\n${list}\nGenau hier kann ich mit meiner Shopware-Erfahrung schnell für Verbesserung sorgen.`;
        }
    }

    const { id, token } = createShare(applyShareDefaults({
        title,
        purpose,
        company: firma,
        street: company.strasse || '',
        zip: company.plz || '',
        city: company.ort || '',
        contact: contact.name || '',
        position: opp.titel || '',
        work_model: mapWorkModel(opp.remote_anteil),
        skills: opp.stack_erkannt || '',
        motivation,
        website: company.domain ? `https://${company.domain}` : '',
        email: contact.email || '',
        // Fundort lesbar fürs Anschreiben; der Link selbst steht in job_text_url.
        job_ref: opp.quell_url ? jobRefLabel(opp) : '',
        job_text_url: opp.quell_url || '',
        job_text: opp.beschreibung || '',
        job_text_source: opp.beschreibung ? (opp.ba_refnr ? 'ba' : 'manuell') : '',
        job_text_at: opp.beschreibung ? new Date(opp.updated_at || Date.now()).toISOString().slice(0, 10) : '',
        status: 'offen',
        is_active: 1,
    }));

    db.prepare('UPDATE radar_opportunities SET share_id = ?, updated_at = ? WHERE id = ?').run(id, Date.now(), Number(oppId));
    return { id, token, existing: false };
}

function jobRefLabel(opp) {
    if (opp.ba_refnr || /arbeitsagentur\.de/i.test(opp.quell_url || '')) return 'Ihre Stellenanzeige in der Jobbörse der Bundesagentur für Arbeit';
    if (opp.quelle === 'karriereseite') return 'Ihre Stellenanzeige auf Ihrer Karriereseite';
    return 'Ihre Stellenanzeige';
}

// Zur Freigabe gehörende Radar-Chance + Firma (für den Stellentext-Abruf).
export function getRadarContextForShare(shareId) {
    if (!Number(shareId)) return null;
    return getContentDb().prepare(`
        SELECT o.id AS opp_id, o.titel, o.quell_url, c.domain, c.karriere_url
        FROM radar_opportunities o JOIN radar_companies c ON c.id = o.company_id
        WHERE o.share_id = ? ORDER BY o.id DESC LIMIT 1
    `).get(Number(shareId)) || null;
}

// Stellentext aus der Freigabe in die verknüpfte Radar-Chance zurückschreiben,
// damit er dort erhalten bleibt (auch wenn die Anzeige später offline geht).
export function syncOpportunityJobText(shareId, text) {
    const t = (text || '').trim();
    if (!t || !Number(shareId)) return;
    getContentDb().prepare('UPDATE radar_opportunities SET beschreibung = ?, updated_at = ? WHERE share_id = ? AND beschreibung != ?')
        .run(t.slice(0, 20000), Date.now(), Number(shareId), t.slice(0, 20000));
}

// Status der verknüpften Freigabe auf die Radar-Chance übertragen:
// Absage / keine Rückmeldung → Chance „absage“ (+ Doppelansprache-Sperre aufheben).
// Wird die Freigabe wieder geöffnet, kehrt eine so gesetzte Chance zu „beworben“ zurück.
const SYNC_MARK = 'Freigabe: ';
export function syncOpportunityStatusFromShare(shareId, shareStatus) {
    const db = getContentDb();
    const linked = db.prepare('SELECT id, company_id, status, verworfen_grund FROM radar_opportunities WHERE share_id = ?').all(Number(shareId));
    // Dazu Chancen derselben Firma OHNE eigene Freigabe, die laufend bzw. per Sync abgesagt
    // sind: „beworben“ landet oft auf einer anderen Chance als der verknüpften (Button
    // „beworben“ an der Firma, Initiativ-Chance „Bewerbung“) — sonst bleibt die Firma
    // trotz Absage auf „beworben“ stehen.
    const companyIds = [...new Set(linked.map((o) => o.company_id))];
    const siblings = companyIds.length ? db.prepare(`SELECT id, company_id, status, verworfen_grund FROM radar_opportunities
        WHERE company_id IN (${companyIds.map(() => '?').join(',')}) AND share_id = 0 AND (status IN (${LAUFEND_SQL}) OR (status = 'absage' AND verworfen_grund LIKE '${SYNC_MARK}%'))`).all(...companyIds) : [];
    const opps = [...linked, ...siblings.filter((o) => !linked.some((l) => l.id === o.id))];
    const now = Date.now();
    const changed = [];
    for (const o of opps) {
        if (shareStatus === 'absage' || shareStatus === 'keine_rueckmeldung') {
            if (o.status === 'absage' || o.status === 'verworfen') continue;
            const grund = SYNC_MARK + (shareStatus === 'absage' ? 'Absage' : 'Keine Rückmeldung');
            db.prepare("UPDATE radar_opportunities SET status='absage', verworfen_grund=?, updated_at=? WHERE id=?").run(grund, now, o.id);
            changed.push(o.company_id);
        } else if (o.status === 'absage' && (o.verworfen_grund || '').startsWith(SYNC_MARK)) {
            db.prepare("UPDATE radar_opportunities SET status='beworben', verworfen_grund='', updated_at=? WHERE id=?").run(now, o.id);
            changed.push(o.company_id);
        }
    }
    // Sperre erst aufheben, wenn ALLE Chancen der Firma durch sind.
    if (shareStatus === 'absage' || shareStatus === 'keine_rueckmeldung') [...new Set(changed)].forEach(liftBlocksAfterAbsage);
    return [...new Set(changed)];
}

export function setOpportunityStatus(id, status, grund = '') {
    if (!OPP_STATUS.includes(status)) return;
    // Manuelle Statusänderung übersteuert ein früheres Stellen-Check-Ergebnis.
    getContentDb().prepare("UPDATE radar_opportunities SET status=?, verworfen_grund=?, check_status='', check_info='', updated_at=? WHERE id=?")
        .run(status, grund, Date.now(), Number(id));
}

export function deleteOpportunity(id) {
    getContentDb().prepare('DELETE FROM radar_opportunities WHERE id = ?').run(Number(id));
}

// Alle Chancen (für die Board-/Listenansicht), mit Firmenname.
export function getOpportunities({ pipeline = '', status = '' } = {}) {
    const where = ['1=1'];
    const p = {};
    if (pipeline) { where.push('o.pipeline = @pipeline'); p.pipeline = pipeline; }
    if (status) { where.push('o.status = @status'); p.status = status; }
    return getContentDb().prepare(`
        SELECT o.*, c.name AS firma, c.domain
        FROM radar_opportunities o JOIN radar_companies c ON c.id = o.company_id
        WHERE ${where.join(' AND ')}
        ORDER BY o.score_gesamt DESC, o.updated_at DESC
    `).all(p);
}

// ─── Kontakte ───────────────────────────────────────────────────────────────

export function addContact(data) {
    const now = Date.now();
    const loeschAm = now + 180 * 24 * 60 * 60 * 1000; // DSGVO: 6 Monate Löschfrist als Default
    return getContentDb().prepare(`
        INSERT INTO radar_contacts (company_id, name, rolle, email, telefon, linkedin_url, ist_entscheider,
            quelle, erhoben_am, loeschen_am, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(Number(data.company_id) || 0, (data.name || '').trim(), (data.rolle || '').trim(),
        (data.email || '').trim(), (data.telefon || '').trim(), (data.linkedin_url || '').trim(),
        data.ist_entscheider ? 1 : 0, (data.quelle || 'manuell').trim(), now, loeschAm, now).lastInsertRowid;
}

export function deleteContact(id) {
    getContentDb().prepare('DELETE FROM radar_contacts WHERE id = ?').run(Number(id));
}

// Art. 14 DSGVO: Informationspflicht beim Erstkontakt als erledigt/offen markieren.
export function markArt14Sent(id, sent) {
    getContentDb().prepare('UPDATE radar_contacts SET art14_info_gesendet_am = ? WHERE id = ?')
        .run(sent ? Date.now() : 0, Number(id));
}

// DSGVO-Löschfristen: Kontakte, deren Frist erreicht ist oder in `withinDays` fällt
// (inkl. Firmenname für die Übersicht). Ohne Cron im Projekt = manuelle Sichtliste.
export function getContactsDueForDeletion(withinDays = 14) {
    const grenze = Date.now() + withinDays * 24 * 60 * 60 * 1000;
    return getContentDb().prepare(`
        SELECT k.*, c.name AS company_name, c.domain AS company_domain
        FROM radar_contacts k JOIN radar_companies c ON c.id = k.company_id
        WHERE k.loeschen_am > 0 AND k.loeschen_am <= ?
        ORDER BY k.loeschen_am ASC
    `).all(grenze);
}

// ─── Doppelansprache-Sperre ──────────────────────────────────────────────────

export function isBlocked(companyId, pipeline) {
    const row = getContentDb().prepare(
        'SELECT MAX(gesperrt_bis) AS b FROM radar_outreach_blocks WHERE company_id = ? AND pipeline = ?',
    ).get(Number(companyId), pipeline);
    return !!(row && row.b && row.b > Date.now());
}

// Sperre die JEWEILS ANDERE Pipeline für 6 Monate (Bewerbung ↔ Akquise).
export function addOutreachBlock(companyId, ownPipeline, grund = '') {
    const other = ownPipeline === 'akquise' ? 'bewerbung' : 'akquise';
    const bis = Date.now() + BLOCK_MONTHS * 30 * 24 * 60 * 60 * 1000;
    getContentDb().prepare(
        'INSERT INTO radar_outreach_blocks (company_id, pipeline, grund, gesperrt_bis, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(Number(companyId), other, grund || `Kontakt via ${ownPipeline}`, bis, Date.now());
}

// Nach einer Absage: Läuft bei der Firma kein anderer Prozess mehr, wird die
// Doppelansprache-Sperre aufgehoben (Datensatz bleibt, nur abgelaufen). Die
// Detailseite weist auf die Absage hin — erneute Ansprache bleibt bewusste Entscheidung.
export function liftBlocksAfterAbsage(companyId) {
    const db = getContentDb();
    const cid = Number(companyId);
    const laufend = db.prepare(`SELECT COUNT(*) n FROM radar_opportunities WHERE company_id = ? AND status IN (${LAUFEND_SQL})`).get(cid).n;
    if (laufend) return 0;
    const now = Date.now();
    return db.prepare("UPDATE radar_outreach_blocks SET gesperrt_bis = ?, grund = grund || ' · nach Absage aufgehoben' WHERE company_id = ? AND gesperrt_bis > ?")
        .run(now, cid, now).changes;
}

// ─── Fingerprint speichern (Phase 2) ─────────────────────────────────────────

export function getCompanyByDomain(domain) {
    return getContentDb().prepare('SELECT * FROM radar_companies WHERE domain = ?').get(normalizeDomain(domain)) || null;
}

// Letzter Scan, mit Handkorrektur der Plattform überlagert ({ raw: true } = nur Scan).
export function getLatestSnapshot(companyId, { raw = false } = {}) {
    const db = getContentDb();
    const snap = db.prepare('SELECT * FROM radar_tech_snapshots WHERE company_id = ? ORDER BY erhoben_am DESC, id DESC LIMIT 1').get(Number(companyId)) || null;
    if (raw) return snap;
    return withPlatformOverride(db.prepare('SELECT plattform_manuell, version_manuell, frontend_manuell, theme_manuell FROM radar_companies WHERE id = ?').get(Number(companyId)), snap);
}

export function getFindings(companyId) {
    return getContentDb().prepare('SELECT * FROM radar_findings WHERE company_id = ? ORDER BY id DESC').all(Number(companyId));
}

// Gemeinsame Persistenz-Helfer (von saveFingerprint, Import und Re-Scan genutzt).
function insertSnapshot(db, companyId, s, now) {
    db.prepare(`INSERT INTO radar_tech_snapshots
        (company_id, erhoben_am, plattform, plattform_confidence, version, version_eol, frontend,
         theme_typ, agentur_credit, eigene_namespaces, server_header, security_header, belege)
        VALUES (@company_id, @now, @plattform, @conf, @version, @eol, @frontend, @theme, @credit, @ns, @server, @sec, @belege)`)
        .run({
            company_id: companyId, now, plattform: s.plattform || 'unbekannt', conf: s.plattform_confidence || 0,
            version: s.version || '', eol: s.version_eol ? 1 : 0, frontend: s.frontend || 'unklar',
            theme: s.theme_typ || '', credit: s.agentur_credit || '', ns: s.eigene_namespaces || '',
            server: s.server_header || '', sec: s.security_header || '', belege: s.belege || '',
        });
    return db.prepare('SELECT last_insert_rowid() AS id').get().id;
}
function replaceAutoFindings(db, companyId, snapshotId, findings, now) {
    db.prepare('DELETE FROM radar_findings WHERE company_id = ? AND quelle = ?').run(companyId, 'automatisch');
    const insF = db.prepare(`INSERT INTO radar_findings (company_id, snapshot_id, typ, schwere, titel, beschreibung, beleg_url, verwendbar_als, quelle, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'automatisch', ?)`);
    for (const f of (findings || [])) insF.run(companyId, snapshotId, f.typ, f.schwere, f.titel, f.beschreibung, f.beleg_url || '', f.verwendbar_als || 'gespraechsthema', now);
}

// Speichert ein Fingerprint-Ergebnis. `typ` = Nutzerwahl (inhouse_shop|agentur).
// Firma wird per Domain upgesertet; Snapshot + Findings werden versioniert
// hinzugefügt (alte Findings der Firma ersetzt).
// Ein Scan ersetzt einen verdächtigen Namen (Seitentitel, Slogan, „Wartungsarbeiten“)
// durch einen besseren — aber nie durch die bloße Domain und nie einen unauffälligen.
function replaceSuspiciousName(db, company, scanned) {
    const next = (scanned?.name || '').trim();
    if (!next || scanned.name_source === 'Domain') return;
    if (company.name && !isSuspiciousName(company.name, company.domain)) return;
    if (isSuspiciousName(next, company.domain)) return;
    db.prepare('UPDATE radar_companies SET name=?, updated_at=? WHERE id=?').run(next.slice(0, 120), Date.now(), company.id);
    company.name = next;
}

// Prüfseite „Firmennamen“: verdächtige Namen mit Grund und Vorschlag aus vorhandenen
// Daten (Firmenname aus dem Impressum, sonst Domain). Archivierte Firmen ausgenommen,
// ebenso Firmen ohne Website — deren Namen stammen aus dem BA-Register, nicht aus Seitentiteln.
export function getSuspiciousCompanyNames() {
    return getContentDb().prepare("SELECT id, name, domain, rechtsform, plz, ort, quelle, archiviert FROM radar_companies WHERE archiviert = 0 AND (domain != '' OR name = '') ORDER BY id DESC").all()
        .map((c) => ({ ...c, issue: nameIssue(c.name, c.domain) }))
        .filter((c) => c.issue)
        .map((c) => {
            const legal = cleanLegalName(c.rechtsform);
            const suggestion = legal && !isSuspiciousName(legal, c.domain) ? { name: legal, source: 'Impressum' }
                : c.domain ? { name: c.domain, source: 'Domain' } : { name: '', source: '' };
            return { ...c, suggestion };
        });
}

export function countSuspiciousCompanyNames() {
    return getSuspiciousCompanyNames().length;
}

// Namen setzen (Prüfseite). Leere Werte werden ignoriert.
export function renameCompanies(entries) {
    const db = getContentDb();
    const upd = db.prepare('UPDATE radar_companies SET name=?, updated_at=? WHERE id=?');
    let changed = 0;
    db.transaction(() => {
        for (const { id, name } of entries || []) {
            const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            if (!n || !Number(id)) continue;
            changed += upd.run(n, Date.now(), Number(id)).changes;
        }
    })();
    return changed;
}

export function saveFingerprint(result, typ) {
    const db = getContentDb();
    const now = Date.now();
    const r = result;
    const companyType = COMPANY_TYPES.includes(typ) ? typ : 'unbekannt';

    const save = db.transaction(() => {
        let company = getCompanyByDomain(r.company.domain);
        if (company) {
            replaceSuspiciousName(db, company, r.company);
            // Auto-Felder ergänzen, ohne manuelle Angaben zu überschreiben.
            db.prepare(`UPDATE radar_companies SET
                name = CASE WHEN name='' THEN @name ELSE name END,
                rechtsform = CASE WHEN rechtsform='' THEN @rechtsform ELSE rechtsform END,
                handelsregister = CASE WHEN handelsregister='' THEN @handelsregister ELSE handelsregister END,
                ust_id = CASE WHEN ust_id='' THEN @ust_id ELSE ust_id END,
                geschaeftsfuehrer = CASE WHEN geschaeftsfuehrer='' THEN @geschaeftsfuehrer ELSE geschaeftsfuehrer END,
                plz = CASE WHEN plz='' THEN @plz ELSE plz END,
                ort = CASE WHEN ort='' THEN @ort ELSE ort END,
                typ = @typ, inhouse_team = @inhouse_team,
                karriere_url = CASE WHEN karriere_url='' OR @karriere_explicit = 1 THEN @karriere_url ELSE karriere_url END,
                linkedin_url = CASE WHEN linkedin_url='' THEN @linkedin_url ELSE linkedin_url END,
                github_org = CASE WHEN github_org='' THEN @github_org ELSE github_org END,
                updated_at=@now WHERE id=@id`).run({
                karriere_explicit: r.company.karriere_explicit ? 1 : 0,
                id: company.id, name: r.company.name || '', rechtsform: r.company.rechtsform || '',
                handelsregister: r.company.handelsregister || '', ust_id: r.company.ust_id || '', geschaeftsfuehrer: r.company.geschaeftsfuehrer || '',
                plz: r.company.plz || '', ort: r.company.ort || '', typ: companyType,
                inhouse_team: r.company.inhouse_team || 'unklar', karriere_url: r.company.karriere_url || '',
                linkedin_url: r.company.linkedin_url || '', github_org: r.company.github_org || '', now,
            });
        } else {
            const id = createCompany({ ...r.company, typ: companyType, aktiv: 1 });
            company = { id };
        }

        const snapId = insertSnapshot(db, company.id, r.snapshot, now);
        replaceAutoFindings(db, company.id, snapId, r.findings, now);

        if (r.contact && r.contact.email) {
            const exists = db.prepare('SELECT 1 FROM radar_contacts WHERE company_id = ? AND email = ?').get(company.id, r.contact.email);
            if (!exists) addContact({ company_id: company.id, email: r.contact.email, quelle: 'impressum' });
        }
        updateLeadScore(db, company.id);
        return company.id;
    });
    return save();
}

// ─── Scoring (regelbasiert, hinter stabiler Schnittstelle) ───────────────────
// Später austauschbar/ergänzbar durch ein LLM-API: gleiche Rückgabe-Struktur
// { score_gesamt, teilscores, begruendung }.

const MY_STACK = ['shopware', 'shopware 6', 'php', 'symfony', 'twig', 'javascript', 'typescript', 'react', 'next', 'next.js', 'vue', 'node', 'docker'];

export function scoreOpportunity(opp, company) {
    const stack = csv(opp.stack_erkannt).map((s) => s.toLowerCase());
    const treffer = stack.filter((s) => MY_STACK.some((m) => s.includes(m) || m.includes(s)));
    const luecken = stack.filter((s) => !treffer.includes(s));

    const fachlich = stack.length ? Math.round((treffer.length / stack.length) * 100) : (/shopware/i.test(company?.themengebiete || '') ? 60 : 40);
    const remote = /remote|hybrid/i.test(opp.remote_anteil || '') ? 100 : (opp.remote_anteil ? 40 : 50);
    const stundenNum = parseInt(opp.stunden_woche, 10) || 0;
    const stunden = stundenNum ? (stundenNum >= 20 && stundenNum <= 32 ? 100 : (stundenNum <= 40 ? 60 : 30)) : 50;
    const branche = /shopware|e-?commerce|shop/i.test(`${company?.themengebiete} ${opp.titel}`) ? 90 : 50;
    const entfernung = company?.distanz_km ? (company.distanz_km <= 80 ? 100 : company.distanz_km <= 150 ? 60 : 30) : 50;

    const teilscores = { fachlich, remote, stunden, branche, entfernung };
    const score_gesamt = Math.round((fachlich * 0.35 + branche * 0.25 + remote * 0.2 + stunden * 0.1 + entfernung * 0.1));
    const begruendung = `Stack-Passung ${fachlich}%${treffer.length ? ` (u. a. ${treffer.slice(0, 3).join(', ')})` : ''}; ${remote >= 100 ? 'remote/hybrid möglich' : 'Remote unklar'}; ${entfernung >= 60 ? 'pendelbar' : 'weit entfernt'}.`;

    return { score_gesamt, teilscores, treffer, luecken, begruendung };
}

// Score in die DB schreiben (nach Anlage/Änderung einer Chance aufrufbar).
export function rescoreOpportunity(id) {
    const db = getContentDb();
    const o = db.prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(Number(id));
    if (!o) return;
    const c = db.prepare('SELECT * FROM radar_companies WHERE id = ?').get(o.company_id);
    const r = scoreOpportunity(o, c);
    db.prepare('UPDATE radar_opportunities SET score_gesamt=?, teilscores=?, match_treffer=?, match_luecken=?, begruendung=?, updated_at=? WHERE id=?')
        .run(r.score_gesamt, JSON.stringify(r.teilscores), r.treffer.join(', '), r.luecken.join(', '), r.begruendung, Date.now(), Number(id));
}

// ─── Lead-Priorisierung („lohnt sich") ───────────────────────────────────────
// Firmen-Ebene, unabhängig vom Chancen-Scoring: wen zuerst angehen? SW5/EOL =
// größter Migrations-Aufhänger; Tech-Spend = Investitionsbereitschaft; Umsatz =
// Größe/Budget. Zahlen sind externe Schätzungen → nur grob, als Tier.
export function scoreCompanyLead(company, snapshot, hasContact = false) {
    const plat = (snapshot?.plattform || '').toLowerCase();
    const spend = Number(company?.tech_spend_est) || 0;
    const rev = Number(company?.umsatz_est) || 0;
    let score = 0; const g = [];
    if (plat === 'shopware5') { score += 40; g.push('SW5/EOL – Migrationschance'); }
    else if (plat === 'shopware6') { score += 25; g.push('Shopware 6'); }
    else if (plat.startsWith('shopware')) { score += 20; g.push('Shopware'); }
    else if (plat && plat !== 'unbekannt') { score += 5; g.push(`Fremdsystem (${plat})`); }
    else { score += 10; }
    if (spend >= 8000) { score += 25; g.push('hoher Tech-Spend'); }
    else if (spend >= 3000) { score += 15; g.push('mittlerer Tech-Spend'); }
    else if (spend > 0) { score += 8; }
    if (rev >= 50000) { score += 20; g.push('großer Shop'); }
    else if (rev >= 10000) { score += 12; }
    else if (rev > 0) { score += 6; }
    if (hasContact) { score += 8; g.push('Kontakt vorhanden'); }
    if (rev === 0 && spend < 1000) { score -= 15; g.push('Karteileiche-Verdacht'); }
    score = Math.max(0, Math.min(100, score));
    return { score, grund: g.join(' · ') };
}

// Prio je Firma neu berechnen und speichern (nach Import/Scan/Re-Scan).
function updateLeadScore(db, companyId) {
    const c = db.prepare('SELECT * FROM radar_companies WHERE id = ?').get(companyId);
    if (!c) return;
    const snap = db.prepare('SELECT * FROM radar_tech_snapshots WHERE company_id = ? ORDER BY erhoben_am DESC, id DESC LIMIT 1').get(companyId);
    const contactCount = db.prepare('SELECT COUNT(*) n FROM radar_contacts WHERE company_id = ?').get(companyId).n;
    let { score, grund } = scoreCompanyLead(c, withPlatformOverride(c, snap), contactCount > 0);
    if (!c.aktiv || (c.verworfen_grund || '').trim()) { score = 0; grund = c.verworfen_grund || 'inaktiv'; }
    db.prepare('UPDATE radar_companies SET prio_score = ?, prio_grund = ? WHERE id = ?').run(score, grund, companyId);
}

// ─── BuiltWith-CSV-Import ─────────────────────────────────────────────────────
// RFC-4180-toleranter Parser (gequotete Felder, „" als Escape, BOM, CRLF).
function parseCsv(text) {
    const s = (text || '').replace(/^﻿/, '');
    const rows = []; let row = []; let field = ''; let inQ = false; let i = 0;
    while (i < s.length) {
        const ch = s[i];
        if (inQ) {
            if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i += 2; continue; } inQ = false; i++; continue; }
            field += ch; i++; continue;
        }
        if (ch === '"') { inQ = true; i++; continue; }
        if (ch === ',') { row.push(field); field = ''; i++; continue; }
        if (ch === '\r') { i++; continue; }
        if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
        field += ch; i++;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows;
}

export function parseBuiltWithCsv(text) {
    const rows = parseCsv(text).filter((r) => r.some((c) => (c || '').trim()));
    if (rows.length < 2) return [];
    const header = rows[0].map((h) => (h || '').trim());
    return rows.slice(1).map((cells) => {
        const o = {}; header.forEach((h, i) => { o[h] = (cells[i] || '').trim(); }); return o;
    });
}

const moneyToInt = (s) => { const n = parseInt((s || '').replace(/[^0-9]/g, ''), 10); return Number.isFinite(n) ? n : 0; };

function mapBuiltWith(o) {
    const domain = normalizeDomain(o['Root Domain'] || o['Primary Domain'] || '');
    const ecom = (o['eCommerce Platform'] || '').toLowerCase();
    const hasShopify = /shopify/.test(ecom);
    let plattform = 'unbekannt'; let version = ''; let eol = 0;
    if (/shopware 6/.test(ecom)) { plattform = 'shopware6'; version = '6'; }
    else if (/shopware 5/.test(ecom)) { plattform = 'shopware5'; version = '5'; eol = 1; }
    else if (/shopware/.test(ecom)) { plattform = 'shopware'; }
    // Stadt-Feld ist teils Impressum-Schrott (€, „:", lange Strings) → verwerfen.
    const cityRaw = (o['City'] || '').trim();
    const ort = (/[€:]|\d{3,}/.test(cityRaw) || cityRaw.length > 40) ? '' : cityRaw;
    const email = ((o['Emails'] || '').split(/[;,\s]+/).find((x) => /@/.test(x)) || '').trim();
    const phone = ((o['Telephones'] || '').split(/[;]+/)[0] || '').trim();
    const vert = (o['Vertical'] || '').trim();
    const themen = [vert && vert !== 'Unknown' ? vert : '', o['Payment Platforms'] ? `Payment: ${o['Payment Platforms']}` : '']
        .filter(Boolean).join(' · ');
    return {
        domain, name: (o['Company'] || '').trim(), ort, plz: (o['Zip'] || '').trim(), region: (o['State'] || '').trim(),
        linkedin_url: (o['LinkedIn'] || '').trim(), themengebiete: themen,
        umsatz_est: moneyToInt(o['Sales Revenue']), tech_spend_est: moneyToInt(o['Technology Spend']),
        extern_gesehen: (o['Last Found'] || '').trim(), email, phone,
        plattform, version, eol, hasShopify, ecomRaw: (o['eCommerce Platform'] || '').trim(),
    };
}

// Import einer BuiltWith-CSV: legt/aktualisiert Firmen (dedupe per Domain), setzt
// externe Kennzahlen, einen extern belegten Tech-Snapshot (+ EOL-/Shopify-Finding)
// und den Kontakt; berechnet je Firma die Lead-Prio. Kein Crawling.
export function importBuiltWith(rows) {
    const db = getContentDb();
    const now = Date.now();
    let created = 0; let updated = 0; let skipped = 0; let archived = 0; let contactsAdded = 0; let sw5 = 0; let sw6 = 0; let shopify = 0;
    const run = db.transaction(() => {
        for (const raw of rows) {
            const m = mapBuiltWith(raw);
            if (!m.domain) { skipped += 1; continue; }
            let company = getCompanyByDomain(m.domain);
            if (company && company.archiviert) { archived += 1; continue; } // weggelegt → nicht wieder reinholen
            if (company) {
                db.prepare(`UPDATE radar_companies SET
                    name = CASE WHEN name='' THEN @name ELSE name END,
                    plz = CASE WHEN plz='' THEN @plz ELSE plz END,
                    ort = CASE WHEN ort='' THEN @ort ELSE ort END,
                    region = CASE WHEN region='' THEN @region ELSE region END,
                    linkedin_url = CASE WHEN linkedin_url='' THEN @linkedin ELSE linkedin_url END,
                    themengebiete = CASE WHEN themengebiete='' THEN @themen ELSE themengebiete END,
                    umsatz_est=@umsatz, tech_spend_est=@spend, extern_gesehen=@seen,
                    quelle = CASE WHEN quelle='manuell' THEN 'builtwith' ELSE quelle END,
                    updated_at=@now WHERE id=@id`).run({
                    id: company.id, name: m.name, plz: m.plz, ort: m.ort, region: m.region, linkedin: m.linkedin_url,
                    themen: m.themengebiete, umsatz: m.umsatz_est, spend: m.tech_spend_est, seen: m.extern_gesehen, now,
                });
                updated += 1;
            } else {
                const id = createCompany({
                    domain: m.domain, name: m.name, plz: m.plz, ort: m.ort, region: m.region,
                    linkedin_url: m.linkedin_url, themengebiete: m.themengebiete, typ: 'inhouse_shop', aktiv: 1,
                });
                db.prepare('UPDATE radar_companies SET quelle=?, umsatz_est=?, tech_spend_est=?, extern_gesehen=? WHERE id=?')
                    .run('builtwith', m.umsatz_est, m.tech_spend_est, m.extern_gesehen, id);
                company = { id };
                created += 1;
            }
            const belege = JSON.stringify([{ signal: 'BuiltWith-Import', beleg: m.ecomRaw }]);
            const snapId = insertSnapshot(db, company.id, {
                plattform: m.plattform, plattform_confidence: 0.4, version: m.version, version_eol: m.eol,
                frontend: 'unklar', belege,
            }, now);
            const findings = [];
            if (m.eol) findings.push({ typ: 'eol_version', schwere: 'hoch', titel: 'Shopware 5 (EOL)', beschreibung: 'Laut Datenquelle Shopware 5 — ohne Sicherheitsupdates. Migrations-Aufhänger; per Re-Scan live verifizieren.', beleg_url: `https://${m.domain}`, verwendbar_als: 'akquise_aufhaenger' });
            if (m.hasShopify) findings.push({ typ: 'plattformwechsel', schwere: 'mittel', titel: 'Shopify im Tech-Stack', beschreibung: 'Datenquelle sieht auch Shopify — evtl. von Shopware weg-migriert. Live-Plattform per Re-Scan prüfen.', beleg_url: `https://${m.domain}`, verwendbar_als: 'intern_nur' });
            replaceAutoFindings(db, company.id, snapId, findings, now);
            if (m.eol) sw5 += 1;
            if (m.plattform === 'shopware6') sw6 += 1;
            if (m.hasShopify) shopify += 1;
            if (m.email) {
                const exists = db.prepare('SELECT 1 FROM radar_contacts WHERE company_id = ? AND email = ?').get(company.id, m.email);
                if (!exists) { addContact({ company_id: company.id, email: m.email, telefon: m.phone, quelle: 'builtwith' }); contactsAdded += 1; }
            }
            updateLeadScore(db, company.id);
        }
    });
    run();
    return { created, updated, skipped, archived, contactsAdded, sw5, sw6, shopify, total: created + updated };
}

// ─── Discovery-Treffer speichern (Common Crawl u. Ä.) ────────────────────────
// Legt/aktualisiert eine Firma (dedupe per Domain), schreibt einen quellenbelegten
// Snapshot + Findings und berechnet die Lead-Prio. Kein Live-Request nötig.
export function saveDiscovery(domain, snapshot, findings = [], source = 'commoncrawl') {
    const dom = normalizeDomain(domain);
    if (!dom) return null;
    const db = getContentDb();
    const now = Date.now();
    return db.transaction(() => {
        let company = getCompanyByDomain(dom);
        if (company && company.archiviert) return null; // weggelegt → nicht wieder reinholen
        let id;
        if (company) {
            id = company.id;
            db.prepare("UPDATE radar_companies SET quelle = CASE WHEN quelle='manuell' THEN ? ELSE quelle END, updated_at=? WHERE id=?").run(source, now, id);
        } else {
            id = createCompany({ domain: dom, typ: 'inhouse_shop', aktiv: 1 });
            db.prepare('UPDATE radar_companies SET quelle=? WHERE id=?').run(source, id);
        }
        const snapId = insertSnapshot(db, id, {
            plattform: snapshot.plattform, plattform_confidence: snapshot.plattform_confidence || 0.6,
            version: snapshot.version || '', version_eol: snapshot.version_eol || 0,
            frontend: snapshot.frontend || 'unklar', belege: snapshot.belege || '',
        }, now);
        replaceAutoFindings(db, id, snapId, findings, now);
        updateLeadScore(db, id);
        return id;
    })();
}

// ─── Domain-/URL-Listen-Import (z. B. PublicWWW-Marker-Export) ────────────────
// Infrastruktur-/Chrome-Domains, die beim Copy-Paste einer Ergebnisseite als
// Rauschen mitkommen und nie ein Ziel-Shop sind → rausfiltern.
const DOMAIN_DENY = new Set([
    'publicwww.com', 'w3.org', 'schema.org', 'google.com', 'googleapis.com', 'gstatic.com',
    'googletagmanager.com', 'google-analytics.com', 'cloudflare.com', 'jsdelivr.net', 'unpkg.com',
    'cdnjs.com', 'jquery.com', 'bootstrapcdn.com', 'gravatar.com', 'gmpg.org',
]);

// Robust: extrahiert Domain-Token aus beliebigem Text (CSV/Zeilen/Paste), egal ob
// volle URLs, mit Header oder Kommas. Normalisiert, filtert Infrastruktur, dedupe.
export function parseDomainList(text) {
    const out = [];
    for (const tok of (text || '').split(/[\s,;"'<>()[\]]+/)) {
        const dom = normalizeDomain(tok);
        if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(dom)) continue;
        if (DOMAIN_DENY.has(dom) || [...DOMAIN_DENY].some((d) => dom.endsWith(`.${d}`))) continue;
        out.push(dom);
    }
    return [...new Set(out)];
}

// Legt aus einer Domainliste Firmen an (dedupe per Domain). Optionaler Plattform-
// Hinweis (aus dem gesuchten Marker: SW6 = /bundles/storefront/, SW5 = engine/
// Shopware) → schwacher Snapshot (Confidence 0.3), den der Re-Scan verifiziert.
export function importDomainList(domains, { plattformHint = '', source = 'liste', typ = 'inhouse_shop' } = {}) {
    const db = getContentDb();
    const now = Date.now();
    const plat = ['shopware6', 'shopware5', 'shopify'].includes(plattformHint) ? plattformHint : '';
    const compTyp = COMPANY_TYPES.includes(typ) ? typ : 'inhouse_shop';
    let created = 0; let updated = 0; let skipped = 0; let archived = 0;
    const seen = new Set();
    const run = db.transaction(() => {
        for (const raw of domains) {
            const dom = normalizeDomain(raw);
            if (!dom || seen.has(dom)) { skipped += 1; continue; }
            seen.add(dom);
            const before = getCompanyByDomain(dom);
            if (before && before.archiviert) { archived += 1; continue; } // weggelegt → nicht wieder reinholen
            let id;
            if (before) {
                id = before.id;
                db.prepare("UPDATE radar_companies SET quelle = CASE WHEN quelle='manuell' THEN ? ELSE quelle END, updated_at=? WHERE id=?").run(source, now, id);
                updated += 1;
            } else {
                id = createCompany({ domain: dom, typ: compTyp, aktiv: 1 });
                db.prepare('UPDATE radar_companies SET quelle=? WHERE id=?').run(source, id);
                created += 1;
            }
            if (plat) {
                const belege = JSON.stringify([{ signal: 'Marker-Liste', beleg: source }]);
                const snapId = insertSnapshot(db, id, {
                    plattform: plat, plattform_confidence: 0.3,
                    version: plat === 'shopware6' ? '6' : plat === 'shopware5' ? '5' : '',
                    version_eol: plat === 'shopware5' ? 1 : 0, frontend: 'unklar', belege,
                }, now);
                const findings = plat === 'shopware5'
                    ? [{ typ: 'eol_version', schwere: 'hoch', titel: 'Shopware 5 (EOL)', beschreibung: 'Aus Marker-Liste als Shopware 5 gelistet — per Re-Scan live verifizieren; Migrations-Aufhänger.', beleg_url: `https://${dom}`, verwendbar_als: 'akquise_aufhaenger' }]
                    : [];
                replaceAutoFindings(db, id, snapId, findings, now);
            }
            updateLeadScore(db, id);
        }
    });
    run();
    return { created, updated, skipped, archived, total: created + updated };
}

// ─── Stellenanzeigen importieren (Bundesagentur u. Ä.) ───────────────────────

// Job-Anzeigen → Arbeitgeber-Firma (dedupe per Name; Inhouse-Team=ja → Eignung
// „Bewerbung") + Job-Chance (dedupe per Quell-URL). Ein Arbeitgeber, der einen
// Shopware-Dev sucht, ist ein Bewerbungsziel.
// filter: Relevanzfilter wie beim Karriereseiten-Import — die BA-Suche liefert auch
// Servicekräfte, Hausmeister usw.; nicht relevante Anzeigen legen keine Firma an.
export function importJobPostings(jobs, { quelle = 'bundesagentur', filter = true } = {}) {
    const db = getContentDb();
    const now = Date.now();
    let newCompanies = 0; let newOpps = 0; let skipped = 0; let archived = 0; let reactivated = 0; let irrelevant = 0;
    const seenComp = new Map();
    const idx = buildOppIndex(db);
    const run = db.transaction(() => {
        for (const jb of (jobs || [])) {
            if (!jb.titel || !jb.firma) { skipped += 1; continue; }
            if (filter && !isRelevantJob(jb.titel)) { irrelevant += 1; continue; }
            // Gleiche Anzeige schon bekannt (BA-Referenz/Link, auch bei einer Firmen-Dublette)?
            const known = matchOpp(idx, { companyId: 0, titel: '', url: jb.url || '', refnr: jb.referenznummer || '' });
            if (known) {
                if (absorbIntoOpp(db, idx, known, { url: jb.url || '', refnr: jb.referenznummer || '', veroeffentlicht: jb.veroeffentlicht }) === 'reactivated') reactivated += 1;
                else skipped += 1;
                continue;
            }
            const key = companyKey(jb.firma) || jb.firma.trim().toLowerCase();
            let companyId = seenComp.get(key);
            if (!companyId) {
                const ex = findCompanyByName(jb.firma, jb.plz);
                if (ex && ex.archiviert) { archived += 1; continue; }
                if (ex) {
                    companyId = ex.id;
                    db.prepare("UPDATE radar_companies SET plz=CASE WHEN plz='' THEN @plz ELSE plz END, ort=CASE WHEN ort='' THEN @ort ELSE ort END, region=CASE WHEN region='' THEN @region ELSE region END, inhouse_team=CASE WHEN inhouse_team='unklar' THEN 'ja' ELSE inhouse_team END, updated_at=@now WHERE id=@id")
                        .run({ plz: jb.plz, ort: jb.ort, region: jb.region, now, id: companyId });
                } else {
                    companyId = createCompany({ name: jb.firma, plz: jb.plz, ort: jb.ort, region: jb.region, typ: 'unbekannt', inhouse_team: 'ja', aktiv: 1 });
                    db.prepare('UPDATE radar_companies SET quelle=? WHERE id=?').run(quelle, companyId);
                    newCompanies += 1;
                }
                seenComp.set(key, companyId);
            }
            const url = jb.url || '';
            // Dieselbe Stelle über ein anderes Jobportal (gleicher Titel bei derselben Firma)?
            const sameJob = matchOpp(idx, { companyId, titel: jb.titel, url, refnr: jb.referenznummer || '' });
            if (sameJob) {
                if (absorbIntoOpp(db, idx, sameJob, { url, refnr: jb.referenznummer || '', veroeffentlicht: jb.veroeffentlicht }) === 'reactivated') reactivated += 1;
                else skipped += 1;
                continue;
            }
            const c = db.prepare('SELECT typ FROM radar_companies WHERE id=?').get(companyId);
            const oppTyp = c && c.typ === 'agentur' ? 'job_agentur' : 'job_inhouse';
            const oppId = createOpportunity({ company_id: companyId, typ: oppTyp, titel: jb.titel, quell_url: url, quelle, standort: jb.ort, veroeffentlicht_am: jb.veroeffentlicht });
            if (jb.referenznummer) db.prepare('UPDATE radar_opportunities SET ba_refnr=? WHERE id=?').run(jb.referenznummer, oppId);
            indexOpp(idx, { id: oppId, company_id: companyId, typ: oppTyp, titel: jb.titel, quell_url: url, ba_refnr: jb.referenznummer || '', status: 'neu', verworfen_grund: '', check_status: '', weitere_quellen: '' });
            rescoreOpportunity(oppId);
            updateLeadScore(db, companyId);
            newOpps += 1;
        }
    });
    run();
    return { newCompanies, newOpps, skipped, archived, reactivated, irrelevant };
}

// ─── Stellen-Check (ausgeschriebene Stellen noch online?) ─────────────────────
// Geprüft werden nur Chancen VOR der Bewerbung (OFFEN_STATUS) mit Beleg-Link —
// laufende Bewerbungen, Absagen und Initiativ-Chancen bleiben unangetastet.
const STELLEN_CHECK_COND = `o.status IN (${OFFEN_SQL}) AND o.typ != 'initiativ' AND (o.ba_refnr != '' OR o.quell_url != '')`;
const STELLEN_CHECK_INTERVAL_MS = 20 * 60 * 60 * 1000; // höchstens ~1× pro Tag je Firma

export function getCompaniesForStellenCheck({ limit = 5, companyId = 0 } = {}) {
    const db = getContentDb();
    if (companyId) {
        return db.prepare(`SELECT id, name, domain, karriere_url FROM radar_companies c WHERE c.id = ? AND EXISTS (SELECT 1 FROM radar_opportunities o WHERE o.company_id = c.id AND ${STELLEN_CHECK_COND})`).all(Number(companyId));
    }
    return db.prepare(`
        SELECT id, name, domain, karriere_url FROM radar_companies c
        WHERE c.archiviert = 0 AND c.last_stellen_check < ?
          AND EXISTS (SELECT 1 FROM radar_opportunities o WHERE o.company_id = c.id AND ${STELLEN_CHECK_COND})
        ORDER BY c.last_stellen_check ASC, c.id ASC LIMIT ?
    `).all(Date.now() - STELLEN_CHECK_INTERVAL_MS, Math.max(1, Number(limit) || 5));
}

export function countCompaniesForStellenCheck() {
    return getContentDb().prepare(`
        SELECT COUNT(*) n FROM radar_companies c
        WHERE c.archiviert = 0 AND c.last_stellen_check < ?
          AND EXISTS (SELECT 1 FROM radar_opportunities o WHERE o.company_id = c.id AND ${STELLEN_CHECK_COND})
    `).get(Date.now() - STELLEN_CHECK_INTERVAL_MS).n;
}

export function getStellenCheckOpps(companyId) {
    return getContentDb().prepare(`SELECT id, titel, quelle, quell_url, ba_refnr FROM radar_opportunities o WHERE o.company_id = ? AND ${STELLEN_CHECK_COND}`).all(Number(companyId));
}

/**
 * Ergebnisse des Stellen-Checks einer Firma speichern.
 * results: [{ id, state: 'online'|'offline'|'unklar', info }]
 * Offline-Stellen werden verworfen (mit Begründung, reversibel über den Status).
 * Mit archiveEmpty=true wird die Firma archiviert, wenn danach keine offene oder
 * laufende Chance mehr übrig ist — außer sie steht auf der Merkliste.
 */
export function applyStellenCheck(companyId, results, { archiveEmpty = true } = {}) {
    const db = getContentDb();
    const now = Date.now();
    const cid = Number(companyId);
    const datum = new Date(now).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });
    let offline = 0;
    let archived = false;
    const run = db.transaction(() => {
        for (const r of (results || [])) {
            const info = (r.info || '').slice(0, 300);
            if (r.state === 'offline') {
                offline += 1;
                db.prepare(`UPDATE radar_opportunities SET check_at=@now, check_status='offline', check_info=@info,
                    status='verworfen', verworfen_grund=@grund, updated_at=@now WHERE id=@id AND status IN (${OFFEN_SQL})`)
                    .run({ now, info, grund: `Stelle nicht mehr ausgeschrieben (Stellen-Check ${datum})`, id: Number(r.id) });
            } else {
                db.prepare('UPDATE radar_opportunities SET check_at=@now, check_status=@state, check_info=@info WHERE id=@id')
                    .run({ now, state: r.state === 'online' ? 'online' : 'unklar', info, id: Number(r.id) });
            }
        }
        db.prepare('UPDATE radar_companies SET last_stellen_check=? WHERE id=?').run(now, cid);

        if (offline && archiveEmpty) {
            const c = db.prepare('SELECT merk, archiviert FROM radar_companies WHERE id=?').get(cid);
            const remaining = db.prepare(`SELECT COUNT(*) n FROM radar_opportunities WHERE company_id=? AND status IN (${OFFEN_SQL}, ${LAUFEND_SQL})`).get(cid).n;
            if (c && !c.merk && !c.archiviert && remaining === 0) {
                db.prepare('UPDATE radar_companies SET archiviert=1, archiviert_am=@now, aktiv=0, prio_score=0, prio_grund=@g, updated_at=@now WHERE id=@id')
                    .run({ now, g: `archiviert · Stellen nicht mehr ausgeschrieben (Stellen-Check ${datum})`, id: cid });
                archived = true;
            }
        }
    });
    run();
    return { offline, archived };
}

// ─── Batch-Re-Scan ───────────────────────────────────────────────────────────
export function getCompaniesToRescan({ limit = 5, mode = 'unscanned' } = {}) {
    const db = getContentDb();
    const where = ["domain != ''", 'archiviert = 0'];
    if (mode === 'unscanned') where.push('last_scan = 0');
    return db.prepare(`SELECT id, domain FROM radar_companies WHERE ${where.join(' AND ')} ORDER BY last_scan ASC, prio_score DESC, id ASC LIMIT ?`).all(Math.max(1, Number(limit) || 5));
}
export function countCompaniesToRescan(mode = 'unscanned') {
    const db = getContentDb();
    const where = ["domain != ''", 'archiviert = 0'];
    if (mode === 'unscanned') where.push('last_scan = 0');
    return db.prepare(`SELECT COUNT(*) n FROM radar_companies WHERE ${where.join(' AND ')}`).get().n;
}

// Wann darf der Re-Scan eine Firma deaktivieren („weg-migriert“/„nicht erreichbar“)?
// Nur bei Shop-Leads (aus Shop-Listen oder zuletzt als Shopware erkannt). Arbeitgeber
// aus Stellenquellen/BA/URL-Scan sind meist gar keine Shops; geschützt sind außerdem
// Firmen mit offenen/laufenden Stellen, Merkliste, manueller Plattform, Agenturen
// und Dienstleister — dort aktualisiert der Re-Scan nur das Technikprofil.
const SHOP_LEAD_QUELLEN = ['builtwith', 'publicwww', 'commoncrawl', 'liste'];
const SHOP_LEAD_SQL = `('${SHOP_LEAD_QUELLEN.join("','")}')`;
const RESCAN_GUARD_SQL = `(c.merk = 1 OR c.plattform_manuell != '' OR c.typ IN ('agentur', 'dienstleister')
    OR EXISTS (SELECT 1 FROM radar_opportunities o WHERE o.company_id = c.id AND o.status IN (${OFFEN_SQL}, ${LAUFEND_SQL})))`;

function rescanPolicy(db, cid) {
    const m = db.prepare(`SELECT c.quelle, ${RESCAN_GUARD_SQL} AS guarded,
        ${SNAP_COL('plattform')} AS prev_plat FROM radar_companies c WHERE c.id = ?`).get(cid);
    if (!m) return { mayDeactivate: false };
    const shopLead = SHOP_LEAD_QUELLEN.includes(m.quelle) || /^shopware/.test(m.prev_plat || '');
    return { mayDeactivate: shopLead && !m.guarded, shopLead, guarded: !!m.guarded };
}

// Reparatur: Firmen, die die alte Regel (jeder Nicht-Shopware-Treffer → weg-migriert)
// fälschlich deaktiviert hat — keine Shop-Leads oder geschützt.
const WRONGLY_DEACTIVATED_SQL = `c.archiviert = 0 AND c.aktiv = 0
    AND (c.verworfen_grund LIKE 'weg-migriert%' OR c.verworfen_grund = 'nicht erreichbar (Re-Scan)')
    AND ((c.quelle NOT IN ${SHOP_LEAD_SQL} AND NOT EXISTS (SELECT 1 FROM radar_tech_snapshots s WHERE s.company_id = c.id AND s.plattform LIKE 'shopware%'))
        OR ${RESCAN_GUARD_SQL})`;
export function countWronglyDeactivated() {
    return getContentDb().prepare(`SELECT COUNT(*) n FROM radar_companies c WHERE ${WRONGLY_DEACTIVATED_SQL}`).get().n;
}
export function reactivateWronglyDeactivated() {
    const db = getContentDb();
    const ids = db.prepare(`SELECT c.id FROM radar_companies c WHERE ${WRONGLY_DEACTIVATED_SQL}`).all().map((r) => r.id);
    db.transaction(() => {
        for (const id of ids) {
            db.prepare("UPDATE radar_companies SET aktiv = 1, verworfen_grund = '', updated_at = ? WHERE id = ?").run(Date.now(), id);
            updateLeadScore(db, id);
        }
    })();
    return ids.length;
}

// Ergebnis eines Live-Fingerprints (aus radarFingerprint.fingerprintUrl) auf eine
// bereits vorhandene Firma anwenden: Snapshot/Findings aktualisieren, Realität
// korrigieren (nicht erreichbar → Karteileiche; Fremdsystem → weg-migriert;
// Shopware bestätigt → Felder anreichern) und Prio neu berechnen.
export function applyRescan(companyId, result) {
    const db = getContentDb();
    const now = Date.now();
    const cid = Number(companyId);
    const run = db.transaction(() => {
        // Vor dem neuen Snapshot lesen (prev_plat = letzter Scan).
        const policy = rescanPolicy(db, cid);
        db.prepare('UPDATE radar_companies SET last_scan=@now, updated_at=@now WHERE id=@id').run({ now, id: cid });
        if (!result || !result.ok) {
            if (result && result.blocked) { updateLeadScore(db, cid); return { outcome: 'blocked' }; }
            if (!policy.mayDeactivate) { updateLeadScore(db, cid); return { outcome: 'unreachable_kept' }; }
            db.prepare("UPDATE radar_companies SET aktiv=0, verworfen_grund='nicht erreichbar (Re-Scan)' WHERE id=?").run(cid);
            updateLeadScore(db, cid);
            return { outcome: 'unreachable' };
        }
        const r = result;
        const current = db.prepare('SELECT id, name, domain FROM radar_companies WHERE id=?').get(cid);
        if (current) replaceSuspiciousName(db, current, r.company);
        const snapId = insertSnapshot(db, cid, r.snapshot, now);
        replaceAutoFindings(db, cid, snapId, r.findings, now);
        const plat = (r.snapshot.plattform || '').toLowerCase();
        const shopwareish = plat.startsWith('shopware');
        if (!shopwareish) {
            if (policy.mayDeactivate) {
                db.prepare('UPDATE radar_companies SET aktiv=0, verworfen_grund=@g WHERE id=@id')
                    .run({ g: `weg-migriert (${plat || 'kein Shopware'})`, id: cid });
            }
        } else {
            db.prepare(`UPDATE radar_companies SET aktiv=1, verworfen_grund='',
                name = CASE WHEN name='' THEN @name ELSE name END,
                rechtsform = CASE WHEN rechtsform='' THEN @rechtsform ELSE rechtsform END,
                handelsregister = CASE WHEN handelsregister='' THEN @handelsregister ELSE handelsregister END,
                ust_id = CASE WHEN ust_id='' THEN @ust_id ELSE ust_id END,
                geschaeftsfuehrer = CASE WHEN geschaeftsfuehrer='' THEN @geschaeftsfuehrer ELSE geschaeftsfuehrer END,
                plz = CASE WHEN plz='' THEN @plz ELSE plz END,
                ort = CASE WHEN ort='' THEN @ort ELSE ort END,
                karriere_url = CASE WHEN karriere_url='' THEN @karriere ELSE karriere_url END,
                linkedin_url = CASE WHEN linkedin_url='' THEN @linkedin ELSE linkedin_url END,
                inhouse_team = CASE WHEN inhouse_team='unklar' THEN @team ELSE inhouse_team END
                WHERE id=@id`).run({
                name: r.company.name || '', rechtsform: r.company.rechtsform || '',
                handelsregister: r.company.handelsregister || '', ust_id: r.company.ust_id || '', geschaeftsfuehrer: r.company.geschaeftsfuehrer || '',
                plz: r.company.plz || '', ort: r.company.ort || '',
                karriere: r.company.karriere_url || '', linkedin: r.company.linkedin_url || '',
                team: r.company.inhouse_team || 'unklar', id: cid,
            });
        }
        if (r.contact && r.contact.email) {
            const exists = db.prepare('SELECT 1 FROM radar_contacts WHERE company_id = ? AND email = ?').get(cid, r.contact.email);
            if (!exists) addContact({ company_id: cid, email: r.contact.email, quelle: 'impressum' });
        }
        updateLeadScore(db, cid);
        const outcome = shopwareish ? 'shopware' : (policy.mayDeactivate ? 'migrated' : 'other_kept');
        return { outcome, plattform: plat, version: r.snapshot.version || '' };
    });
    return run();
}
