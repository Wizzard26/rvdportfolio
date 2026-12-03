'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
    createCompany, updateCompany, deleteCompany, archiveCompany,
    createOpportunity, setOpportunityStatus, deleteOpportunity, rescoreOpportunity,
    addContact, deleteContact, addOutreachBlock, liftBlocksAfterAbsage, saveFingerprint, createShareFromOpportunity,
    markArt14Sent, getCompany, importCareerJobs, mergeOpportunities, findDuplicateOpportunity, renameCompanies, annotateKnownJobs, importExternalJobs,
    parseBuiltWithCsv, importBuiltWith, getCompaniesToRescan, countCompaniesToRescan, applyRescan, reactivateWronglyDeactivated, discardIrrelevantCareerOpps, restoreRelevanceMisfires,
    saveDiscovery, parseDomainList, importDomainList,
    getCompaniesForJobScan, countCompaniesForJobScan, markJobScanned,
    importJobPostings, getOpportunity, setOpportunityDescription, setArbeitgeberInfo,
    verwerfenCompany, toggleMerk, reorderMerkliste, mergeCompanies,
    getCompaniesForStellenCheck, countCompaniesForStellenCheck, getStellenCheckOpps, applyStellenCheck,
    getRadarContextForShare, syncOpportunityJobText,
} from '@/lib/content/radarStore';
import { getShare, setShareJobText } from '@/lib/content/sharesStore';
import { fetchJobText } from '@/lib/content/jobText';
import { checkCompanyJobs } from '@/lib/content/radarStellenCheck';
import { fingerprintUrl, scrapeCareerJobs, suggestCompanyName } from '@/lib/content/radarFingerprint';
import { searchJobSource, getTheirStackCredits } from '@/lib/content/jobSources';
import { ccDetect } from '@/lib/content/radarCommonCrawl';
import { searchArbeitsagentur, fetchJobDetail } from '@/lib/content/radarBundesagentur';

// Server Actions für das Bewerbungs-/Akquise-Radar. /dashboard ist per Proxy
// geschützt; Freigabe-Seiten sind force-dynamic → keine Revalidierung nötig.

function companyData(fd) {
    return {
        domain: fd.get('domain'), name: fd.get('name'), rechtsform: fd.get('rechtsform'),
        strasse: fd.get('strasse'), plz: fd.get('plz'), ort: fd.get('ort'), region: fd.get('region'),
        distanz_km: fd.get('distanz_km'), typ: fd.get('typ'), themengebiete: fd.get('themengebiete'),
        inhouse_team: fd.get('inhouse_team'), karriere_url: fd.get('karriere_url'),
        linkedin_url: fd.get('linkedin_url'), github_org: fd.get('github_org'),
        notiz: fd.get('notiz'), aktiv: fd.get('aktiv') ? 1 : 0,
        plattform_manuell: (fd.get('plattform_manuell') || '').toString(), version_manuell: fd.get('version_manuell'),
        frontend_manuell: (fd.get('frontend_manuell') || '').toString(), theme_manuell: (fd.get('theme_manuell') || '').toString(),
    };
}

export async function createCompanyAction(prevState, formData) {
    await requireAdmin();
    const d = companyData(formData);
    if (!d.name && !d.domain) return { error: 'Name oder Domain angeben', values: d };
    const id = createCompany(d);
    revalidatePath('/dashboard/radar');
    redirect(`/dashboard/radar/${id}`);
}

export async function updateCompanyAction(prevState, formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const d = companyData(formData);
    if (!d.name && !d.domain) return { error: 'Name oder Domain angeben', values: { ...d, id } };
    updateCompany(id, d);
    revalidatePath('/dashboard/radar');
    redirect(`/dashboard/radar/${id}`);
}

export async function deleteCompanyAction(formData) {
    await requireAdmin();
    deleteCompany(Number(formData.get('id')));
    revalidatePath('/dashboard/radar');
    redirect('/dashboard/radar');
}

// Archivieren/Reaktivieren (statt Löschen): Bestand bleibt, raus aus aktiver Sicht.
export async function archiveCompanyAction(formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    archiveCompany(id, formData.get('on') === '1');
    revalidatePath('/dashboard/radar');
    if (id) revalidatePath(`/dashboard/radar/${id}`);
}

