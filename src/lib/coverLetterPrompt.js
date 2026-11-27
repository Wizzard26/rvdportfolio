// Anschreiben-Prompt (Schritt 2, ohne KI-API): stellt Stellenanzeige, Freigabe-
// Eckdaten, René's Profil (aus den gepflegten App-Daten) und klare Schreibregeln
// zu einem Prompt zusammen, der in Claude.ai o. ä. eingefügt wird. Die Antwort
// kommt in festen Abschnitten (=== NAME ===) zurück und wird im Admin wieder auf
// die Freigabe-Felder verteilt (siehe coverLetterParse.js).
//
// Grundsätze (Recherche Recruiter-Sicht 2026): konkrete Belege statt
// Eigenschaften, echter Firmenbezug statt Floskeln, variierender Satzbau, keine
// erfundenen Fakten — Lücken werden offen benannt statt beschönigt.

import { getStations } from '@/lib/content/vitaStore';
import { getAreasWithEntries } from '@/lib/content/vitaPersonalStore';
import { getProjects } from '@/lib/content/showcaseStore';
import { getActiveTestimonials } from '@/lib/content/testimonialsStore';
import { skillSet } from '@/lib/skillset';
import { siteConfig } from '@/lib/seo';
import { WORK_MODEL_LABELS, employmentText, salaryText, salaryTierLines } from '@/lib/shareTemplate';

const clean = (s) => (s || '').toString().replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const oneLine = (s) => clean(s).replace(/\s*\n\s*/g, ' ');

// Persönliche Kontaktdaten gehören nicht in den Prompt (Datensparsamkeit).
const SKIP_AREAS = /adresse|kontakt|telefon|zeugnis/i;
// Kleine Kurs-Übungen (reines JS) belegen nichts für eine Bewerbung.
const SKIP_SHOWCASE = new Set(['codejs']);

function level(p) {
    return p > 80 ? 'Experte' : p > 50 ? 'Fortgeschritten' : 'Grundkenntnisse';
}

export function buildProfileFacts() {
    const parts = [];

    const stations = getStations({ publicOnly: true });
    if (stations.length) {
        parts.push('## Berufliche Stationen (neueste zuerst)');
        for (const s of stations) {
            const zeit = `${s.start || '?'} – ${s.is_current ? 'heute' : (s.end || '?')}`;
            parts.push(`- ${oneLine(s.title)} | ${oneLine(s.company)} | ${zeit}${s.description ? `\n  ${oneLine(s.description)}` : ''}`);
        }
    }

    // Bereiche mit gleichem Titel (z. B. mehrfach „Qualifikationen:") zusammenfassen.
    const grouped = new Map();
    for (const a of getAreasWithEntries()) {
        if (SKIP_AREAS.test(a.title) || !a.entries.length) continue;
        const title = a.title.replace(/:\s*$/, '').trim();
        grouped.set(title, [...(grouped.get(title) || []), ...a.entries.map((e) => oneLine(e.text))]);
    }
    for (const [title, entries] of grouped) {
        parts.push(`## ${title}`);
        for (const e of entries) parts.push(`- ${e}`);
    }

    if (skillSet.length) {
        parts.push('## Skills (Selbsteinschätzung)');
        for (const s of skillSet) parts.push(`- ${s.name} (${level(s.percentage)})${s.description ? `: ${oneLine(s.description)}` : ''}`);
    }

    const projects = getProjects({ publicOnly: true }).filter((p) => !SKIP_SHOWCASE.has(p.category));
    if (projects.length) {
        parts.push('## Projekte (öffentlicher Showcase)');
        for (const p of projects) {
            const intro = oneLine(p.intro).slice(0, 400);
            const feats = (p.featureList || []).slice(0, 6).map(oneLine).join('; ');
            parts.push(`- ${oneLine(p.name)}${p.headline ? ` – ${oneLine(p.headline)}` : ''}`
                + `${p.techList?.length ? `\n  Technik: ${p.techList.join(', ')}` : ''}`
                + `${intro ? `\n  ${intro}` : ''}`
                + `${feats ? `\n  Funktionen: ${feats}` : ''}`);
        }
    }

    const quotes = getActiveTestimonials();
    if (quotes.length) {
        parts.push('## Stimmen von Kunden/Kollegen (wörtlich, nur sinngemäß aufgreifen)');
        for (const t of quotes) parts.push(`- ${[t.author, t.role, t.company].filter(Boolean).join(', ')}: „${oneLine(t.quote).slice(0, 400)}“`);
    }

    return parts.join('\n');
}

