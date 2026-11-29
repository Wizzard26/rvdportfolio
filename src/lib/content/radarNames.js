// Firmennamen im Radar: Plausibilitätsprüfung und Auswahl aus mehreren Quellen.
// Reine Funktionen ohne DB-/Netzzugriff (testbar).
//
// Live-Befund (11/2026): Der Scanner nahm den ersten Teil des Seitentitels als
// Firmennamen → „Senior Symfony Developer (m/w/d) E“, „Karriere“, „Ihr Spezialist
// für …“, „Wartungsarbeiten“, „Demoshop“, „Möbel online kaufen & …“.

const LEGAL_FORM = /\b(GmbH(?:\s*&\s*Co\.?\s*KG(?:aA)?)?|mbH|AG|SE|UG(?:\s*\(haftungsbeschränkt\))?|e\.\s?K\.?|e\.\s?Kfm\.?|GbR|KG|OHG|Ltd\.?|Inc\.?|B\.V\.|S\.?\s?à\s?r\.?\s?l\.?|S\.r\.l\.)(?=$|[\s,.;)])/;

// Dienstleister/Plattformen, die in Impressen und Footern auftauchen, aber nie die
// gesuchte Firma sind.
const THIRD_PARTY = /\b(trusted ?shops|paypal|klarna|mollie|stripe|amazon|google|facebook|meta platforms|shopware ag|shopify|jtl|plentymarkets|händlerbund|haendlerbund|it-recht|ionos|strato|hetzner|mittwald|all-inkl|united domains|dhl|hermes|dpd|gls|ups|deutsche post|unzer|payone|computop|adyen|ratepay|billie|creditreform|schufa|datev|ekomi|idealo|cloudflare|hubspot|mailchimp|cleverreach|usercentrics|cookiebot|etracker|shopvote|proven expert|provenexpert)\b/i;

const JOB = /\(\s*[mwdfx]\s*\/\s*[mwdfx]|\b(m\/w\/d|w\/m\/d)\b|developer|entwickler|karriere|career|\bjobs?\b|\bstellen(angebot\w*|anzeige\w*|markt)?\b|\bausbildung|\bbewerb/i;
const GENERIC = /^(home|homepage|startseite|start|willkommen|welcome|hallo|hi|shop|online ?shop|online-shop|webshop|store|deutsch|english|de|en|der|die|das|software|demoshop|demo|test|wartung\w*|maintenance|coming soon|404|seite nicht gefunden|not found|index|login|anmelden|registrierung|register|impressum|kontakt|aktuelles|news|blog|fehler|error)$/i;
const MARKETING_START = /^(ihr|ihre|unser|unsere|entdecken|entdecke|alle|hochwertige?r?|die besten|willkommen|jetzt|günstige?|top|beste|neu:?|original|premium)\b/i;
const MARKETING_ANY = /\b(kaufen|bestellen|online kaufen|vom experten|für freizeit|aller art|finden sie|spezialist für|top adresse|zuhause wohlfühlen|versandkostenfrei|im angebot|große auswahl|günstig|billig|bestpreis|liefern lassen|aufgepasst|in top|trends \d{4}|shop für|bei [a-z0-9-]+\.[a-z]{2,}|ihr|ihre|ihren|dein|deine|deinen|du|euch|fehler aufgetreten)\b/i;

// Kleinschreibung + Umlaute aus, für den Domain-Abgleich.
const fold = (s) => (s || '').toString().toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');

export function domainRoot(domain) {
    return (domain || '').toString().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].replace(/\.[a-z.]+$/, '');
}

// Hat der Name Bezug zur Domain? („deubaXXL“ ↔ deubaxxl.de, „SK Cosmetics“ ↔ sk-cosmetics.de)
export function relatesToDomain(name, domain) {
    // ganzer Host ohne www/TLD, inkl. Subdomain („inklusiv-shop.ariadne“)
    const host = (domain || '').toString().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].replace(/\.[a-z]{2,}$/, '');
    const root = fold(host).replace(/[^a-z0-9]/g, '');
    if (!root) return false;
    const flat = fold(name).replace(/[^a-z0-9]/g, '');
    if (flat.length >= 3 && (root.includes(flat) || flat.includes(root))) return true;
    return fold(name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4).some((w) => root.includes(w));
}