// ── URL scannen (Fingerprinter) ────────────────────────────────────────────

export async function scanUrlAction(prevState, formData) {
    await requireAdmin();
    const url = (formData.get('url') || '').toString().trim();
    const typ = (formData.get('typ') || 'inhouse_shop').toString();
    if (!url) return { error: 'Bitte eine URL eingeben.' };

    let result;
    try {
        result = await fingerprintUrl(url);
    } catch {
        return { error: 'Scan fehlgeschlagen. URL prüfen und erneut versuchen.' };
    }
    if (!result.ok) return { error: result.error || 'Konnte nicht ausgewertet werden.' };

    const companyId = saveFingerprint(result, typ);
    // Karriereseite bekannt → Stellen gleich mitholen (mit Relevanzfilter).
    let jobs = null;
    const karriere = getCompany(companyId)?.karriere_url || '';
    if (karriere) {
        try {
            const res = await scrapeCareerJobs(karriere);
            if (res.ok) {
                const imp = importCareerJobs(companyId, res.jobs || []);
                markJobScanned(companyId);
                jobs = { found: (res.jobs || []).length, added: imp.added, irrelevant: imp.irrelevant };
            }
        } catch { /* Stellen-Import ist optional */ }
    }
    revalidatePath('/dashboard/radar');
    return { ok: true, companyId, plattform: result.snapshot.plattform, name: result.company.name, karriere, jobs };
}

// ── Chancen ──────────────────────────────────────────────────────────────

export async function createOpportunityAction(formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    const id = createOpportunity({
        company_id: companyId,
        typ: formData.get('typ'),
        titel: formData.get('titel'),
        quell_url: formData.get('quell_url'),
        quelle: formData.get('quelle'),
        veroeffentlicht_am: formData.get('veroeffentlicht_am'),
        frist: formData.get('frist'),
        stunden_woche: formData.get('stunden_woche'),
        remote_anteil: formData.get('remote_anteil'),
        standort: formData.get('standort'),
        gehalt_angabe: formData.get('gehalt_angabe'),
        stack_erkannt: formData.get('stack_erkannt'),
    });
    rescoreOpportunity(id); // regelbasiertes Scoring direkt berechnen
    revalidatePath(`/dashboard/radar/${companyId}`);
}

export async function setOpportunityStatusAction(formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const status = formData.get('status');
    const companyId = Number(formData.get('company_id'));
    setOpportunityStatus(id, status, formData.get('grund') || '');
    // Bei „beworben" die Doppelansprache-Sperre der anderen Pipeline setzen.
    if (status === 'beworben') {
        const pipeline = formData.get('pipeline') || 'bewerbung';
        addOutreachBlock(companyId, pipeline, `Chance #${id} beworben`);
    } else if (status === 'absage') {
        liftBlocksAfterAbsage(companyId);
    }
    revalidatePath(`/dashboard/radar/${companyId}`);
    revalidatePath('/dashboard/radar');
}

export async function deleteOpportunityAction(formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    deleteOpportunity(Number(formData.get('id')));
    revalidatePath(`/dashboard/radar/${companyId}`);
}

// Merkliste: Firma auf die kuratierte Bewerbungs-Reihenfolge legen/entfernen.
export async function toggleMerklisteAction(formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    toggleMerk(id, formData.get('on') === '1');
    revalidatePath('/dashboard/radar');
    revalidatePath('/dashboard/radar/merkliste');
    if (id) revalidatePath(`/dashboard/radar/${id}`);
}

// Neue Reihenfolge der Merkliste persistieren (Drag-&-Drop; Array oben zuerst).
export async function reorderMerklisteAction(orderedIds) {
    await requireAdmin();
    if (!Array.isArray(orderedIds)) return;
    reorderMerkliste(orderedIds);
    revalidatePath('/dashboard/radar/merkliste');
}

