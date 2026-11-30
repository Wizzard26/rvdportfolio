import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiPlus, FiExternalLink, FiLock, FiTrash2, FiShield, FiUploadCloud, FiArchive, FiRotateCcw, FiCheckCircle, FiBookmark, FiGitMerge, FiSlash, FiEdit3, FiSearch } from 'react-icons/fi';
import { getCompanies, getOpportunities, getContactsDueForDeletion, countCompaniesToRescan, countWronglyDeactivated, countIrrelevantCareerOpps, countRelevanceMisfires, countCompanies, countCompaniesForJobScan, countMerkliste, countDuplicateGroups, countSuspiciousCompanyNames, countCompaniesForStellenCheck, RADAR_SORTS, SEIT_FILTER } from '@/lib/content/radarStore';
import { deleteCompanyAction, deleteContactAction, archiveCompanyAction, markBeworbenAction, verwerfenCompanyAction, toggleMerklisteAction } from '@/lib/content/radarActions';
import RadarRowActions from '@/components/analytics/RadarRowActions';
import { formatNumber } from '@/lib/analytics/format';
import StatTile from '@/components/analytics/StatTile';
import RadarScanForm from '@/components/analytics/RadarScanForm';
import RadarImportForm from '@/components/analytics/RadarImportForm';
import RadarBatchRescan from '@/components/analytics/RadarBatchRescan';
import RadarCcDiscover from '@/components/analytics/RadarCcDiscover';
import RadarListImport from '@/components/analytics/RadarListImport';
import RadarJobScan from '@/components/analytics/RadarJobScan';
import RadarBaSearch from '@/components/analytics/RadarBaSearch';
import RadarStellenCheck from '@/components/analytics/RadarStellenCheck';

export const dynamic = 'force-dynamic';

const NEU_MS = 7 * 24 * 60 * 60 * 1000; // „neu"-Badge: in den letzten 7 Tagen hinzugefügt

// Kurzes Datum (TT.MM.JJ) in deutscher Zeit; 0/leer → null.
function shortDate(ts) {
    if (!ts) return null;
    return new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' });
}

const TYP_LABEL = {
    inhouse_shop: 'Inhouse-Shop', agentur: 'Agentur', hersteller: 'Hersteller',
    dienstleister: 'Dienstleister', unbekannt: 'unbekannt',
};
const PLAT_LABEL = {
    shopware6: 'Shopware 6', shopware5: 'Shopware 5', shopware: 'Shopware', shopify: 'Shopify',
    woocommerce: 'WooCommerce', magento: 'Magento', oxid: 'Oxid', custom: 'Custom', unbekannt: '—',
};
const QUELLE_LABEL = {
    manuell: 'manuell', scan: 'Scan', builtwith: 'BuiltWith', publicwww: 'PublicWWW',
    bundesagentur: 'Bundesagentur', partnerverzeichnis: 'Partnerverzeichnis', commoncrawl: 'Common Crawl', liste: 'Liste',
    jobsdb: 'jobs-database.de', nomado: 'Nomado24', theirstack: 'TheirStack',
};
const EIGNUNG = {
    bewerbung: { label: 'Bewerbung', cls: 'an-badge--ok', title: 'Inhouse-Team / Agentur / Karriereseite → Bewerbung lohnt' },
    akquise: { label: 'Akquise', cls: 'an-badge--warn', title: 'Shop ohne Inhouse-Team oder EOL-Plattform → Akquise/Migration lohnt' },
    beides: { label: 'Bew. + Akq.', cls: '', title: 'Signale für beides — Bewerbung und Akquise denkbar' },
    unklar: { label: '?', cls: '', title: 'Zu wenig Signal — per Re-Scan (Karriereseite/Inhouse) klären' },
};

// Tabs = primäre Sichten. Jeder Tab setzt Status/Eignung/Beworben; Suche/Plattform/
// PLZ/Typ/Quelle bleiben als Feinfilter je Tab. So bleibt die Liste übersichtlich,
// ohne die Filtermöglichkeiten zu verlieren.
// Triage-Tabs (Aktive/Bewerbung/Akquise) blenden bereits gemerkte Firmen aus,
// damit große Arbeitslisten nicht durch schon eingeplante Stellen verwässert
// werden — die stehen kuratiert in der Merkliste.
const TABS = [
    { key: 'alle', label: 'Aktive', preset: { status: 'aktiv', merk: 'nein' } },
    { key: 'bewerbung', label: 'Bewerbung', preset: { status: 'aktiv', eignung: 'bewerbung', merk: 'nein' } },
    { key: 'akquise', label: 'Akquise', preset: { status: 'aktiv', eignung: 'akquise', merk: 'nein' } },
    // Beworben = laufende Prozesse (verschwinden nie still); Absage = abgeschlossen,
    // per Archivieren/Verwerfen wegsortierbar.
    { key: 'beworben', label: 'Beworben', preset: { status: 'alle', beworben: 'ja' } },
    { key: 'absage', label: 'Absage', preset: { status: 'offen', beworben: 'absage' } },
    { key: 'archiviert', label: 'Archiviert', preset: { status: 'archiviert' } },
    { key: 'verworfen', label: 'Verworfen', preset: { status: 'verworfen' } },
];

