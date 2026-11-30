// Relevanzfilter für Stellentitel (Karriereseiten-Import).
// Grundsatz: Alles mit Entwickler-/IT-Bezug bleibt — auch wenn der Titel ein fremdes
// Fachgebiet nennt („Frontend Developer Marketing-Websites“, „Softwareentwickler
// Fahrzeugdiagnose“). Raus fliegen nur
//   1. branchenfremde Stellen ohne IT-Bezug (Lager, Verkauf, Tankstelle, SEO/SEA-Experte …,
//      und Menüpunkte der Karriereseite) — sie stehen gar nicht auf der Positivliste,
//   2. IT-Stellen, deren ROLLE zu weit weg ist: Management/Leitung, Support, Vertrieb,
//      sowie Ausbildung/Werkstudent/Praktikum/Aushilfe.
// Reine Funktionen ohne DB-/Netzzugriff (testbar).

// Eindeutig Software/IT (ohne weiteren Kontext relevant).
const IT_STRONG = new RegExp([
    'software', 'web-?\\s?entwickl', 'anwendungs-?\\s?entwickl', 'applikations-?\\s?entwickl', 'app-?\\s?entwickl',
    'shop-?\\s?entwickl', 'e-?commerce-?\\s?(entwickl|developer|engineer)',
    'frontend', 'front-end', 'backend', 'back-end', 'full-?\\s?stack', 'devops', 'developer', 'tech\\s?lead',
    '^(?!.*\\b(cnc|sps)\\b).*programmier', 'informatiker', 'sysadmin', 'administrator', 'site reliability', '\\bsre\\b',
    'cloud', 'testautomat', '\\bqa\\b', 'data\\s?engineer', 'it-?\\s?(consultant|berater|spezialist|specialist|architekt|architect|security)',
    '\\bphp\\b', 'symfony', 'laravel', 'shopware', 'magento', 'oxid', 'typo3', 'wordpress', 'woocommerce',
    'javascript', 'typescript', '\\breact\\b', 'next\\.?js', '\\bvue(\\.?js)?\\b', 'nuxt', 'angular', 'node\\.?js', '\\bjava\\b', 'python', '\\.net\\b', 'c#',
].join('|'), 'i');

// „Entwickler“ zählt als IT, solange kein branchenfremdes Technikumfeld genannt ist
// („Entwickler Warenwirtschaft“ ja, „Entwickler Elektronik“ nein).
const DEV_WORD = /entwickler/i;
const NON_IT_TECH = /elektr|hardware|mechan|konstrukt|maschinenbau|fpga|\bcnc\b|\bsps\b|lebensmittel|chemie|pharma|verfahrens|textil|rezept|hochbau|tiefbau|\bbau\b|kunststoff|metall|fahrwerk|antrieb/i;
// „Engineer“/„Architekt“ nur mit IT-Kontext („Hardware Engineer“, „Architekt Hochbau“ nicht).
const IT_WEAK = /(entwickler|engineer|architekt|architect)/i;
const IT_CONTEXT = /\bit\b|it-|web|digital|online|platform|plattform|application|anwendung|system|daten|data|e-?commerce|shop|solution|test|quality|security|netzwerk|network|erp|crm|warenwirtschaft|schnittstell|api\b|integration/i;

// Rollen, die auch bei IT-Bezug zu weit vom Profil weg sind (Ausbildung zuerst, damit
// „Ausbildung … Büromanagement“ nicht als Management gemeldet wird).
const ROLE_EXCLUDE = [
    [/ausbildung|azubi|auszubild|praktik|werkstudent|studentisch|duales studium|duale[sr]? student|trainee|abschlussarbeit|thesis|minijob|aushilf/i, 'Ausbildung/Aushilfe'],
    [/manager\b|(?<!content[-\s]?)management|leiter|leitung|head of|director|direktor|\bcto\b|\bceo\b|geschäftsführ/i, 'Führung/Management'],
    [/support|helpdesk|help-desk|service-?\s?desk|first.?level|second.?level|hotline|kundendienst|kundenservice/i, 'Support'],
    [/\bsales\b|pre-?sales|vertriebs(mitarbeiter|ingenieur|innendienst|außendienst|beauftragt|berater|leiter)|vertrieb\b|verkauf\b|account manager|key account|business development|verkäufer/i, 'Vertrieb'],
];