// Warum ist ein Name verdächtig? Leerer String = unauffällig.
export function nameIssue(name, domain = '') {
    const n = (name || '').toString().replace(/\s+/g, ' ').trim();
    if (!n) return 'kein Name';
    if (/[Ѐ-ӿ؀-ۿ一-鿿]/.test(n)) return 'fremde Schrift';
    if (JOB.test(n)) return 'Stellen-/Karrieretitel';
    if (GENERIC.test(n)) return 'allgemeiner Begriff';
    const hasLegal = LEGAL_FORM.test(n);
    if (!hasLegal && MARKETING_START.test(n)) return 'Werbeslogan';
    if (!hasLegal && MARKETING_ANY.test(n)) return 'Werbeslogan';
    if (/\b(finden sie unter|ist umgezogen|neuer shop|neue adresse)\b/i.test(n)) return 'Hinweistext';
    const words = n.split(' ').length;
    if (!hasLegal && (words > 6 || n.length > 50)) return 'zu lang (Seitentitel)';
    if (n.replace(/[^A-Za-zÄÖÜäöüß0-9]/g, '').length <= 3 && !relatesToDomain(n, domain)) return 'zu kurz';
    if (/\s[A-Za-zÄÖÜ]$/.test(n)) return 'abgeschnittener Titel';
    // Einzelnes Gattungswort ohne Bezug zur Domain („Jagd“, „Edelstahl“, „Outdoor“).
    if (!hasLegal && domain && !/\s/.test(n) && !/\.[a-z]{2,}$/i.test(n) && !relatesToDomain(n, domain)) return 'passt nicht zur Domain';
    return '';
}

export const isSuspiciousName = (name, domain) => !!nameIssue(name, domain);

// Firmenname aus einem Impressum-Treffer säubern: nur die Namens-Wörter direkt vor
// der Rechtsform. „Diese Website wird betrieben von der Musterfirma GmbH“ → „Musterfirma GmbH“.
export function cleanLegalName(raw) {
    const s = (raw || '').toString().replace(/\s+/g, ' ').trim();
    const m = s.match(LEGAL_FORM);
    if (!m) return '';
    const legal = m[0].trim();
    const before = s.slice(0, m.index).trim().split(' ');
    const kept = [];
    for (let i = before.length - 1; i >= 0 && kept.length < 8; i -= 1) {
        const w = before[i];
        // Gesetzesangaben und Paragrafen beenden den Namen („§ 5 DDG“, „TMG“).
        if (/^(§+|\d+[a-z]?|DDG|TMG|TDG|RStV|MStV|UStG|BGB|DSGVO|Abs\.?|Nr\.?)$/.test(w)) break;
        // Namens-Wörter: groß/Ziffer, Verbinder (&, und, -), Abkürzungen („J.“)
        if (/^[A-ZÄÖÜ0-9]/.test(w) || /^(&|und|-|\+|von|der|di|de|la)$/.test(w) && kept.length) kept.unshift(w);
        else break;
    }
    while (kept.length && /^(&|und|-|\+|von|der|di|de|la)$/i.test(kept[0])) kept.shift();
    if (!kept.length) return '';
    // Typische Satzanfänge, die groß geschrieben sind, abschneiden.
    while (kept.length > 1 && /^(Diese|Dieser|Betreiber|Anbieter|Herausgeber|Verantwortlich|Copyright|Inhaber|Impressum|Angaben|Firma|Name|Die|Der|Das|Wir|Website|Webseite|Online-Shop|Onlineshop|Shop)$/i.test(kept[0])) kept.shift();
    const name = `${kept.join(' ')} ${legal}`.replace(/\s+/g, ' ').trim();
    if (THIRD_PARTY.test(name)) return '';
    if (/^(Copyright|©)/i.test(name) || name.length > 80) return '';
    return name;
}

// Titel in Teile zerlegen und den plausibelsten (mit Domain-Bezug bevorzugt) wählen.
function bestTitlePart(title, domain) {
    const parts = (title || '').split(/\s[|\-–—:·»]\s|\s?[|·»]\s?/).map((p) => p.trim()).filter(Boolean);
    const ok = parts.filter((p) => !isSuspiciousName(p, domain));
    return ok.find((p) => relatesToDomain(p, domain)) || ok[0] || '';
}

// Firmennamen aus mehreren Quellen wählen. Reihenfolge: Impressum (Rechtsform) →
// JSON-LD-Organisation → og:site_name → plausibler Titelteil → Domain.
export function pickCompanyName({ legalName = '', jsonLdName = '', siteName = '', title = '', domain = '' } = {}) {
    const legal = cleanLegalName(legalName);
    if (legal && !isSuspiciousName(legal, domain)) return { name: legal, source: 'Impressum' };
    for (const [cand, source] of [[jsonLdName, 'Strukturierte Daten'], [siteName, 'Seitenname']]) {
        const c = (cand || '').replace(/\s+/g, ' ').trim();
        if (c && !isSuspiciousName(c, domain) && !THIRD_PARTY.test(c)) return { name: c.slice(0, 80), source };
    }
    const t = bestTitlePart(title, domain);
    if (t) return { name: t.slice(0, 80), source: 'Seitentitel' };
    return { name: (domain || '').replace(/^www\./, ''), source: 'Domain' };
}