export default async function RadarPage({ searchParams }) {
    await requireAdminPage();
    const sp = await searchParams;
    const q = (sp?.q || '').toString();
    const typ = (sp?.typ || '').toString();
    const plattform = (sp?.plattform || '').toString();
    const plz = (sp?.plz || '').toString();
    const quelle = (sp?.quelle || '').toString();
    const seit = SEIT_FILTER[sp?.seit] ? sp.seit.toString() : '';
    const sort = RADAR_SORTS[sp?.sort] ? sp.sort.toString() : '';

    // Feinfilter (gelten in jedem Tab, fließen auch in die Tab-Zähler ein).
    const sec = { q, typ, plattform, plz, quelle, seit };
    const tabKey = TABS.find((t) => t.key === sp?.tab)?.key || 'alle';
    const preset = TABS.find((t) => t.key === tabKey).preset;
    const { status = 'aktiv', eignung = '', beworben = '', merk = '' } = preset;
    const tabCounts = Object.fromEntries(TABS.map((t) => [t.key, countCompanies({ ...sec, ...t.preset })]));

    const PAGE_SIZE = 50;
    const total = tabCounts[tabKey];
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(pages, Math.max(1, parseInt(sp?.page, 10) || 1));
    const companies = getCompanies({ ...sec, status, eignung, beworben, merk, sort: sort || 'standard', limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });

    const opps = getOpportunities({});
    const dueContacts = getContactsDueForDeletion(14);
    const unscanned = countCompaniesToRescan('unscanned');
    const wrongDeactivated = countWronglyDeactivated();
    const irrelevantOpps = countIrrelevantCareerOpps();
    const relevanceMisfires = countRelevanceMisfires();
    const jobScanPending = countCompaniesForJobScan();
    const merkCount = countMerkliste();
    const dupGroups = countDuplicateGroups();
    const nameIssues = countSuspiciousCompanyNames();
    const stellenCheckPending = countCompaniesForStellenCheck();
    const jetzt = Date.now();

    const prioClass = (s) => (s >= 70 ? 'an-badge--ok' : s >= 40 ? 'an-badge--warn' : '');
    // Query-String für Pagination/Tab-Links (aktuellen Tab + Feinfilter behalten).
    const qs = (over = {}) => {
        const o = { tab: tabKey, ...sec, sort, page, ...over };
        const parts = Object.entries(o).filter(([k, v]) => v !== '' && v != null && !(k === 'page' && Number(v) <= 1) && !(k === 'tab' && v === 'alle')).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
        return parts.length ? `?${parts.join('&')}` : '?';
    };

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <h1>Radar</h1>
                    <p>Bewerbungs- & Akquise-Listen · {formatNumber(companies.length)} Firmen, {formatNumber(opps.length)} Chancen</p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Link href="/dashboard/radar/merkliste" className="an-btn-secondary"><FiBookmark aria-hidden="true" /> Merkliste{merkCount ? ` (${formatNumber(merkCount)})` : ''}</Link>
                    {dupGroups > 0 && <Link href="/dashboard/radar/duplikate" className="an-btn-secondary"><FiGitMerge aria-hidden="true" /> Duplikate ({formatNumber(dupGroups)})</Link>}
                    {nameIssues > 0 && <Link href="/dashboard/radar/namen" className="an-btn-secondary"><FiEdit3 aria-hidden="true" /> Firmennamen prüfen ({formatNumber(nameIssues)})</Link>}
                    <Link href="/dashboard/radar/quellen" className="an-btn-secondary"><FiSearch aria-hidden="true" /> Weitere Quellen</Link>
                    <Link href="/dashboard/radar/new" className="an-btn-secondary"><FiPlus aria-hidden="true" /> Manuell anlegen</Link>
                </div>
            </div>

            <section className="an-card an-full">
                <h2>Shop-/Firmen-URL scannen</h2>
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    URL einfügen, Typ wählen → der Fingerprinter holt die Seite (robots-konform, kein Browser) und legt die Firma
                    automatisch an: Plattform &amp; Version, Inhouse-/Agentur-Indizien, Karriereseite, Ansprechpartner aus dem
                    Impressum und technische Findings als Anschreiben-Aufhänger. Kontakt geht immer von Hand raus.
                </p>
                <RadarScanForm />
            </section>

            <section className="an-card an-full">
                <h2><FiUploadCloud aria-hidden="true" /> Discovery-Import</h2>
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    Externe Listen als Saat einlesen → Firmen + Lead-Prio, dedupliziert per Domain. Kein Crawling.
                    Danach <strong>Re-Scan</strong> für Live-Verifikation (Plattform bestätigen, Karteileichen/weg-migrierte aussortieren, Karriereseite + Kontakt).
                </p>

                <h3 style={{ margin: '4px 0 6px', fontSize: '1rem' }}>① BuiltWith-CSV (reich: Kontakt, Umsatz, Payment …)</h3>
                <RadarImportForm />

                <h3 style={{ margin: '18px 0 6px', fontSize: '1rem' }}>② Domain-/URL-Liste (Shops via PublicWWW · Agenturen via Partnerverzeichnis)</h3>
                <p className="an-card-note" style={{ margin: '0 0 8px' }}>
                    <strong>Shops:</strong> in PublicWWW nach dem Marker suchen (SW6 = <code>/bundles/storefront/</code>, SW5 = <code>engine/Shopware</code>),
                    Land <strong>DE</strong>, nach Popularität sortiert → Liste einfügen, Plattform-Hinweis wählen.<br />
                    <strong>Agenturen:</strong> Domains aus dem <strong>Shopware-Partnerverzeichnis</strong> (shopware.com/partner) kopieren und Typ „Agentur" wählen →
                    Eignung „Bewerbung"; der Job-Scan findet danach deren offene Shopware-Stellen. Kontakt/Version holt der Re-Scan.
                </p>
                <RadarListImport />

                <div style={{ marginTop: 18 }}>
                    <p className="an-card-note" style={{ margin: '0 0 8px' }}>Live-Re-Scan (gedrosselt, robots-konform):</p>
                    <RadarBatchRescan pendingCount={unscanned} wrongCount={wrongDeactivated} />
                </div>
                <div style={{ marginTop: 18 }}>
                    <p className="an-card-note" style={{ margin: '0 0 8px' }}>
                        <strong>Stellen-Suche Bundesagentur für Arbeit</strong> (offizielle API) → Anzeigen als Job-Chancen mit Arbeitgeber + Ort.
                        Der Arbeitgeber wird als Firma angelegt (Eignung „Bewerbung"), dedupliziert.
                    </p>
                    <RadarBaSearch />
                </div>
                <div style={{ marginTop: 18 }}>
                    <p className="an-card-note" style={{ margin: '0 0 8px' }}>
                        <strong>Karriereseiten-Scan</strong> der bereits erfassten Firmen → zusätzliche Stellen direkt von den Firmen (ergänzt die BA-Suche).
                    </p>
                    <RadarJobScan pendingCount={jobScanPending} irrelevantCount={irrelevantOpps} misfires={relevanceMisfires} />
                </div>
                <details style={{ marginTop: 16 }}>
                    <summary className="an-btn-secondary an-btn-small" style={{ display: 'inline-block' }}>Common-Crawl-Discovery (Prototyp)</summary>
                    <p className="an-card-note" style={{ margin: '10px 0 8px' }}>
                        Domains gegen das öffentliche <strong>Common-Crawl-Archiv</strong> prüfen — die Plattform kommt aus der
                        archivierten Startseite, <strong>ohne die Live-Seite zu belasten</strong>. Treffer landen direkt im Radar
                        (dedupliziert). Grenzen: CC ist nicht vollständig/tagesaktuell; headless/CDN-Shops ohne HTML-Marker rutschen durch.
                        Für echte <strong>Massen-Enumeration</strong> den CC-Columnar-Index (Athena) mit Marker-Query nutzen und den
                        Domain-Export oben als CSV importieren.
                    </p>
                    <RadarCcDiscover />
                </details>
            </section>

            <section className="an-card an-full">
                <h2>Stellen-Check</h2>
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    Prüft, ob die erfassten Stellen noch ausgeschrieben sind: Bundesagentur-Anzeigen über die offizielle API,
                    Stellen von Firmen-Karriereseiten durch erneutes Auslesen der Karriereseite. Nicht mehr vorhandene Stellen
                    werden verworfen (Grund + Datum an der Chance), die Firma auf Wunsch archiviert. Gemerkte Firmen, laufende
                    Bewerbungen und Absagen bleiben unangetastet; fremde Jobportal-Links werden nicht abgerufen („unklar").
                    Je Firma höchstens einmal pro Tag. Alles ist über „Reaktivieren" umkehrbar.
                </p>
                <RadarStellenCheck pendingCount={stellenCheckPending} />
            </section>

            <div className="an-tiles">
                <StatTile value={formatNumber(companies.filter((c) => c.typ === 'inhouse_shop').length)} label="Inhouse-Shops" />
                <StatTile value={formatNumber(companies.filter((c) => c.typ === 'agentur').length)} label="Agenturen" />
                <StatTile value={formatNumber(tabCounts.verworfen)} label="Verworfen / Karteileichen" />
                <StatTile value={formatNumber(tabCounts.archiviert)} label="Archiviert" />
            </div>

            {dueContacts.length > 0 && (
                <section className="an-card an-full">
                    <h2><FiShield aria-hidden="true" /> DSGVO – Löschfristen · {formatNumber(dueContacts.length)}</h2>
                    <p className="an-card-note" style={{ marginTop: 0 }}>
                        Kontakte, deren 6-Monats-Löschfrist erreicht ist oder in den nächsten 14 Tagen fällt. Ohne Kontakt/Aktivität
                        löschen (Recht auf Vergessenwerden); bei laufendem Vorgang genügt eine Notiz an der Firma.
                    </p>
                    <div className="an-table-wrap">
                        <table className="an-table">
                            <thead><tr><th>Kontakt</th><th>Firma</th><th>Quelle</th><th>Löschen bis</th><th></th></tr></thead>
                            <tbody>
                                {dueContacts.map((k) => {
                                    const faellig = k.loeschen_am <= jetzt;
                                    return (
                                        <tr key={k.id}>
                                            <td>{k.name || k.email || '—'}</td>
                                            <td><Link href={`/dashboard/radar/${k.company_id}`}>{k.company_name || k.company_domain}</Link></td>
                                            <td className="an-muted">{k.quelle}</td>
                                            <td><span className={`an-badge ${faellig ? 'an-badge--bad' : 'an-badge--warn'}`}>{new Date(k.loeschen_am).toISOString().slice(0, 10)}{faellig ? ' · fällig' : ''}</span></td>
                                            <td>
                                                <form action={deleteContactAction}>
                                                    <input type="hidden" name="id" value={k.id} />
                                                    <input type="hidden" name="company_id" value={k.company_id} />
                                                    <button type="submit" className="an-btn-secondary an-btn-small an-danger" title="Kontakt löschen"><FiTrash2 aria-hidden="true" /> löschen</button>
                                                </form>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            <section className="an-card an-full">
                <div className="an-tabs" style={{ display: 'flex', flexWrap: 'wrap', maxWidth: '100%' }}>
                    {TABS.map((t) => (
                        <Link key={t.key} href={qs({ tab: t.key, page: 1 })} className={`an-tab${t.key === tabKey ? ' is-active' : ''}`}>
                            {t.label} <span className="an-muted" style={{ fontSize: '0.85em' }}>({formatNumber(tabCounts[t.key])})</span>
                        </Link>
                    ))}
                </div>

                <form className="an-filters" style={{ marginBottom: 6 }}>
                    <input type="hidden" name="tab" value={tabKey} />
                    <input name="q" defaultValue={q} placeholder="Suche: Name, Domain, Ort, Thema" className="an-input" />
                    <select name="plattform" defaultValue={plattform}>
                        <option value="">Alle Plattformen</option>
                        {Object.entries(PLAT_LABEL).filter(([v]) => v !== 'unbekannt').map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                    </select>
                    <input name="plz" defaultValue={plz} placeholder="PLZ-Bereich (z. B. 21)" className="an-input" style={{ maxWidth: 160 }} />
                    <select name="typ" defaultValue={typ}>
                        <option value="">Alle Typen</option>
                        {Object.entries(TYP_LABEL).map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                    </select>
                    <select name="quelle" defaultValue={quelle}>
                        <option value="">Alle Quellen</option>
                        {Object.entries(QUELLE_LABEL).map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                    </select>
                    <select name="seit" defaultValue={seit} aria-label="Hinzugefügt">
                        <option value="">Hinzugefügt: jederzeit</option>
                        {Object.entries(SEIT_FILTER).map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                    </select>
                    <select name="sort" defaultValue={sort} aria-label="Sortierung">
                        {Object.entries(RADAR_SORTS).map(([val, o]) => <option key={val} value={val === 'standard' ? '' : val}>Sortierung: {o.label}</option>)}
                    </select>
                    <button type="submit" className="an-btn-secondary an-btn-small">Filtern</button>
                </form>
                <p className="an-muted" style={{ margin: '0 0 12px', fontSize: '0.85em' }}>{formatNumber(total)} Firmen{pages > 1 ? ` · Seite ${page}/${pages}` : ''}</p>

                {companies.length === 0 ? (
                    <p className="an-empty">Noch keine Firmen. Lege oben die erste an.</p>
                ) : (
                    <div className="an-table-wrap">
                        <table className="an-table">
                            <thead><tr><th>Prio</th><th>Firma</th><th>Eignung</th><th>Typ</th><th>Plattform</th><th>Ort</th><th>Chancen</th><th>Hinzugefügt</th><th></th></tr></thead>
                            <tbody>
                                {companies.map((c) => (
                                    <tr key={c.id}>
                                        <td><span className={`an-badge ${prioClass(c.prio_score)}`} title={c.prio_grund || ''}>{formatNumber(c.prio_score || 0)}</span></td>
                                        <td>
                                            <Link href={`/dashboard/radar/${c.id}`}><strong>{c.name || c.domain || '(ohne Name)'}</strong></Link>
                                            {c.beworben_count > 0 && <span className="an-badge an-badge--ok" title={`Hier bereits beworben (${c.beworben_count} ${c.beworben_count === 1 ? 'Chance' : 'Chancen'}) — nicht doppelt bewerben`}> <FiCheckCircle aria-hidden="true" /> beworben</span>}
                                            {!c.beworben_count && c.absage_count > 0 && <span className="an-badge an-badge--warn" title="Bewerbung abgesagt — Doppelansprache-Sperre aufgehoben, erneute Ansprache bewusst entscheiden"> <FiSlash aria-hidden="true" /> Absage</span>}
                                            {c.blocked && <span className="an-badge an-badge--warn" title="Doppelansprache gesperrt"> <FiLock aria-hidden="true" /> gesperrt</span>}
                                            {c.verworfen_grund && <span className="an-badge an-badge--bad" title={c.verworfen_grund}> verworfen</span>}
                                            {c.offline_count > 0 && !c.open_count && !c.beworben_count && <span className="an-badge an-badge--bad" title="Stellen-Check: ausgeschriebene Stelle nicht mehr online"> Stelle offline</span>}
                                            {c.archiviert && c.prio_grund && c.prio_grund !== 'archiviert' ? <div className="an-muted" style={{ fontSize: '0.82em' }}>{c.prio_grund}</div> : null}
                                            {c.domain
                                                ? <div className="an-muted"><a href={`https://${c.domain}`} target="_blank" rel="noopener noreferrer">{c.domain} <FiExternalLink aria-hidden="true" /></a></div>
                                                : <div className="an-muted" style={{ fontSize: '0.82em' }}>ohne Website · Quelle: {QUELLE_LABEL[c.quelle] || c.quelle}</div>}
                                            {(c.umsatz_est > 0 || c.tech_spend_est > 0) && (
                                                <div className="an-muted" style={{ fontSize: '0.82em' }}>
                                                    {c.umsatz_est > 0 ? `Umsatz ~$${formatNumber(c.umsatz_est)}/M` : ''}
                                                    {c.umsatz_est > 0 && c.tech_spend_est > 0 ? ' · ' : ''}
                                                    {c.tech_spend_est > 0 ? `Tech-Spend ~$${formatNumber(c.tech_spend_est)}` : ''}
                                                </div>
                                            )}
                                        </td>
                                        <td><span className={`an-badge ${(EIGNUNG[c.eignung] || EIGNUNG.unklar).cls}`} title={(EIGNUNG[c.eignung] || EIGNUNG.unklar).title}>{(EIGNUNG[c.eignung] || EIGNUNG.unklar).label}</span></td>
                                        <td><span className="an-badge">{TYP_LABEL[c.typ] || c.typ}</span></td>
                                        <td>
                                            {c.plattform && c.plattform !== 'unbekannt'
                                                ? <span className={`an-badge ${c.version_eol ? 'an-badge--warn' : ''}`}>{PLAT_LABEL[c.plattform] || c.plattform}{c.version ? ` ${c.version}` : ''}{c.version_eol ? ' ⚠' : ''}</span>
                                                : <span className="an-muted">nicht erkannt</span>}
                                        </td>
                                        <td style={{ maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis' }} title={[c.plz, c.ort].filter(Boolean).join(' ')}>{[c.plz, c.ort].filter(Boolean).join(' ') || '—'}</td>
                                        <td>{formatNumber(c.opp_count)}{c.new_opp_count > 0 ? <span className="an-badge an-badge--ok" style={{ marginLeft: 4 }} title="In den letzten 7 Tagen gefunden, noch unbearbeitet">{c.new_opp_count === 1 ? 'neue Stelle' : `${c.new_opp_count} neue Stellen`}</span> : ''}{c.beworben_count > 0 ? <span className="an-muted" title="davon laufend beworben"> · {formatNumber(c.beworben_count)} bew.</span> : ''}{c.absage_count > 0 ? <span className="an-muted" title="davon abgesagt"> · {formatNumber(c.absage_count)} Abs.</span> : ''}</td>
                                        <td style={{ whiteSpace: 'nowrap' }} title={c.last_opp_at ? `Letzte Stelle gefunden: ${shortDate(c.last_opp_at)}` : ''}>
                                            {shortDate(c.created_at) || '—'}
                                            {c.created_at > 0 && jetzt - c.created_at < NEU_MS ? <span className="an-badge an-badge--ok" style={{ marginLeft: 4 }}>neu</span> : null}
                                            {c.last_opp_at ? <div className="an-muted" style={{ fontSize: '0.82em' }}>Stelle {shortDate(c.last_opp_at)}</div> : null}
                                        </td>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            <Link href={`/dashboard/radar/${c.id}`} className="an-btn-secondary an-btn-small">Öffnen</Link>
                                            {(c.archiviert || c.verworfen_grund) ? (
                                                <form action={archiveCompanyAction} style={{ display: 'inline', marginLeft: 6 }}>
                                                    <input type="hidden" name="id" value={c.id} />
                                                    <input type="hidden" name="on" value="0" />
                                                    <button type="submit" className="an-icon-btn" title="Reaktivieren (Verwerfen/Archiv aufheben)"><FiRotateCcw /></button>
                                                </form>
                                            ) : (
                                                <>
                                                    <form action={toggleMerklisteAction} style={{ display: 'inline', marginLeft: 6 }}>
                                                        <input type="hidden" name="id" value={c.id} />
                                                        <input type="hidden" name="on" value={c.merk ? '0' : '1'} />
                                                        <button type="submit" className="an-icon-btn" title={c.merk ? 'Auf Merkliste – entfernen' : 'Auf Merkliste setzen'} style={c.merk ? { color: 'var(--adm-accent)' } : undefined}>
                                                            <FiBookmark style={c.merk ? { fill: 'currentColor' } : undefined} />
                                                        </button>
                                                    </form>
                                                    <RadarRowActions
                                                        beworbenAction={markBeworbenAction}
                                                        verwerfenAction={verwerfenCompanyAction}
                                                        id={c.id}
                                                        name={c.name || c.domain || ''}
                                                        showBeworben={!c.beworben_count}
                                                        absage={c.absage_count > 0}
                                                    />
                                                    <form action={archiveCompanyAction} style={{ display: 'inline', marginLeft: 6 }}>
                                                        <input type="hidden" name="id" value={c.id} />
                                                        <input type="hidden" name="on" value="1" />
                                                        <button type="submit" className="an-icon-btn" title="Archivieren (weglegen, nicht löschen)"><FiArchive /></button>
                                                    </form>
                                                </>
                                            )}
                                            <form action={deleteCompanyAction} style={{ display: 'inline', marginLeft: 6 }}>
                                                <input type="hidden" name="id" value={c.id} />
                                                <button type="submit" className="an-icon-btn an-danger" title="Firma löschen"><FiTrash2 /></button>
                                            </form>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {pages > 1 && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                        {page > 1 && <Link href={qs({ page: page - 1 })} className="an-btn-secondary an-btn-small">← Zurück</Link>}
                        <span className="an-muted" style={{ fontSize: '0.85em' }}>Seite {page} / {pages}</span>
                        {page < pages && <Link href={qs({ page: page + 1 })} className="an-btn-secondary an-btn-small">Weiter →</Link>}
                    </div>
                )}
            </section>
        </div>
    );
}
