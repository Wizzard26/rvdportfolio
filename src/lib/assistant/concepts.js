// Begriffs-Ebene des CV-Assistenten: „zwischen den Zeilen lesen“ ohne Modell.
// Fragt jemand nach einer Eigenschaft („Kann René Verantwortung übernehmen?“),
// steht die Antwort selten wörtlich in den Unterlagen — sondern als Beleg:
// Teamleitung, Projektmanager, Vorstand im Verein. Jedes Konzept verbindet
// Auslöser (wie gefragt wird) mit Belegbegriffen (wie es in Vita, Projekten und
// Persönlichen Infos steht). Alle Wörter normalisiert: klein, ä→ae, ö→oe, ü→ue, ß→ss.
//
// `intro` sind Einstiegssätze für die Antwort — bewusst ohne eigene Fakten, die
// Belege kommen immer aus den Treffern.

export const CONCEPTS = [
    {
        id: 'verantwortung',
        triggers: ['verantwortung', 'verantwortlich', 'verantwortungsbewusst', 'verantwortungsvoll', 'fuehrung', 'fuehren',
            'fuehrungskraft', 'fuehrungserfahrung', 'fuehrungsrolle', 'leiten', 'leitung', 'vorgesetzter', 'chef', 'zustaendig'],
        terms: ['teamleitung', 'teamleiter', 'projektmanager', 'projektmanagement', 'projektleitung', 'projektverantwortung',
            'verantwortlich', 'vorstand', 'vorstandsmitglied', 'koordinieren', 'qualitaetsmanagement', 'mentor', 'aufwandsschaetzungen',
            'kundenbetreuung'],
        intro: [
            'Ja, Verantwortung hat René schon mehrfach übernommen.',
            'Verantwortung übernehmen ist für René nichts Neues.',
        ],
    },
    {
        id: 'team',
        triggers: ['teamfaehig', 'teamfaehigkeit', 'teamplayer', 'teamarbeit', 'zusammenarbeit', 'zusammenarbeiten', 'kollegen', 'kollegial'],
        terms: ['team', 'teamleitung', 'zusammenarbeit', 'abstimmung', 'mannschaft', 'verein', 'kollegen', 'mentor', 'agentur'],
        intro: [
            'Im Team zu arbeiten zieht sich durch Renés Werdegang.',
            'Teamarbeit kennt René aus Agentur, Projekten und Verein.',
        ],
    },
    {
        id: 'lernen',
        triggers: ['lernen', 'lernbereit', 'lernbereitschaft', 'weiterbildung', 'weiterbilden', 'bildet', 'fortbildung',
            'fortbilden', 'neugierig', 'neugier', 'dazulernen', 'zertifikat', 'zertifikate', 'zertifiziert', 'qualifikation', 'qualifikationen'],
        terms: ['weiterbildung', 'ausbildung', 'umschulung', 'certified', 'zertifikat', 'zertifikate', 'kurs', 'lehrgang',
            'alfatraining', 'fische', 'mentor', 'projects'],
        intro: [
            'Weiterbildung ist für René ein Dauerthema.',
            'Dazulernen gehört für René fest dazu.',
        ],
    },
    {
        id: 'selbststaendig',
        triggers: ['selbststaendig', 'selbstaendig', 'eigenverantwortlich', 'eigenstaendig', 'eigeninitiative', 'initiative', 'proaktiv', 'freelance', 'freiberuflich'],
        terms: ['freelancer', 'freiberuflicher', 'freiberuflich', 'eigenverantwortlich', 'selbststaendig', 'projects', 'eigene', 'gambit24'],
        intro: [
            'Selbstständig zu arbeiten kennt René gut.',
            'Eigenverantwortliches Arbeiten ist René vertraut.',
        ],
    },
    {
        id: 'kommunikation',
        triggers: ['kommunikation', 'kommunikativ', 'kommunizieren', 'kundenkontakt', 'kundenkommunikation', 'beratung', 'beraten', 'erklaeren', 'praesentieren'],
        terms: ['kundenkommunikation', 'kundenbetreuung', 'kunden', 'beratung', 'support', 'abstimmung', 'mentor', 'erklaeren', 'workshops'],
        intro: [
            'Kommunikation mit Kunden und Team gehört bei René zum Alltag.',
            'Mit Kunden und Kollegen zu sprechen ist für René Tagesgeschäft.',
        ],
    },
    {
        id: 'kreativ',
        triggers: ['kreativ', 'kreativitaet', 'gestalterisch', 'gestaltung', 'designer', 'designen', 'auge', 'aesthetik'],
        terms: ['mediengestalter', 'gestaltung', 'design', 'webdesign', 'screendesigns', 'zeichnen', 'illustration', 'fotografie', 'grafik', 'layouts'],
        intro: [
            'Die gestalterische Seite bringt René mit.',
            'Kreativität ist bei René kein Nebenschauplatz.',
        ],
    },
    {
        id: 'belastbar',
        triggers: ['belastbar', 'belastbarkeit', 'stress', 'stressresistent', 'druck', 'deadline', 'deadlines', 'termindruck', 'zeitdruck', 'hektik'],
        notLiteral: ['druck', 'stress'], // „Druck“ träfe sonst Druckerei/Medienproduktion
        terms: ['konzentration', 'livegang', 'livegaenge', 'termine', 'aufwandsschaetzungen', 'turniere', 'liga'],
        intro: [
            'Mit Druck und Deadlines kann René umgehen.',
            'Auch wenn es eng wird, behält René den Überblick.',
        ],
    },
    {
        id: 'analytisch',
        triggers: ['analytisch', 'strukturiert', 'strategisch', 'problemloesung', 'probleme', 'logisch', 'logik', 'denken', 'knobeln'],
        notLiteral: ['denken', 'probleme', 'logik'],
        terms: ['schach', 'strategisch', 'konzeption', 'aufwandsschaetzungen', 'qualitaetsmanagement', 'architektur', 'patterns', 'formel', 'konfigurator'],
        intro: [
            'Strukturiert an Probleme heranzugehen liegt René.',
            'Analytisches Denken ist bei René gut belegt.',
        ],
    },
];

// `notLiteral`: Auslöser, die als Wort mehrdeutig sind — dann zählen nur die Belege.
// Welche Konzepte spricht die Frage an? `tokens` sind die normalisierten Frage-Tokens.
// Auslöser treffen exakt oder als Wortanfang (ab 6 Zeichen: „verantwortungsvolle“).
export function detectConcepts(tokens) {
    const found = [];
    for (const c of CONCEPTS) {
        const trigger = tokens.find((t) => c.triggers.some((tr) => t === tr || (tr.length >= 6 && t.startsWith(tr))));
        if (trigger) found.push({ concept: c, trigger });
    }
    return found;
}