// Titel säubern: Pfeile, „Stellenausschreibung:“-Präfix.
const clean = (t) => (t || '').toString().replace(/\s+/g, ' ').replace(/^[>»›\-–\s]+/, '').replace(/^stellen(ausschreibung|anzeige|angebot)\s*:\s*/i, '').trim();

// Marketing/SEO/Content-Rollen fliegen raus, sofern der Titel nicht ausdrücklich eine
// Entwickler-Rolle nennt („Frontend Developer Marketing-Websites“ bleibt,
// „Mitarbeiter E-Commerce & Marketing (Shopware)“ nicht).
const MARKETING_ROLE = /marketing|\bseo\b|\bsea\b|suchmaschinen|content|redakt|social media|e-?commerce[-\s]?(mitarbeiter|spezialist|specialist|kaufmann|assistent)|grafik|mediengestalt|designer/i;
const DEV_ROLE = /entwickl|developer|engineer|programmier|full-?stack|frontend|backend|devops/i;

// Shop-/E-Commerce-Rollen mit ausdrücklichem Shopsystem („E-Commerce Manager – Shopware 6“)
// bleiben trotz „Manager“/„Marketing“: Shop-Betrieb nah am Profil und Akquise-Signal.
// Führungsrollen der Entwicklung („Teamleiter Shopware-Entwicklung“) bleiben draußen.
const SHOP_SYSTEM = /shopware|magento|oxid|shopify|woocommerce/i;
const SHOP_ROLE = /e-?commerce|online-?shop|webshop|\bshop\b|marktpl|growth|mitarbeiter/i;
// Irgendein Shop-/E-Commerce-/IT-Bezug (fürs Archivieren: nur ganz Branchenfremdes weg).
const SHOP_CONTEXT = /e-?commerce|online-?shop|webshop|\bshop\b|marktpl|digital/i;

export function jobRelevance(rawTitle) {
    const t = clean(rawTitle);
    if (t.length < 4) return { relevant: false, grund: 'kein Stellentitel' };
    const it = IT_STRONG.test(t) || (IT_WEAK.test(t) && IT_CONTEXT.test(t)) || (DEV_WORD.test(t) && !NON_IT_TECH.test(t));
    let role = ROLE_EXCLUDE.find(([re]) => re.test(t))?.[1] || (MARKETING_ROLE.test(t) && !DEV_ROLE.test(t) ? 'Marketing/Design' : '');
    if ((role === 'Führung/Management' || role === 'Marketing/Design') && SHOP_SYSTEM.test(t) && SHOP_ROLE.test(t)) role = '';
    if (role) return { relevant: false, grund: role };
    if (!it) return { relevant: false, grund: IT_WEAK.test(t) ? 'Entwickler ohne IT-Bezug' : 'keine IT-/Entwickler-Stelle' };
    return { relevant: true, grund: '' };
}

export const isRelevantJob = (title) => jobRelevance(title).relevant;

// Hat der Titel überhaupt Shop-/E-Commerce-/IT-Bezug? (Arbeitgeber mit solchen Stellen
// werden beim Aufräumen nicht archiviert — mindestens Akquise-Kontakt.)
export function hasShopOrItContext(rawTitle) {
    const t = clean(rawTitle);
    return IT_STRONG.test(t) || SHOP_SYSTEM.test(t) || SHOP_CONTEXT.test(t) || (IT_WEAK.test(t) && IT_CONTEXT.test(t)) || /\bit\b|it-|informatik/i.test(t);
}
