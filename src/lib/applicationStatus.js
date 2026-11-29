// Status eines Bewerbungsprozesses (client-sicher, ohne Server-Importe).

export const STATUS_LABELS = {
    offen: 'Offen – wartet auf Antwort',
    nachgefasst: 'Nachgefasst',
    gespraech: 'Einladung zum Gespräch',
    warte_feedback: 'Warte auf Feedback',
    naechste_runde: 'Nächste Runde',
    zusage: 'Zusage',
    absage: 'Absage',
    keine_rueckmeldung: 'Keine Rückmeldung',
};

// Reihenfolge für Selects.
export const STATUS_ORDER = ['offen', 'nachgefasst', 'gespraech', 'warte_feedback', 'naechste_runde', 'zusage', 'absage', 'keine_rueckmeldung'];

// Laufend vs. abgeschlossen.
export const RUNNING_STATUS = ['offen', 'nachgefasst', 'gespraech', 'warte_feedback', 'naechste_runde'];
export const DONE_STATUS = ['zusage', 'absage', 'keine_rueckmeldung'];
// Abgeschlossen ohne Zusage: zählt in der Übersicht als Absage.
export const NEGATIVE_STATUS = ['absage', 'keine_rueckmeldung'];
// Status, die keine Reaktion des Arbeitgebers bedeuten (Rücklaufquote).
export const NO_RESPONSE_STATUS = ['offen', 'nachgefasst', 'keine_rueckmeldung'];

export function isRunningStatus(s) {
    return RUNNING_STATUS.includes(s || 'offen');
}

export function statusLabel(s) {
    return STATUS_LABELS[s] || STATUS_LABELS.offen;
}

// Bewertungsfaktoren für das Absage-Feedback (Sterne 0–5).
// `key` = Formularfeld `rating_<key>` und Spalte `rating_<key>`.
export const RATING_FACTORS = [
    { key: 'quality', label: 'Qualität der Unterlagen' },
    { key: 'fit', label: 'Fachliche Qualifikation' },
    { key: 'experience', label: 'Relevante Erfahrung' },
    { key: 'relevance', label: 'Bezug zu Stelle & Firma' },
    { key: 'manner', label: 'Auftreten / Freundlichkeit' },
    { key: 'process', label: 'Bewerbungsprozess (Ablauf & Kommunikation)' },
    { key: 'overall', label: 'Gesamteindruck' },
];

// Farbklasse fürs Badge (siehe admin.css .an-appstatus--*).
export const STATUS_TONE = {
    offen: 'offen',
    gespraech: 'info',
    nachgefasst: 'warn',
    warte_feedback: 'warn',
    naechste_runde: 'info',
    zusage: 'good',
    absage: 'bad',
    keine_rueckmeldung: 'bad',
};