// Dubletten in die gewählte Sieger-Firma zusammenführen.
export async function mergeCompaniesAction(formData) {
    await requireAdmin();
    const survivor = Number(formData.get('survivor'));
    const others = formData.getAll('ids').map(Number).filter((id) => id && id !== survivor);
    if (survivor && others.length) mergeCompanies(survivor, others);
    revalidatePath('/dashboard/radar/duplikate');
    revalidatePath('/dashboard/radar');
    if (survivor) revalidatePath(`/dashboard/radar/${survivor}`);
}

// Testseite „Weitere Quellen“: eine Quelle abfragen und markieren, was schon im
// Radar steht. Liest nur — legt nichts an.
export async function probeJobSourceAction({ source = '', q = '', limit = 25, devOnly = true, more = false, next = '' } = {}) {
    await requireAdmin();
    const res = await searchJobSource(String(source), { q, limit, devOnly, more, next });
    if (!res.ok) return source === 'theirstack' ? { ...res, credits: await getTheirStackCredits() } : res;
    const marks = annotateKnownJobs(res.jobs);
    const jobs = res.jobs.map((j, i) => ({ ...j, ...marks[i] }));
    const de = jobs.filter((j) => !j.country || /^(de|deu|germany|deutschland)$/i.test(j.country));
    return {
        ok: true, jobs,
        stats: {
            total: jobs.length, de: de.length, filtered: res.filtered || 0,
            neu: jobs.filter((j) => !j.known).length,
            firma: jobs.filter((j) => j.known === 'firma').length,
            stelle: jobs.filter((j) => j.known === 'stelle').length,
            mitDomain: jobs.filter((j) => j.companyDomain).length,
            mitBeschreibung: jobs.filter((j) => j.description).length,
        },
        meta: res.meta,
        // TheirStack: Kontostand nach der Abfrage neu lesen (kostenlos).
        credits: source === 'theirstack' ? await getTheirStackCredits() : undefined,
    };
}

// Weitere Quellen: angehakte Stellen ins Radar übernehmen (Firma + Chance).
export async function importExternalJobsAction({ source = '', jobs = [] } = {}) {
    await requireAdmin();
    const list = (Array.isArray(jobs) ? jobs : []).slice(0, 100);
    const res = importExternalJobs(list, String(source));
    revalidatePath('/dashboard/radar');
    return { ok: true, ...res };
}

// Firmennamen-Prüfung: Vorschläge live ermitteln (Startseite + Impressum, robots-
// konform, gedrosselt, höchstens 8 Firmen pro Aufruf).
export async function suggestCompanyNamesAction(items = []) {
    await requireAdmin();
    const out = {};
    for (const it of (Array.isArray(items) ? items : []).slice(0, 8)) {
        const id = Number(it?.id);
        const domain = String(it?.domain || '').trim();
        if (!id || !domain) continue;
        try { out[id] = await suggestCompanyName(domain); } catch { out[id] = { ok: false, error: 'Fehler beim Abruf.' }; }
        await new Promise((r) => setTimeout(r, 400));
    }
    return out;
}

// Firmennamen übernehmen (nur angehakte Zeilen).
export async function renameCompaniesAction(entries = []) {
    await requireAdmin();
    const changed = renameCompanies((Array.isArray(entries) ? entries : []).map((e) => ({ id: Number(e?.id), name: String(e?.name || '') })));
    revalidatePath('/dashboard/radar/namen');
    revalidatePath('/dashboard/radar');
    return { ok: true, changed };
}

// Stellen-Dubletten in die gewählte Sieger-Stelle zusammenführen.
export async function mergeOpportunitiesAction(formData) {
    await requireAdmin();
    const survivor = Number(formData.get('survivor'));
    const others = formData.getAll('ids').map(Number).filter((id) => id && id !== survivor);
    if (survivor && others.length) mergeOpportunities(survivor, others);
    revalidatePath('/dashboard/radar/duplikate');
    revalidatePath('/dashboard/radar');
}

// Hinweis beim manuellen Anlegen: gibt es diese Stelle schon?
export async function checkOpportunityDuplicateAction({ companyId = 0, titel = '', url = '' } = {}) {
    await requireAdmin();
    return findDuplicateOpportunity({ companyId: Number(companyId), titel: String(titel).slice(0, 300), url: String(url).slice(0, 1000) });
}

