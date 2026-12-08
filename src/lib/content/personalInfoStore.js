import { getContentDb } from './db';

// Persönliche Infos: was nicht in den Lebenslauf gehört, aber etwas über
// Persönlichkeit und Fachwissen sagt. Zwei Arten:
//   hobby  – Hobbys, Aktivitäten, Ehrenamt (Darts, Vorstand im Verein, Schach …)
//   domain – Branchenwissen aus früheren Berufen (Kfz, Korrosionsschutz, Trockenbau …)
// Sichtbarkeit: is_active = nutzbar (sonst Entwurf); dazu gezielt je Bereich
// freigegeben (PERSONAL_TARGETS). Auf Freigaben nur, wenn dort auch zugeordnet.

export const PERSONAL_KINDS = [
    { key: 'hobby', label: 'Hobby / Aktivitäten', singular: 'Hobby / Aktivität' },
    { key: 'domain', label: 'Domainwissen / Erfahrungen', singular: 'Domainwissen / Erfahrung' },
];
const KIND_KEYS = PERSONAL_KINDS.map((k) => k.key);

// Bereiche, für die ein Eintrag einzeln freigegeben wird (Spalte show_<key>).
// Neuer Bereich = Eintrag hier + Spalte in db.js + Abfrage am Zielort.
export const PERSONAL_TARGETS = [
    { key: 'shares', label: 'Freigaben', hint: 'im Freigabe-Formular auswählbar' },
    { key: 'about', label: 'Über mich', hint: 'Abschnitt „Abseits vom Code“ auf /about-me' },
    { key: 'assistant', label: 'CV-Assistent', hint: 'der öffentliche Chat-Assistent beantwortet Fragen dazu' },
];
const TARGET_COLS = Object.fromEntries(PERSONAL_TARGETS.map((t) => [t.key, `show_${t.key}`]));
export const normalizeKind = (k) => (KIND_KEYS.includes(k) ? k : 'hobby');

function fields(data) {
    return {
        kind: normalizeKind(data.kind),
        title: (data.title || '').trim(),
        role: (data.role || '').trim(),
        period: (data.period || '').trim(),
        description: (data.description || '').trim(),
        takeaway: (data.takeaway || '').trim(),
        keywords: (data.keywords || '').trim(),
        ...Object.fromEntries(PERSONAL_TARGETS.map((t) => [`show_${t.key}`, data[`show_${t.key}`] ? 1 : 0])),
        is_active: data.is_active ? 1 : 0,
        now: Date.now(),
    };
}

// Admin: alle einer Art (inkl. Entwürfe).
export function getPersonalInfos(kind = '') {
    const db = getContentDb();
    if (kind) return db.prepare('SELECT * FROM personal_infos WHERE kind = ? ORDER BY sort_order, id').all(normalizeKind(kind));
    return db.prepare('SELECT * FROM personal_infos ORDER BY kind, sort_order, id').all();
}

export function countPersonalInfos() {
    const rows = getContentDb().prepare('SELECT kind, COUNT(*) n FROM personal_infos GROUP BY kind').all();
    return Object.fromEntries(KIND_KEYS.map((k) => [k, rows.find((r) => r.kind === k)?.n || 0]));
}

// Aktive Einträge, die für einen Bereich freigegeben sind ('shares' | 'about' | 'assistant').
export function getPersonalInfosFor(target) {
    const col = TARGET_COLS[target];
    if (!col) return [];
    return getContentDb().prepare(`SELECT * FROM personal_infos WHERE is_active = 1 AND ${col} = 1 ORDER BY kind, sort_order, id`).all();
}

export function getPersonalInfo(id) {
    return getContentDb().prepare('SELECT * FROM personal_infos WHERE id = ?').get(id) || null;
}

export function createPersonalInfo(data) {
    const db = getContentDb();
    const f = fields(data);
    // Neue Einträge oben in ihrer Art einsortieren.
    return db.transaction(() => {
        db.prepare('UPDATE personal_infos SET sort_order = sort_order + 1 WHERE kind = ?').run(f.kind);
        return db.prepare(`
            INSERT INTO personal_infos (kind, title, role, period, description, takeaway, keywords, show_shares, show_about, show_assistant, is_active, sort_order, created_at, updated_at)
            VALUES (@kind, @title, @role, @period, @description, @takeaway, @keywords, @show_shares, @show_about, @show_assistant, @is_active, 0, @now, @now)
        `).run(f).lastInsertRowid;
    })();
}

export function updatePersonalInfo(id, data) {
    const f = fields(data);
    getContentDb().prepare(`
        UPDATE personal_infos SET kind=@kind, title=@title, role=@role, period=@period, description=@description,
        takeaway=@takeaway, keywords=@keywords, show_shares=@show_shares, show_about=@show_about,
        show_assistant=@show_assistant, is_active=@is_active, updated_at=@now WHERE id=@id
    `).run({ id, ...f });
}

export function setPersonalInfoActive(id, active) {
    getContentDb().prepare('UPDATE personal_infos SET is_active=?, updated_at=? WHERE id=?').run(active ? 1 : 0, Date.now(), id);
}

export function deletePersonalInfo(id) {
    const db = getContentDb();
    db.transaction(() => {
        db.prepare('DELETE FROM share_personal_infos WHERE info_id = ?').run(id);
        db.prepare('DELETE FROM personal_infos WHERE id = ?').run(id);
    })();
}

export function reorderPersonalInfos(orderedIds) {
    const db = getContentDb();
    const upd = db.prepare('UPDATE personal_infos SET sort_order=?, updated_at=? WHERE id=?');
    const now = Date.now();
    db.transaction(() => orderedIds.forEach((id, i) => upd.run(i, now, Number(id))))();
}
