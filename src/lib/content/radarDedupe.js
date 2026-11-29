// Dubletten-Erkennung im Radar — reine Funktionen ohne DB-Zugriff (testbar).
//
// Live-Befunde (11/2026), die das hier abdeckt:
//  - „BREUELL INGENIEURBÜRO GmbH“ 5× angelegt: SQLite-lower() kennt keine Umlaute,
//    der Namensabgleich schlug fehl → Schlüssel werden hier in JS gebildet.
//  - „Bartels-Langness Handelsgesellschaft mbH & Co. KG“ vs. „… Handels GmbH & CoKG“.
//  - Dieselbe Stelle über Jobportal-Links (persy.jobs, stellenanzeigen.de …) und BA.
//  - Titelvarianten: „einen Produktmanager …“, „(w/m/d)“, „… Vollzeit“, Zusatzwörter.

const UMLAUTS = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', é: 'e', è: 'e', á: 'a', à: 'a', ó: 'o', ç: 'c' };

// Kleinschreibung (Unicode-sicher) + Umlaute ausschreiben.
export function fold(s) {
    return (s || '').toString().toLowerCase().replace(/[äöüßéèáàóç]/g, (c) => UMLAUTS[c] || c);
}

// ─── Firmen ────────────────────────────────────────────────────────────────

const LEGAL = /\b(gmbh|mbh|ag|ug|kgaa|kg|ohg|gbr|se|e\s?k|ek|e\s?v|co|cokg|gmbhco|haftungsbeschraenkt|und|the|inc|ltd|llc|holding)\b/g;

