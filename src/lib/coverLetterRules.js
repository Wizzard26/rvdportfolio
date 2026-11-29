// Stil-Regeln des Anschreibens (Prompt + automatische Prüfung der Antwort).
// Client-sicher: läuft im Prompt-Bau auf dem Server und im Admin-Formular.

// Floskeln, die austauschbar/KI-typisch wirken (stehen so auch im Prompt).
export const BANNED_PHRASES = [
    'hiermit bewerbe ich mich', 'mit großem Interesse habe ich', 'Ihre Anzeige hat mich sofort angesprochen',
    'teamfähig, belastbar, flexibel', 'ergebnisorientiert', 'leidenschaftlich', 'Leidenschaft für', 'brenne für',
    'dynamisches Umfeld', 'spannende Herausforderung', 'Mehrwert', 'Synergien', 'nahtlos', 'maßgeschneidert',
    'eintauchen', 'in der heutigen schnelllebigen Welt', 'ich bin überzeugt, die ideale Besetzung zu sein',
    'Ich freue mich darauf, von Ihnen zu hören',
];

// Begriffe aus der Prompt-Anleitung, die nicht ins Anschreiben gehören.
export const WORK_TERMS = ['Beleg', 'Anforderung', 'Profil', 'Lücke', 'Firmenbezug'];

// Gender-Formen: Kund:innen, Kund*innen, Kund_innen, Kund/-innen, KundInnen, „Entwickler/in“.
const GENDER_RE = /[A-Za-zÄÖÜäöüß]*[a-zäöüß](?:[:*_]|\/-?)in(?:nen)?\b|[A-Za-zÄÖÜäöüß]*[a-zäöüß]Innen\b|\(m\/w\/d\)|\(w\/m\/d\)/g;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function findAll(text, re) {
    return [...new Set([...(text || '').matchAll(re)].map((m) => m[0].trim()))];
}

// Prüft die übernehmbaren Teile einer Antwort ({ WARUM_IHR, BETREFF, ANSCHREIBEN, … }).
// Liefert Hinweise als Text-Liste; leer = nichts gefunden.
export function checkCoverLetter(parts = {}) {
    const text = [parts.BETREFF, parts.WARUM_IHR, parts.ANSCHREIBEN].filter(Boolean).join('\n');
    const warnings = [];
    const gender = findAll(text, GENDER_RE);
    if (gender.length) warnings.push(`Gender-Form gefunden: ${gender.slice(0, 5).map((g) => `„${g}“`).join(', ')}`);
    const banned = BANNED_PHRASES.filter((p) => new RegExp(escapeRe(p), 'i').test(text));
    if (banned.length) warnings.push(`Floskel: ${banned.map((p) => `„${p}“`).join(', ')}`);
    // Wortanfang genügt: „Anforderung“ trifft auch „Anforderungen“, „Beleg“ auch „belegt“.
    const terms = WORK_TERMS.filter((t) => new RegExp(`(?<![\\wäöüß])${escapeRe(t)}`, 'i').test(parts.ANSCHREIBEN || ''));
    if (terms.length) warnings.push(`Arbeitsbegriff im Anschreiben: ${terms.map((t) => `„${t}“`).join(', ')}`);
    if ((parts.ANSCHREIBEN || '').includes('!')) warnings.push('Ausrufezeichen im Anschreiben');
    const words = (parts.ANSCHREIBEN || '').trim().split(/\s+/).filter(Boolean).length;
    if (words && words > 420) warnings.push(`Anschreiben recht lang (${words} Wörter)`);
    return warnings;
}
