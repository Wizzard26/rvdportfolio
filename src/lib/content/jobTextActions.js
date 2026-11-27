'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { fetchJobText } from '@/lib/content/jobText';
import { getRadarContextForShare } from '@/lib/content/radarStore';
import { buildCoverLetterPrompt } from '@/lib/coverLetterPrompt';

// Stellentext für die Freigabe-Bearbeitung einlesen. Speichert NICHTS — der Text
// landet im Formular und wird erst mit „Speichern" übernommen (prüfen/kürzen).
export async function fetchJobTextAction({ url = '', shareId = 0, website = '', title = '' } = {}) {
    await requireAdmin();
    const radar = getRadarContextForShare(shareId);
    const target = (url || radar?.quell_url || '').toString().trim();
    if (!target) return { ok: false, reason: 'ungueltig', error: 'Bitte zuerst den Link zur Stellenanzeige eintragen.' };
    const companyDomains = [website, radar?.domain, radar?.karriere_url].filter(Boolean);
    try {
        return await fetchJobText({ url: target, companyDomains, title: title || radar?.titel || '' });
    } catch {
        return { ok: false, reason: 'abruf', error: 'Abruf fehlgeschlagen.', url: target };
    }
}

// Anschreiben-Prompt aus dem aktuellen Formularstand (auch ungespeichert) bauen.
// Profildaten kommen serverseitig aus Vita/Skills/Showcase/Referenzen.
export async function buildCoverLetterPromptAction(values = {}, options = {}) {
    await requireAdmin();
    const v = values && typeof values === 'object' ? values : {};
    if (!String(v.job_text || '').trim() && v.purpose !== 'initiativ') {
        return { ok: false, error: 'Bitte zuerst den Stellentext einlesen oder einfügen (oder Anlass „Initiativbewerbung“ wählen).' };
    }
    return { ok: true, prompt: buildCoverLetterPrompt(v, options) };
}