function shareFacts(d, shareUrl) {
    const salary = d.salary_basis === 'staffel' ? salaryTierLines(d).join(' / ') : salaryText(d);
    const rows = [
        ['Firma', d.company],
        ['Anschrift', [d.street, [d.zip, d.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
        ['Ansprechpartner', [d.contact_gender === 'herr' ? 'Herr' : d.contact_gender === 'frau' ? 'Frau' : '', d.contact].filter(Boolean).join(' ')],
        ['Stelle', d.position],
        ['Anlass', d.purpose === 'initiativ' ? 'Initiativbewerbung' : d.purpose === 'sonstiges' ? 'Sonstiges' : 'Bewerbung auf Stellenanzeige'],
        ['Verfügbarkeit', d.availability],
        ['Arbeitsmodell/Umfang', [WORK_MODEL_LABELS[d.work_model] || '', employmentText(d)].filter(Boolean).join(' · ')],
        ['Gehaltswunsch (nur nennen, wenn die Anzeige danach fragt)', salary],
        ['Standort & Mobilität', d.mobility],
        ['Kern-Skills für diese Stelle (von René gewählt)', oneLine(d.skills)],
        ['Besonderheiten (von René gewählt)', oneLine(d.highlights)],
        ['Eigener Gedanke „Warum diese Firma“', oneLine(d.motivation)],
        ['Persönlicher Link zu Unterlagen & Arbeitsproben', shareUrl],
    ];
    return rows.filter(([, v]) => oneLine(v)).map(([k, v]) => `- ${k}: ${oneLine(v)}`).join('\n');
}

const LENGTHS = {
    kurz: '150–220 Wörter (knapp, für Anzeigen ohne Anschreiben-Pflicht oder Kurzbewerbung)',
    standard: '250–350 Wörter, maximal eine DIN-A4-Seite',
};

/**
 * @param {object} d       Freigabe-Werte (aktueller Formularstand)
 * @param {object} options { laenge: 'kurz'|'standard', ton: 'auto'|'sie'|'du', fokus: string, shareUrl: string }
 */
export function buildCoverLetterPrompt(d = {}, options = {}) {
    const jobText = clean(d.job_text);
    const laenge = LENGTHS[options.laenge] || LENGTHS.standard;
    const ton = options.ton === 'sie' ? 'Siezen (unabhängig von der Anzeige).'
        : options.ton === 'du' ? 'Duzen (unabhängig von der Anzeige).'
        : 'Wie die Anzeige: duzt sie, wird geduzt; siezt sie oder ist sie neutral, wird gesiezt.';
    const fokus = oneLine(options.fokus);

    return `Du bist ein erfahrener Bewerbungsberater für Entwickler im DACH-Raum (E-Commerce, Shopware, Web). Du schreibst für René van Dinter ein Anschreiben, das nach ihm klingt und nicht nach KI.

# Aufgabe
1. Analysiere die Stellenanzeige und gleiche sie mit Renés Profil ab.
2. Schreibe einen kurzen „Warum diese Firma“-Absatz für seine persönliche Bewerbungsseite.
3. Wähle die passenden Kern-Skills und 3 Besonderheiten für die Keyfacts-Karte der Bewerbungsseite.
4. Schreibe das vollständige Anschreiben (wird als PDF versendet).

# Harte Regeln
- Nutze nur die Angaben in DIESEM Prompt — kein Wissen aus früheren Unterhaltungen, Erinnerungen oder Projekten, auch wenn du etwas über René zu wissen glaubst. Was fehlt, gehört in die HINWEISE.
- Verwende AUSSCHLIESSLICH Fakten aus PROFIL und FREIGABE-ECKDATEN. Erfinde nichts: keine Zahlen, Kunden, Projekte, Jahreszahlen, Zertifikate oder Technologien, die dort nicht stehen.
- Ist eine Anforderung nicht belegt, behaupte sie nicht. Benenne sie in der ANALYSE als Lücke und in den HINWEISEN. Nur wenn das Profil eine plausible Brücke hergibt (verwandte Technik, Weiterbildung), darf sie ehrlich als solche formuliert werden.
- Kein Gendern: generisches Maskulinum (z. B. „Entwickler“, „Kunden“), keine Sternchen, Doppelpunkte oder Paarformen. Stellentitel ohne „(m/w/d)“. Das gilt auch, wenn Profil- oder Anzeigentexte gendern (z. B. „Kund:innen“) — dann umformulieren, nie übernehmen.
- Übernimm auch keine Floskeln aus Profil- oder Anzeigentexten (siehe Verbotsliste unten), sondern formuliere die Sache neu.
- Die Arbeitsbegriffe dieser Anleitung gehören nicht ins Anschreiben: kein „Beleg“, „belegen“, „Anforderung“, „Profil“, „Lücke“, „Firmenbezug“ (z. B. nicht „Mein stärkster Beleg dafür ist …“, sondern direkt „Mit dem Calculator Builder habe ich …“).
- Ansprache: ${ton}
- Länge des Anschreibens: ${laenge}; höchstens 5 Absätze zwischen Anrede und Grußformel — lieber zusammenfassen als viele Kurzabsätze. Eine Lücke nicht mit einem eigenen Rechtfertigungs-Absatz erklären.
- Deutsche Rechtschreibung, Datum/Ort/Adressblock weglassen (macht René im Layout).

# So soll das Anschreiben sein
- Einstieg: ein konkreter Bezug zu DIESER Firma oder Stelle (etwas Spezifisches aus der Anzeige: Produkt, Tech-Stack, Aufgabe, Branche) und warum René genau dazu passt. Nicht mit „hiermit bewerbe ich mich“ oder „mit großem Interesse“ anfangen.
- Hauptteil: 2–3 der wichtigsten Anforderungen aus der Anzeige herausgreifen und je mit einem KONKRETEN Beleg aus dem Profil beantworten (Station, Projekt, Plugin, Ergebnis). Lieber zwei starke Belege als eine Aufzählung. Den Lebenslauf nicht nacherzählen.
- Renés Freelance-/Agentur-Hintergrund als Stärke einordnen (Kundennähe, Eigenverantwortung, breite Shopware-Praxis), ohne zu übertreiben.
- Schluss: Verfügbarkeit/Arbeitsmodell nur, wenn in den Eckdaten vorhanden; Gehalt nur, wenn die Anzeige ausdrücklich danach fragt. Ein klarer, selbstbewusster Gesprächswunsch, ohne unterwürfigen Konjunktiv. Optional ein Satz zum persönlichen Link mit Unterlagen und Arbeitsproben.
- Stil: aktive Verben, konkrete Substantive, Satzlängen bewusst variieren, kurze Absätze. Formulierungen der Anzeige nicht wörtlich zurückspiegeln, sondern mit eigenen Worten aufgreifen.
- Verboten (wirken austauschbar/KI-typisch): „hiermit bewerbe ich mich“, „mit großem Interesse habe ich“, „Ihre Anzeige hat mich sofort angesprochen“, „teamfähig, belastbar, flexibel“, „ergebnisorientiert“, „leidenschaftlich“, „Leidenschaft für“, „brenne für“, „dynamisches Umfeld“, „spannende Herausforderung“, „Mehrwert“, „Synergien“, „nahtlos“, „maßgeschneidert“, „eintauchen“, „in der heutigen schnelllebigen Welt“, „ich bin überzeugt, die ideale Besetzung zu sein“, „Ich freue mich darauf, von Ihnen zu hören“; außerdem Dreier-Aufzählungen im Gleichtakt, Gedankenstrich-Ketten und Ausrufezeichen.
- Grußformel: Sie → „Mit freundlichen Grüßen“, Du → „Viele Grüße“; darunter „René van Dinter“.
${fokus ? `\n# Schwerpunkt-Wunsch von René\n${fokus}\n` : ''}
# Ausgabeformat (exakt so, nichts davor oder danach, keine Markdown-Formatierung im Anschreiben)
=== ANALYSE ===
Ton der Anzeige: Du/Sie
Ansprechpartner laut Anzeige: „Frau Vorname Nachname“ bzw. „Herr Vorname Nachname“ (Vorname nur, wenn genannt) oder „keiner genannt“
Geforderte Angaben: z. B. Gehaltswunsch, Eintrittstermin, Kennziffer – oder „keine“
Anforderungen (eine pro Zeile, Format: [Muss|Kann] Anforderung → Beleg aus dem Profil → ✓ belegt | ~ teilweise | ✗ Lücke)
Firmenbezug für den Einstieg: was an dieser Firma/Stelle konkret anknüpfbar ist
=== WARUM_IHR ===
1–2 Sätze in Ich-Form, konkret auf diese Firma bezogen (erscheint auf Renés Bewerbungsseite unter der Anrede, ohne Anrede und Gruß).
=== SKILLS ===
5–8 Kern-Skills aus dem PROFIL, die für diese Stelle am wichtigsten sind, kommagetrennt in EINER Zeile (z. B. „Shopware 6, PHP, Symfony, Vue.js, Twig“). Nur Skills, die im Profil stehen.
=== HIGHLIGHTS ===
Genau 3 Zeilen ohne Aufzählungszeichen, je höchstens 90 Zeichen: was René für genau diese Stelle besonders macht, konkret und mit Fakt aus dem Profil (z. B. „Eigenes Shopware-6-Plugin Calculator Builder mit Formel-Engine entwickelt“).
=== BETREFF ===
Eine Zeile, z. B. „Bewerbung als Shopware-Entwickler – Kennziffer 123“ (Kennziffer nur, wenn vorhanden).
=== ANSCHREIBEN ===
Anrede, Text in Absätzen, Grußformel und Name.
=== HINWEISE ===
Stichpunkte für René: Lücken, die er im Gespräch vorbereiten sollte; Stellen, an denen er eine eigene Erfahrung ergänzen könnte; alles, was du bewusst weggelassen hast.

# FREIGABE-ECKDATEN
${shareFacts(d, options.shareUrl || '') || '- (keine)'}

# PROFIL (René van Dinter, Web-Developer; ${siteConfig.url})
${buildProfileFacts()}

# STELLENANZEIGE
${jobText || '(kein Stellentext vorhanden – dann eine Initiativbewerbung auf Basis der Eckdaten schreiben und das in den HINWEISEN vermerken)'}
`;
}
