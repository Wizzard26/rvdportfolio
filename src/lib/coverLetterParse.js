// Antwort-Format des Anschreiben-Prompts (siehe coverLetterPrompt.js). Eigenes
// Modul ohne DB-Zugriff, damit es auch im Browser (Admin-Formular) läuft.

export const ANSWER_SECTIONS = ['ANALYSE', 'WARUM_IHR', 'SKILLS', 'HIGHLIGHTS', 'BETREFF', 'ANSCHREIBEN', 'HINWEISE'];
// Pflicht beim Übernehmen; SKILLS/HIGHLIGHTS/HINWEISE sind optional (ältere Antworten).
export const REQUIRED_SECTIONS = ['ANALYSE', 'WARUM_IHR', 'BETREFF', 'ANSCHREIBEN'];

// Antwort aus Claude.ai → { ANALYSE, WARUM_IHR, BETREFF, ANSCHREIBEN, HINWEISE }.
// Tolerant gegenüber Markdown-Fett/Rauten um die Marker.
export function parseCoverLetterAnswer(text) {
    const out = {};
    const src = (text || '').replace(/\r\n?/g, '\n');
    const re = /^[#*\s]*={2,}\s*([A-ZÄÖÜ_]+)\s*={2,}[*\s]*$/gm;
    const marks = [...src.matchAll(re)].filter((m) => ANSWER_SECTIONS.includes(m[1]));
    marks.forEach((m, i) => {
        const end = i + 1 < marks.length ? marks[i + 1].index : src.length;
        out[m[1]] = src.slice(m.index + m[0].length, end).trim();
    });
    return out;
}