// Firma manuell verwerfen (kein Interesse) — mit Grund, landet im Verworfen-Tab.
export async function verwerfenCompanyAction(formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    verwerfenCompany(id, formData.get('grund') || '');
    revalidatePath('/dashboard/radar');
    revalidatePath(`/dashboard/radar/${id}`);
}

// Schnell als „beworben" markieren: vorhandene offene Chance nutzen, sonst eine
// Initiativbewerbung anlegen; Status → beworben + Doppelansprache-Sperre.
export async function markBeworbenAction(formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const company = getCompany(id);
    if (!company) return;
    const OPEN = ['neu', 'geprueft', 'shortlist'];
    // Die Chance mit Freigabe zuerst, damit ein späterer Freigabe-Status (Absage) sie trifft.
    const opps = (company.opportunities || []).filter((o) => OPEN.includes(o.status));
    const open = opps.find((o) => o.share_id) || opps[0];
    let oppId;
    let pipeline;
    if (open) {
        oppId = open.id;
        pipeline = open.pipeline || (open.typ === 'freelance' ? 'akquise' : 'bewerbung');
    } else {
        oppId = createOpportunity({ company_id: id, titel: 'Bewerbung', typ: 'initiativ', status: 'neu' });
        pipeline = 'bewerbung';
    }
    setOpportunityStatus(oppId, 'beworben');
    addOutreachBlock(id, pipeline, `Firma als beworben markiert (Chance #${oppId})`);
    revalidatePath('/dashboard/radar');
    revalidatePath(`/dashboard/radar/${id}`);
}

// Discovery: BuiltWith-CSV importieren → Firmen + Kontakte + Tech-Snapshot + Lead-Prio.
export async function importBuiltWithAction(prevState, formData) {
    await requireAdmin();
    const file = formData.get('file');
    if (!file || typeof file.text !== 'function' || !file.size) return { error: 'Keine CSV-Datei ausgewählt.' };
    let text = '';
    try { text = await file.text(); } catch { return { error: 'Datei nicht lesbar.' }; }
    const rows = parseBuiltWithCsv(text);
    if (!rows.length) return { error: 'CSV leer oder Header nicht erkannt (Root Domain, eCommerce Platform …).' };
    const res = importBuiltWith(rows);
    revalidatePath('/dashboard/radar');
    return { ok: true, ...res };
}

// Domain-/URL-Liste importieren (z. B. PublicWWW-Marker-Export). Schneller Bulk-
// Import ohne Crawling; der Plattform-Hinweis kommt aus dem gesuchten Marker,
// verifiziert wird per Batch-Re-Scan.
export async function importDomainListAction(prevState, formData) {
    await requireAdmin();
    const file = formData.get('file');
    let text = (formData.get('domains') || '').toString();
    if ((!text || !text.trim()) && file && typeof file.text === 'function' && file.size) {
        try { text = await file.text(); } catch { /* ignore */ }
    }
    const domains = parseDomainList(text);
    if (!domains.length) return { error: 'Keine Domains erkannt (Liste/Datei leer?).' };
    const hint = (formData.get('plattform') || '').toString();
    const plattformHint = ['shopware6', 'shopware5', 'shopify'].includes(hint) ? hint : '';
    const typ = (formData.get('typ') || '').toString() === 'agentur' ? 'agentur' : 'inhouse_shop';
    const source = typ === 'agentur' ? 'partnerverzeichnis' : 'publicwww';
    const res = importDomainList(domains, { plattformHint, source, typ });
    revalidatePath('/dashboard/radar');
    return { ok: true, found: domains.length, ...res };
}