// Namensschlüssel: ohne Rechtsform, Satzzeichen, „…gesellschaft“-Endungen.
// „Bartels-Langness Handelsgesellschaft mbH & Co. KG“ → „bartelslangnesshandels“.
export function companyKey(name) {
    return fold(name)
        .replace(/&/g, ' ')
        .replace(/[.,/()+'"„“-]/g, ' ')
        .replace(/gesellschaft\b/g, '')
        .replace(LEGAL, ' ')
        .replace(/[^a-z0-9]+/g, '')
        .trim();
}

// Zwei Firmen sind wahrscheinlich dieselbe: gleicher Schlüssel, oder gleiche PLZ
// und ein Schlüssel ist Anfang des anderen (mind. 6 Zeichen) — nie bei zwei
// unterschiedlichen Domains.
export function sameCompany(a, b) {
    // Verschiedene Domains = verschiedene Firmen, auch bei gleichem (Seitentitel-)Namen
    // wie „Wartungsarbeiten“ oder „Demoshop“.
    const da = (a.domain || '').trim().toLowerCase();
    const db = (b.domain || '').trim().toLowerCase();
    if (da && db && da !== db) return false;
    const ka = companyKey(a.name);
    const kb = companyKey(b.name);
    if (!ka || !kb || ka.length < 3 || kb.length < 3) return false;
    if (ka === kb) return true;
    const plzA = (a.plz || '').trim();
    const plzB = (b.plz || '').trim();
    if (!plzA || plzA !== plzB) return false;
    const [short, long] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
    return short.length >= 6 && long.startsWith(short);
}

// ─── Links ─────────────────────────────────────────────────────────────────

const TRACKING = /^(utm_[a-z]+|cp|ref|source|src|campaign|mc_[a-z]+|gclid|fbclid|trk|from)$/i;

// Bundesagentur-Referenznummer aus einem jobdetail-Link („10001-1004019004-S“).
export function baRefFromUrl(url) {
    const m = (url || '').match(/arbeitsagentur\.de\/jobsuche\/jobdetail\/([A-Za-z0-9-]+)/);
    return m ? m[1].toUpperCase() : '';
}

// Link-Schlüssel: Host ohne www, Pfad ohne Schluss-Slash, ohne Tracking-Parameter
// und Anker. BA-Links → „ba:<Referenz>“.
export function urlKey(url) {
    const raw = (url || '').trim();
    if (!raw) return '';
    const ref = baRefFromUrl(raw);
    if (ref) return `ba:${ref}`;
    try {
        const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
        const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
        const q = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
        return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}${q}`;
    } catch {
        return raw.toLowerCase();
    }
}

// ─── Stellentitel ──────────────────────────────────────────────────────────

const STOP = new Set(['fuer', 'den', 'die', 'der', 'das', 'im', 'in', 'am', 'an', 'bereich', 'und', 'mit', 'als', 'zum', 'zur',
    'des', 'dem', 'von', 'bei', 'auf', 'ein', 'eine', 'einen', 'einer', 'of', 'the', 'a', 'and', 'for', 'vollzeit', 'teilzeit',
    'festanstellung', 'unbefristet', 'befristet', 'stelle', 'job']);
// Einfache Endungs-Normalisierung: „technischen“ / „technischer“ → „technisch“.
const stem = (w) => (w.length > 5 ? w.replace(/(en|er|es|em|e)$/, '') : w);
// Unterscheidende Wörter: „Senior Shopware-Entwickler“ ≠ „Shopware-Entwickler“.
const LEVEL = new Set(['senior', 'junior', 'lead', 'leitung', 'leiter', 'head', 'principal', 'werkstudent', 'praktikum',
    'praktikant', 'ausbildung', 'azubi', 'auszubildender', 'trainee', 'teamleiter', 'teamleitung'].map(stem));

// Titel → normalisierte Wortliste (ohne Gender-Zusätze, Artikel, Füllwörter).
export function titleTokens(title) {
    const t = fold(title)
        // Gender-Zusätze: (m/w/d), (w/m/x), (all genders), (gn), m/w/d ohne Klammern
        .replace(/\((?:[mwdfxi]|div|divers)(?:\s*[/|,]\s*(?:[mwdfxi]|div|divers))+\)/g, ' ')
        .replace(/\b(?:[mwdfx]\s*\/\s*){2}[mwdfx]\b/g, ' ')
        .replace(/\((?:all genders?|gn|genderneutral|alle geschlechter)\)/g, ' ')
        // Kund:innen, Entwickler*in, Entwickler/-in, Entwickler_in → Grundform
        .replace(/[:*_]in(nen)?\b/g, '').replace(/\/-?in(nen)?\b/g, '')
        .replace(/[^a-z0-9+#]+/g, ' ');
    return t.split(' ').filter((w) => w && !STOP.has(w)).map(stem);
}

export function titleKey(title) {
    return titleTokens(title).join(' ');
}

// Gleiche Stelle? Gleicher Schlüssel, oder eine Wortliste (mind. 2 Wörter) steckt
// vollständig in der anderen — außer die Zusatzwörter sind Level-Angaben.
export function sameTitle(a, b) {
    const ta = titleTokens(a);
    const tb = titleTokens(b);
    if (!ta.length || !tb.length) return false;
    if (ta.join(' ') === tb.join(' ') || ta.join('') === tb.join('')) return true; // auch „Web-Entwickler“ = „Webentwickler“
    const [small, big] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
    if (small.length < 2) return false;
    const bigSet = new Set(big);
    if (!small.every((w) => bigSet.has(w))) return false;
    const smallSet = new Set(small);
    return !big.some((w) => !smallSet.has(w) && LEVEL.has(w));
}

// ─── Dubletten-Gruppen ─────────────────────────────────────────────────────

// Rangfolge für den Sieger-Vorschlag einer Stellen-Gruppe.
const STATUS_RANK = { angebot: 7, gespraech: 6, beworben: 5, absage: 4, shortlist: 3, geprueft: 2, neu: 1, verworfen: 0 };
export function oppRank(o) {
    return (o.share_id ? 1000 : 0)
        + (STATUS_RANK[o.status] || 0) * 100
        + (o.check_status === 'online' ? 20 : 0)
        + (o.beschreibung ? 5 : 0)
        + (o.ba_refnr ? 2 : 0);
}

// Stellen-Dubletten finden. opps: Zeilen mit id, company_id, titel, quell_url,
// ba_refnr, status …; companyGroupOf(companyId) → Schlüssel der Firmen-Gruppe
// (gleiche Firma oder deren Dubletten). Liefert Gruppen (≥2), Sieger zuerst.
export function findOpportunityGroups(opps, companyGroupOf = (id) => String(id)) {
    const parent = new Map(opps.map((o) => [o.id, o.id]));
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const union = (a, b) => { const ra = find(a); const rb = find(b); if (ra !== rb) parent.set(ra, rb); };

    const byKey = new Map();
    const link = (key, id) => { if (!key) return; if (byKey.has(key)) union(byKey.get(key), id); else byKey.set(key, id); };
    for (const o of opps) {
        if (o.typ === 'initiativ' || o.typ === 'freelance') continue; // keine Stellenanzeigen
        link(o.ba_refnr ? `ba:${o.ba_refnr.toUpperCase()}` : '', o.id);
        link(urlKey(o.quell_url), o.id);
    }
    // Titel nur innerhalb derselben Firmen-Gruppe vergleichen.
    const byCompany = new Map();
    for (const o of opps) {
        if (o.typ === 'initiativ' || o.typ === 'freelance') continue;
        const g = companyGroupOf(o.company_id);
        if (!byCompany.has(g)) byCompany.set(g, []);
        byCompany.get(g).push(o);
    }
    for (const list of byCompany.values()) {
        for (let i = 0; i < list.length; i += 1) {
            for (let j = i + 1; j < list.length; j += 1) {
                if (sameTitle(list[i].titel, list[j].titel)) union(list[i].id, list[j].id);
            }
        }
    }
    const groups = new Map();
    for (const o of opps) {
        const r = find(o.id);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push(o);
    }
    return [...groups.values()].filter((g) => g.length >= 2)
        .map((g) => g.sort((a, b) => oppRank(b) - oppRank(a) || a.id - b.id))
        .sort((a, b) => b.length - a.length || a[0].id - b[0].id);
}
