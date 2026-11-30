// Relevanzfilter für Stellentitel (Karriereseiten-Import): Übernommen wird nur, was
// nachweislich eine Entwickler-Stelle ist — Positivliste statt Negativliste, weil
// Karriereseiten auch Lager-/Verkaufs-/Ausbildungsstellen und Menüpunkte liefern.
// Ausschlüsse (Manager, Support, Ausbildung …) gewinnen immer, auch bei Entwickler-Wörtern.
// Reine Funktionen ohne DB-/Netzzugriff (testbar).

// Eindeutig Software (ohne weiteren Kontext relevant).
const DEV_STRONG = new RegExp([
    'software-?\\s?entwickl', 'web-?\\s?entwickl', 'anwendungs-?\\s?entwickl', 'applikations-?\\s?entwickl',
    'app-?\\s?entwickl', 'shop-?\\s?entwickl', 'e-?commerce-?\\s?entwickl', 'frontend', 'front-end', 'backend', 'back-end',
    'full-?\\s?stack', 'devops', 'web-?\\s?developer', 'software\\s?(developer|engineer|architect|architekt)',
    'developer', 'tech\\s?lead', 'programmierer(?!.*\\b(cnc|sps)\\b)',
    '\\bphp\\b', 'symfony', 'laravel', 'shopware', 'magento', 'oxid', 'typo3', 'wordpress', 'woocommerce',
    'javascript', 'typescript', '\\breact\\b', 'next\\.?js', '\\bvue(\\.?js)?\\b', 'nuxt', 'angular', 'node\\.?js',
].join('|'), 'i');

// Mehrdeutig — nur mit Software-Kontext relevant („Entwickler Elektronik“, „Hardware Engineer“,
// „Architekt Hochbau“ nicht).
const DEV_WEAK = /\b(entwickler\w*|engineer\w*|architekt\w*|architect\w*)/i;
const SOFTWARE_CONTEXT = /software|web|\bit\b|it-|frontend|backend|full-?stack|devops|cloud|platform|plattform|application|anwendung|e-?commerce|shop|php|java|python|\.net|c#|solution|digital|online/i;

// Zu weit weg vom Profil — schließt auch Entwickler-Titel aus.
const EXCLUDE = [
    [/manager\b|(?<!content[-\s]?)management|leiter|leitung|head of|director|direktor|\bcto\b|\bceo\b|geschäftsführ/i, 'Führung/Management'],
    [/support|helpdesk|help-desk|service-?\s?desk|kundenservice|kundendienst|customer|hotline/i, 'Support'],
    [/sales|vertrieb|account|presales|pre-sales|verkäuf|verkauf|akquise|business development/i, 'Vertrieb'],
    [/marketing|\bseo\b|\bsea\b|content-?\s?(manager|creator|marketing|redakt)|redakt|social media|grafik|mediengestalt|designer(?!.*entwickl)/i, 'Marketing/Design'],
    [/recruit|\bhr\b|personal(referent|sachbearb|wesen)|buchhalt|controll|einkauf|lohn|finanz|steuer/i, 'Verwaltung'],
    [/ausbildung|azubi|auszubild|praktik|werkstudent|studium|student|trainee|abschlussarbeit|thesis|minijob|aushilf|duales/i, 'Ausbildung/Aushilfe'],
    [/\bqa\b|quality|qualitätssicher|tester\b|testautomat|test-?\s?engineer/i, 'Test/QA'],
    [/data\s?(engineer|scientist|analyst)|machine learning|\bml\b|business intelligence|\bbi\b|analyst/i, 'Daten/Analyse'],
    [/elektr|hardware|mechan|konstrukt|maschinenbau|embedded|fpga|\bcnc\b|\bsps\b|fahrzeug|verfahrens|chemie|pharma|lebensmittel|produktentwickl/i, 'Hardware/Technik'],
    [/systemadministr|administrator|netzwerk|network|it-?\s?support|first.?level|second.?level|rechenzentrum/i, 'IT-Administration'],
];

// Titel säubern: Gender-Zusatz, Pfeile, „Stellenausschreibung:“-Präfix.
const clean = (t) => (t || '').toString().replace(/\s+/g, ' ').replace(/^[>»›\-–\s]+/, '').replace(/^stellen(ausschreibung|anzeige|angebot)\s*:\s*/i, '').trim();

export function jobRelevance(rawTitle) {
    const t = clean(rawTitle);
    if (t.length < 4) return { relevant: false, grund: 'kein Stellentitel' };
    for (const [re, grund] of EXCLUDE) if (re.test(t)) return { relevant: false, grund };
    if (DEV_STRONG.test(t)) return { relevant: true, grund: '' };
    if (DEV_WEAK.test(t) && SOFTWARE_CONTEXT.test(t)) return { relevant: true, grund: '' };
    return { relevant: false, grund: DEV_WEAK.test(t) ? 'Entwickler ohne Software-Bezug' : 'keine Entwickler-Stelle' };
}

export const isRelevantJob = (title) => jobRelevance(title).relevant;