// Common-Crawl-Discovery (Prototyp): Domains gegen das CC-Archiv prüfen (ohne die
// Live-Seiten zu belasten) und Shopware/Shopify-Treffer ins Radar importieren.
export async function ccDiscoverAction(prevState, formData) {
    await requireAdmin();
    const raw = (formData.get('domains') || '').toString();
    const domains = [...new Set(raw.split(/[\s,;]+/).map((d) => d.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
    if (!domains.length) return { error: 'Keine Domains angegeben.' };
    let checked = 0; let imported = 0; let sw5 = 0; let sw6 = 0; let shopify = 0; let noCopy = 0; let other = 0; let archived = 0;
    const results = [];
    for (const d of domains) {
        checked += 1;
        let det;
        try { det = await ccDetect(d); } catch { det = { ok: false, reason: 'Fehler' }; }
        if (!det.ok) { noCopy += 1; results.push({ domain: d, outcome: det.reason || 'keine Kopie' }); }
        else {
            const plat = det.plattform || 'unbekannt';
            const isTarget = plat.startsWith('shopware') || plat === 'shopify';
            if (!isTarget) { other += 1; results.push({ domain: d, outcome: plat }); }
            else {
                const findings = [];
                if (det.version_eol) findings.push({ typ: 'eol_version', schwere: 'hoch', titel: 'Shopware 5 (EOL)', beschreibung: 'Aus Common-Crawl-Archiv als Shopware 5 erkannt — Migrations-Aufhänger; per Re-Scan live verifizieren.', beleg_url: `https://${d}`, verwendbar_als: 'akquise_aufhaenger' });
                const id = saveDiscovery(d, det, findings, 'commoncrawl');
                if (!id) { archived += 1; results.push({ domain: d, outcome: 'archiviert (übersprungen)' }); }
                else {
                    imported += 1;
                    if (plat === 'shopware5') sw5 += 1; else if (plat === 'shopware6') sw6 += 1; else if (plat === 'shopify') shopify += 1;
                    results.push({ domain: d, outcome: `${plat}${det.version ? ` ${det.version}` : ''}` });
                }
            }
        }
        await new Promise((res) => setTimeout(res, 250));
    }
    revalidatePath('/dashboard/radar');
    return { ok: true, checked, imported, sw5, sw6, shopify, noCopy, other, archived, results };
}

// Batch-Re-Scan: pro Aufruf ein Häppchen Domains live fingerprinten (gedrosselt,
// robots-konform) und die Realität korrigieren. Client ruft in Schleife auf.
export async function rescanBatchAction(prevState, formData) {
    await requireAdmin();
    const limit = Math.min(8, Math.max(1, Number(formData.get('limit')) || 5));
    const mode = formData.get('mode') === 'all' ? 'all' : 'unscanned';
    const targets = getCompaniesToRescan({ limit, mode });
    const results = [];
    for (const t of targets) {
        let fp;
        try { fp = await fingerprintUrl(`https://${t.domain}`); } catch { fp = { ok: false }; }
        const r = applyRescan(t.id, fp);
        results.push({ domain: t.domain, outcome: r.outcome, plattform: r.plattform || '' });
        await new Promise((res) => setTimeout(res, 400)); // höflich zwischen den Domains
    }
    revalidatePath('/dashboard/radar');
    return { ok: true, scanned: results.length, remaining: countCompaniesToRescan(mode), results };
}

// Aufräumen: vor dem Relevanzfilter importierte, unbearbeitete Chancen (Karriereseite/BA) verwerfen.
export async function discardIrrelevantCareerOppsAction() {
    await requireAdmin();
    const { discarded, archived } = discardIrrelevantCareerOpps();
    revalidatePath('/dashboard/radar');
    return { ok: true, discarded, archived };
}

// Reparatur: vom Relevanzfilter zu streng aussortierte Stellen/Arbeitgeber zurückholen.
export async function restoreRelevanceMisfiresAction() {
    await requireAdmin();
    const res = restoreRelevanceMisfires();
    revalidatePath('/dashboard/radar');
    return { ok: true, ...res };
}

// Reparatur: von der alten Re-Scan-Regel fälschlich deaktivierte Firmen reaktivieren.
export async function reactivateWronglyDeactivatedAction() {
    await requireAdmin();
    const n = reactivateWronglyDeactivated();
    revalidatePath('/dashboard/radar');
    return { ok: true, reactivated: n };
}

// Bundesagentur-Jobsuche → Job-Chancen (Arbeitgeber + Ort). Offizielle API.
export async function searchBaJobsAction(prevState, formData) {
    await requireAdmin();
    const was = ((formData.get('was') || 'Shopware').toString().trim()) || 'Shopware';
    const wo = (formData.get('wo') || '').toString().trim();
    const umkreis = (formData.get('umkreis') || '').toString().trim();
    const size = Math.min(100, Math.max(10, Number(formData.get('size')) || 50));
    const r = await searchArbeitsagentur({ was, wo, umkreis, size });
    if (!r.ok) return { error: r.error || 'Bundesagentur-Suche fehlgeschlagen.' };
    const res = importJobPostings(r.jobs, { quelle: 'bundesagentur' });
    revalidatePath('/dashboard/radar');
    return { ok: true, total: r.total, found: r.jobs.length, ...res };
}

// BA-Detailabruf: Stellenbeschreibung einer Job-Chance nachladen (fürs Anschreiben).
export async function fetchBaDetailAction(formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const companyId = Number(formData.get('company_id'));
    const opp = getOpportunity(id);
    if (opp && opp.ba_refnr) {
        const d = await fetchJobDetail(opp.ba_refnr);
        if (d.ok) setOpportunityDescription(id, d.beschreibung, d.verguetung);
    }
    if (companyId) revalidatePath(`/dashboard/radar/${companyId}`);
}

// Feature 2: Batch-Karriereseiten-Scan — sammelt Shopware-Stellen aus den eigenen
// Karriereseiten der Firmen (legitim) als Job-Chancen. Häppchen.
export async function jobScanBatchAction(prevState, formData) {
    await requireAdmin();
    const limit = Math.min(8, Math.max(1, Number(formData.get('limit')) || 5));
    const targets = getCompaniesForJobScan({ limit });
    const results = [];
    let jobsAdded = 0; let jobsIrrelevant = 0;
    for (const t of targets) {
        let res = { ok: false, jobs: [] };
        try { res = await scrapeCareerJobs(t.karriere_url); } catch { /* egal */ }
        let added = 0; let irrelevant = 0;
        if (res.ok && res.jobs && res.jobs.length) {
            const imp = importCareerJobs(t.id, res.jobs);
            added = imp.added; irrelevant = imp.irrelevant; jobsAdded += added; jobsIrrelevant += irrelevant;
        }
        markJobScanned(t.id);
        results.push({ id: t.id, added, irrelevant, found: (res.jobs && res.jobs.length) || 0, widget: res.widget || '' });
        await new Promise((r) => setTimeout(r, 400));
    }
    revalidatePath('/dashboard/radar');
    return { ok: true, scanned: results.length, jobsAdded, jobsIrrelevant, remaining: countCompaniesForJobScan(), results };
}

// Phase 3A: Stellen von der Karriereseite der Firma ziehen und als Chancen anlegen.
export async function scrapeCareerJobsAction(prevState, formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    const company = getCompany(companyId);
    if (!company) return { error: 'Firma nicht gefunden.' };
    if (!company.karriere_url) return { error: 'Keine Karriere-URL hinterlegt — erst scannen oder in „Bearbeiten" setzen.' };
    const res = await scrapeCareerJobs(company.karriere_url);
    if (!res.ok) return { error: res.error };
    const filter = formData.get('alle') !== '1'; // „alle übernehmen“ = Relevanzfilter aus
    const { added, skipped, reactivated, irrelevant, ausgefiltert } = importCareerJobs(companyId, res.jobs, { filter });
    revalidatePath(`/dashboard/radar/${companyId}`);
    return { ok: true, found: res.jobs.length, added, skipped, reactivated, irrelevant, ausgefiltert, source: res.source, widget: res.widget };
}

// One-Click: Chance → vorbefüllte Freigabe (Anschreiben + Token-Link) und direkt
// zur Freigabe-Bearbeitung springen, wo René sie feinschleift und teilt.
async function autoFetchJobText(shareId) {
    try {
        const share = getShare(shareId);
        const ctx = getRadarContextForShare(shareId);
        if (!share || share.job_text || !ctx?.quell_url) return;
        const r = await fetchJobText({ url: ctx.quell_url, companyDomains: [share.website, ctx.domain, ctx.karriere_url].filter(Boolean), title: ctx.titel });
        if (!r.ok) return;
        setShareJobText(shareId, { text: r.text, url: r.url, source: r.source, at: new Date().toISOString().slice(0, 10) });
        syncOpportunityJobText(shareId, r.text);
    } catch { /* Einlesen ist Komfort — die Freigabe entsteht trotzdem */ }
}

export async function createFreigabeFromOpportunityAction(formData) {
    await requireAdmin();
    const oppId = Number(formData.get('id'));
    const companyId = Number(formData.get('company_id'));
    const res = createShareFromOpportunity(oppId);
    revalidatePath(`/dashboard/radar/${companyId}`);
    if (!res) redirect(`/dashboard/radar/${companyId}`);
    // Neue Freigabe ohne Stellentext → gleich einlesen (BA-API / Firmen-Website;
    // Portale nie). Scheitert es, bleibt der Link zum manuellen Einlesen stehen.
    if (!res.existing) await autoFetchJobText(res.id);
    // Stellentext ist eingelesen → direkt zum Anschreiben-Assistenten.
    redirect(`/dashboard/dokumente/freigaben/${res.id}#anschreiben`);
}

// ── Kontakte ─────────────────────────────────────────────────────────────

export async function addContactAction(formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    addContact({
        company_id: companyId, name: formData.get('name'), rolle: formData.get('rolle'),
        email: formData.get('email'), telefon: formData.get('telefon'),
        linkedin_url: formData.get('linkedin_url'), ist_entscheider: formData.get('ist_entscheider') ? 1 : 0,
        quelle: formData.get('quelle'),
    });
    revalidatePath(`/dashboard/radar/${companyId}`);
}

export async function deleteContactAction(formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    deleteContact(Number(formData.get('id')));
    if (companyId) revalidatePath(`/dashboard/radar/${companyId}`);
    revalidatePath('/dashboard/radar'); // DSGVO-Löschliste in der Übersicht aktualisieren
}

// Art. 14 DSGVO: Erstkontakt-Info als gesendet/offen markieren.
export async function markArt14SentAction(formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    markArt14Sent(Number(formData.get('id')), formData.get('sent') === '1');
    if (companyId) revalidatePath(`/dashboard/radar/${companyId}`);
}

// Arbeitgeber-Recherche speichern (manuelle kununu-Funde + korrigierte Firmenidentität).
export async function saveArbeitgeberInfoAction(formData) {
    await requireAdmin();
    const companyId = Number(formData.get('company_id'));
    setArbeitgeberInfo(companyId, {
        rechtsform: formData.get('rechtsform'), handelsregister: formData.get('handelsregister'),
        ust_id: formData.get('ust_id'), geschaeftsfuehrer: formData.get('geschaeftsfuehrer'),
        kununu_url: formData.get('kununu_url'), kununu_score: formData.get('kununu_score'),
        kununu_gehalt: formData.get('kununu_gehalt'),
    });
    if (companyId) revalidatePath(`/dashboard/radar/${companyId}`);
}

// Stellen-Check in Häppchen: sind die erfassten Stellen noch ausgeschrieben?
// Offline-Stellen werden verworfen; optional wird die Firma archiviert, wenn
// keine offene/laufende Chance mehr übrig ist. Mit company_id nur diese Firma.
export async function stellenCheckBatchAction(prevState, formData) {
    await requireAdmin();
    const limit = Math.min(8, Math.max(1, Number(formData.get('limit')) || 4));
    const companyId = Number(formData.get('company_id')) || 0;
    const archiveEmpty = formData.get('archive') !== '0';
    const targets = getCompaniesForStellenCheck({ limit, companyId });
    const results = [];
    for (const c of targets) {
        const opps = getStellenCheckOpps(c.id);
        let checks = [];
        try { checks = await checkCompanyJobs(c, opps); } catch { checks = []; }
        const { offline, archived } = applyStellenCheck(c.id, checks, { archiveEmpty });
        results.push({
            id: c.id, name: c.name || c.domain || `#${c.id}`, checked: checks.length, offline, archived,
            online: checks.filter((x) => x.state === 'online').length,
            unklar: checks.filter((x) => x.state === 'unklar').length,
        });
        await new Promise((r) => setTimeout(r, 300));
    }
    revalidatePath('/dashboard/radar');
    if (companyId) revalidatePath(`/dashboard/radar/${companyId}`);
    return { ok: true, scanned: results.length, remaining: companyId ? 0 : countCompaniesForStellenCheck(), results };
}
