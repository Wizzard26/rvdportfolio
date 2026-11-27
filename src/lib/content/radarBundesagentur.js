// Bundesagentur-für-Arbeit-Jobsuche (offizielle öffentliche API, dokumentiert bei
// bundesAPI/jobsuche-api). Auth: Header X-API-Key: jobboerse-jobsuche. Endpoint v6.
// Maßvoll nutzen (wenige Suchen) — die BA sieht massenhafte Auswertung kritisch.
import { htmlToText } from './htmlText';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const HEADERS = { 'X-API-Key': 'jobboerse-jobsuche', accept: 'application/json', 'accept-language': 'de-DE,de;q=0.9', 'user-agent': UA };
const BASE = 'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs';

// Suche → normalisierte Job-Liste. `wo` (Ort/PLZ) + `umkreis` (km) optional.
export async function searchArbeitsagentur({ was = 'Shopware', wo = '', umkreis = '', size = 50, page = 1 } = {}) {
    const p = new URLSearchParams({ was, size: String(Math.min(100, Math.max(1, Number(size) || 50))), page: String(Math.max(1, Number(page) || 1)) });
    if (wo) p.set('wo', wo);
    if (wo && umkreis) p.set('umkreis', String(Number(umkreis) || 25));
    let res;
    try { res = await fetch(`${BASE}?${p.toString()}`, { headers: HEADERS, cache: 'no-store' }); }
    catch (e) { return { ok: false, error: `Bundesagentur nicht erreichbar (${e?.message || 'Fetch-Fehler'}).` }; }
    if (!res.ok) return { ok: false, error: `Bundesagentur-API antwortete ${res.status}.` };
    let d;
    try { d = await res.json(); } catch { return { ok: false, error: 'Antwort nicht lesbar.' }; }
    const jobs = (d.ergebnisliste || []).map((j) => {
        const a = (j.stellenlokationen && j.stellenlokationen[0] && j.stellenlokationen[0].adresse) || {};
        const ref = j.referenznummer || '';
        return {
            titel: (j.stellenangebotsTitel || j.beruf || '').trim(),
            firma: (j.firma || '').trim(),
            ort: (a.ort || '').trim(), plz: (a.plz || '').trim(), region: (a.region || '').trim(),
            referenznummer: ref,
            url: j.externeURL || (ref ? `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(ref)}` : ''),
            veroeffentlicht: j.datumErsteVeroeffentlichung || '',
        };
    });
    return { ok: true, total: d.maxErgebnisse ?? jobs.length, jobs };
}

// Detailabruf einer Anzeige (Beschreibung fürs Anschreiben). refnr wird base64-kodiert.
export async function fetchJobDetail(referenznummer) {
    const ref = (referenznummer || '').trim();
    if (!ref) return { ok: false, error: 'Keine Referenznummer.' };
    const b64 = Buffer.from(ref, 'utf8').toString('base64');
    const url = `https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobdetails/${encodeURIComponent(b64)}`;
    let res;
    try { res = await fetch(url, { headers: HEADERS, cache: 'no-store' }); }
    catch (e) { return { ok: false, error: `Detail nicht erreichbar (${e?.message || 'Fetch-Fehler'}).` }; }
    if (!res.ok) return { ok: false, error: `Detail-API antwortete ${res.status}.` };
    let d;
    try { d = await res.json(); } catch { return { ok: false, error: 'Antwort nicht lesbar.' }; }
    const beschreibung = htmlToText(d.stellenangebotsBeschreibung || '');
    const verguetung = d.verguetungsangabe && d.verguetungsangabe !== 'KEINE_ANGABEN' ? d.verguetungsangabe : '';
    return { ok: true, beschreibung: beschreibung.slice(0, 15000), titel: String(d.stellenangebotsTitel || d.titel || '').trim(), arbeitgeber: String(d.arbeitgeber || '').trim(), verguetung, homeoffice: !!d.homeofficemoeglich, partner: d.allianzpartnerName || '' };
}

// Referenznummer aus einer BA-Jobdetail-URL (…/jobsuche/jobdetail/<refnr>).
export function refnrFromUrl(url) {
    const m = /arbeitsagentur\.de\/jobsuche\/jobdetail\/([^/?#]+)/i.exec(url || '');
    return m ? decodeURIComponent(m[1]) : '';
}

// Stellen-Check: Ist die Anzeige bei der BA noch gelistet? 404 mit
// STELLENANGEBOT_NICHT_GEFUNDEN = entfernt; ein abgelaufener
// Veröffentlichungszeitraum zählt ebenfalls als offline.
export async function checkBaJobOnline(referenznummer) {
    const ref = (referenznummer || '').trim();
    if (!ref) return { state: 'unklar', info: 'Keine BA-Referenznummer.' };
    const b64 = Buffer.from(ref, 'utf8').toString('base64');
    const url = `https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobdetails/${encodeURIComponent(b64)}`;
    let res;
    try { res = await fetch(url, { headers: HEADERS, cache: 'no-store' }); }
    catch { return { state: 'unklar', info: 'Bundesagentur nicht erreichbar.' }; }
    if (res.status === 404) return { state: 'offline', info: 'Bei der Bundesagentur nicht mehr gelistet (404).' };
    if (!res.ok) return { state: 'unklar', info: `Bundesagentur antwortete ${res.status}.` };
    let d;
    try { d = await res.json(); } catch { return { state: 'unklar', info: 'BA-Antwort nicht lesbar.' }; }
    const bis = d?.veroeffentlichungszeitraum?.bis || '';
    if (bis && bis < new Date().toISOString().slice(0, 10)) {
        return { state: 'offline', info: `Veröffentlichung bei der BA endete am ${bis}.` };
    }
    return { state: 'online', info: 'Bei der Bundesagentur gelistet.' };
}
