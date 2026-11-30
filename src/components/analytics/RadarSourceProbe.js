'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { FiDownload, FiExternalLink, FiSearch } from 'react-icons/fi';
import { probeJobSourceAction, importExternalJobsAction } from '@/lib/content/radarActions';

// Stellen aus weiteren Quellen abfragen, sehen was neu ist, und angehakte Stellen
// ins Radar übernehmen (Firma + Chance, mit Dubletten-Schutz).
const KNOWN = {
    stelle: { label: 'Stelle bekannt', cls: 'an-badge--warn' },
    firma: { label: 'Firma bekannt', cls: '' },
    '': { label: 'neu', cls: 'an-badge--ok' },
};

const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('de-DE') : '');

export default function RadarSourceProbe({ sources = [], initialCredits = null }) {
    const firstReady = sources.find((s) => s.ready)?.id || sources[0]?.id || '';
    const [source, setSource] = useState(firstReady);
    const [q, setQ] = useState('Shopware');
    const [limit, setLimit] = useState(25);
    const [devOnly, setDevOnly] = useState(true);
    const [more, setMore] = useState(false);
    const [credits, setCredits] = useState(initialCredits); // TheirStack-Kontostand
    const [lastQuery, setLastQuery] = useState(null); // Parameter der letzten Abfrage (fürs Weiterblättern)
    const [paging, startPaging] = useTransition();
    const [res, setRes] = useState(null);
    const [showRaw, setShowRaw] = useState(false);
    const [picked, setPicked] = useState({}); // Index → angehakt
    const [done, setDone] = useState({}); // Index → Ergebnis der Übernahme
    const [importMsg, setImportMsg] = useState(null);
    const [importing, startImport] = useTransition();
    const [pending, start] = useTransition();
    const current = sources.find((s) => s.id === source);

    const run = (e) => {
        e.preventDefault();
        setImportMsg(null);
        setDone({});
        start(async () => {
            const query = { source, q, limit, devOnly };
            const r = await probeJobSourceAction({ ...query, more });
            setRes(r);
            if (r?.credits) setCredits(r.credits);
            setLastQuery(query);
            setMore(false);
            // Vorauswahl: alles, was nicht schon als Stelle im Radar steht.
            setPicked(r?.ok ? Object.fromEntries(r.jobs.map((j, i) => [i, j.known !== 'stelle'])) : {});
        });
    };

    // Nächste Seite anhängen. Jede Quelle meldet in meta.next, wie es weitergeht:
    // jobs-database = Position im Zwischenspeicher (kostenlos), Nomado24 = Cursor
    // (kostenlos), TheirStack = nächste Seite (kostet wieder Credits).
    const showMore = () => {
        if (!lastQuery || !res?.ok || !res.meta?.next) return;
        const offset = res.jobs.length;
        startPaging(async () => {
            const r = await probeJobSourceAction({ ...lastQuery, next: res.meta.next });
            if (r?.credits) setCredits(r.credits);
            if (!r?.ok) { setImportMsg({ ok: false, text: r?.error || 'Weitere Treffer konnten nicht geladen werden.' }); return; }
            const seen = new Set(res.jobs.map((j) => `${j.source}:${j.id}`));
            const fresh = r.jobs.filter((j) => !seen.has(`${j.source}:${j.id}`));
            setRes((prev) => {
                const jobs = [...prev.jobs, ...fresh];
                return {
                    ...prev, jobs, meta: r.meta,
                    stats: {
                        ...prev.stats,
                        total: jobs.length,
                        filtered: (prev.stats.filtered || 0) + (r.stats.filtered || 0),
                        de: jobs.filter((j) => !j.country || /^(de|deu|germany|deutschland)$/i.test(j.country)).length,
                        neu: jobs.filter((j) => !j.known).length,
                        firma: jobs.filter((j) => j.known === 'firma').length,
                        stelle: jobs.filter((j) => j.known === 'stelle').length,
                        mitDomain: jobs.filter((j) => j.companyDomain).length,
                        mitBeschreibung: jobs.filter((j) => j.description).length,
                    },
                };
            });
            setPicked((p) => ({ ...p, ...Object.fromEntries(fresh.map((j, i) => [offset + i, j.known !== 'stelle'])) }));
            if (!fresh.length) setImportMsg({ ok: true, text: 'Keine neuen Treffer auf der nächsten Seite.' });
        });
    };
    const pageSize = Number(lastQuery?.limit) || 25;
    const isPool = res?.meta?.pool != null; // jobs-database: Treffer im Zwischenspeicher bekannt
    const remaining = isPool ? Math.max(0, res.meta.matches - res.jobs.length) : 0;

    const pickedIdx = res?.ok ? res.jobs.map((_, i) => i).filter((i) => picked[i] && !done[i]) : [];
    const runImport = () => {
        if (!pickedIdx.length) return;
        startImport(async () => {
            const jobs = pickedIdx.map((i) => {
                const { origin, ...j } = res.jobs[i];
                return { ...j, ref: String(i) };
            });
            const r = await importExternalJobsAction({ source, jobs });
            if (!r?.ok) { setImportMsg({ ok: false, text: 'Übernahme fehlgeschlagen.' }); return; }
            setDone((d) => ({ ...d, ...Object.fromEntries(r.items.map((it) => [Number(it.ref), it])) }));
            setImportMsg({
                ok: true,
                text: `${r.newOpps} ${r.newOpps === 1 ? 'Stelle' : 'Stellen'} übernommen · ${r.newCompanies} ${r.newCompanies === 1 ? 'neue Firma' : 'neue Firmen'}${r.known ? ` · ${r.known} schon im Radar (Link ergänzt)` : ''}${r.reactivated ? ` · ${r.reactivated} reaktiviert` : ''}${r.archived ? ` · ${r.archived} bei archivierter Firma übersprungen` : ''}.`,
            });
        });
    };

    return (
        <div>
            <form onSubmit={run} className="an-form" style={{ gap: 12 }}>
                <div className="an-field-row">
                    <label className="an-field"><span>Quelle</span>
                        <select value={source} onChange={(e) => { setSource(e.target.value); setRes(null); if (e.target.value === 'theirstack') setLimit(10); }}>
                            {sources.map((s) => <option key={s.id} value={s.id}>{s.label}{s.ready ? '' : ' (Schlüssel fehlt)'}</option>)}
                        </select></label>
                    <label className="an-field"><span>Suchbegriff</span>
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Shopware" /></label>
                </div>
                <div className="an-field-row" style={{ alignItems: 'end' }}>
                    <label className="an-field"><span>Max. Ergebnisse {source === 'theirstack' && <span className="an-muted">(= verbrauchte Credits)</span>}</span>
                        <input type="number" min="1" max={source === 'theirstack' ? 25 : 100} value={limit} onChange={(e) => setLimit(e.target.value)} className="an-days-input" /></label>
                    <div className="an-form-actions" style={{ marginTop: 0 }}>
                        <button type="submit" className="an-btn-primary" disabled={pending || !current?.ready}>
                            <FiSearch aria-hidden="true" /> {pending ? 'Frage ab …' : 'Stellen abfragen'}
                        </button>
                    </div>
                </div>
                <label className="an-check">
                    <input type="checkbox" checked={devOnly} onChange={(e) => setDevOnly(e.target.checked)} />
                    <span>Nur Entwickler-Stellen <span className="an-muted">— Titel mit Entwickler/Developer/Engineer …{source === 'theirstack' ? ' (filtert schon in der Abfrage, spart Credits)' : ' (nachträglich gefiltert)'}</span></span>
                </label>
                {source === 'jobsdb' && (
                    <label className="an-check">
                        <input type="checkbox" checked={more} onChange={(e) => setMore(e.target.checked)} disabled={res?.meta?.done} />
                        <span>Weitere Seiten aus dem Export nachladen <span className="an-muted">— vergrößert den Vorrat, in dem gesucht wird (nicht die Anzeige); verbraucht Kontingent, je Abfrage bis zu 2.000 Stellen</span></span>
                    </label>
                )}
                {source === 'theirstack' && credits && (
                    <p className={credits.left < 25 ? 'an-form-error' : 'an-card-note'} role="status" style={{ margin: 0 }}>
                        Credits: <strong>{credits.left} von {credits.total} übrig</strong> ({credits.used} verbraucht){credits.renews ? ` · erneuert am ${fmtDate(credits.renews)}` : ''}
                    </p>
                )}
                {current && <p className="an-sf-note" style={{ margin: 0 }}>{current.note}{!current.ready && ` – bitte ${current.keyEnv} in der Server-Konfiguration eintragen.`}</p>}
            </form>

            {!res && <p className="an-sf-note" style={{ marginTop: 12 }}>Nach der Abfrage erscheinen die Stellen mit Haken – über „… ausgewählte ins Radar übernehmen“ legst du sie als Firma + Chance an.</p>}
            {res && !res.ok && <p className="an-form-error" role="status" style={{ marginTop: 12 }}>{res.error}</p>}
            {res?.ok && (
                <div style={{ marginTop: 16 }}>
                    <p className="an-card-note" role="status">
                        <strong>{res.stats.total}</strong> Stellen{res.stats.filtered ? ` (${res.stats.filtered} Nicht-Entwickler ausgeblendet)` : ''} · {res.stats.de} in Deutschland/ohne Land ·{' '}
                        <strong>{res.stats.neu} neu</strong> · {res.stats.firma} bei bekannter Firma · {res.stats.stelle} schon im Radar ·{' '}
                        {res.stats.mitDomain} mit Firmen-Domain · {res.stats.mitBeschreibung} mit Beschreibung
                        {isPool && <><br /><strong>{res.meta.matches.toLocaleString('de-DE')} Treffer im Export</strong>{res.meta.matches > res.jobs.length ? ` – ${res.jobs.length} angezeigt, weitere über „Weitere Treffer anzeigen“ unter der Liste` : ''} · {res.meta.pool.toLocaleString('de-DE')} Stellen zwischengespeichert{res.meta.loaded ? ` (${res.meta.loaded.toLocaleString('de-DE')} gerade nachgeladen)` : ''} · {res.meta.done ? 'Export vollständig geladen' : 'weitere Seiten per Haken nachladbar'}</>}
                        {source === 'nomado' && <><br />Daten: <a href="https://www.nomado24.de" target="_blank" rel="noopener noreferrer">Nomado24</a></>}
                    </p>
                    <div className="an-form-actions" style={{ margin: '8px 0', flexWrap: 'wrap' }}>
                        <button type="button" className="an-btn-primary an-btn-small" onClick={runImport} disabled={importing || !pickedIdx.length}>
                            <FiDownload aria-hidden="true" /> {importing ? 'Übernehme …' : `${pickedIdx.length} ausgewählte ins Radar übernehmen`}
                        </button>
                        {importMsg && <span className={importMsg.ok ? 'an-muted' : 'an-form-error'} role="status">{importMsg.text}</span>}
                    </div>
                    <label className="an-check" style={{ margin: '8px 0' }}>
                        <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} />
                        <span>Rohdaten der ersten Stelle zeigen (welche Felder liefert die Quelle?)</span>
                    </label>
                    {showRaw && res.jobs[0] && (
                        <pre style={{ maxHeight: 320, overflow: 'auto', fontSize: 12, background: '#f5f8f9', padding: 10, borderRadius: 8 }}>{JSON.stringify(res.jobs[0].origin, null, 2)}</pre>
                    )}
                    <div className="an-table-wrap">
                        <table className="an-table">
                            <thead><tr><th><input type="checkbox" aria-label="Alle auswählen" checked={res.jobs.length > 0 && res.jobs.every((_, i) => picked[i] || done[i])} onChange={(e) => setPicked(Object.fromEntries(res.jobs.map((_, i) => [i, e.target.checked])))} /></th><th>Status</th><th>Stelle</th><th>Firma</th><th>Ort / Modell</th><th>Quelle</th><th>Datum</th></tr></thead>
                            <tbody>
                                {res.jobs.map((j, i) => (
                                    <tr key={`${j.id}-${i}`}>
                                        <td><input type="checkbox" checked={!!picked[i] && !done[i]} disabled={!!done[i]} aria-label={`${j.title} übernehmen`} onChange={(e) => setPicked((p) => ({ ...p, [i]: e.target.checked }))} /></td>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            {done[i] ? (
                                                <span className={`an-badge ${done[i].result === 'übernommen' ? 'an-badge--ok' : ''}`}>{done[i].result}</span>
                                            ) : <span className={`an-badge ${KNOWN[j.known].cls}`}>{KNOWN[j.known].label}</span>}
                                            {(done[i]?.companyId || j.companyId) ? <div style={{ fontSize: '0.82em' }}><Link href={`/dashboard/radar/${done[i]?.companyId || j.companyId}`}>im Radar</Link></div> : null}
                                        </td>
                                        <td style={{ maxWidth: 320 }}>
                                            {j.url ? <a href={j.url} target="_blank" rel="noopener noreferrer"><strong>{j.title}</strong> <FiExternalLink aria-hidden="true" /></a> : <strong>{j.title}</strong>}
                                            {j.salary && <div className="an-muted" style={{ fontSize: '0.82em' }}>{j.salary}</div>}
                                            {j.technologies?.length > 0 && <div className="an-muted" style={{ fontSize: '0.82em' }}>{j.technologies.join(', ')}</div>}
                                        </td>
                                        <td>
                                            {j.company || '—'}
                                            {j.companyDomain && <div className="an-muted" style={{ fontSize: '0.82em' }}>{j.companyDomain}</div>}
                                        </td>
                                        <td className="an-muted">{[j.city, j.country].filter(Boolean).join(', ') || '—'}{j.remote ? ` · ${j.remote}` : ''}</td>
                                        <td className="an-muted">{j.ats || '—'}</td>
                                        <td className="an-muted" style={{ whiteSpace: 'nowrap' }}>{j.postedAt || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {res.meta?.next && (
                        <div className="an-form-actions" style={{ marginTop: 12, flexWrap: 'wrap' }}>
                            <button type="button" className="an-btn-secondary an-btn-small" onClick={showMore} disabled={paging}>
                                {paging ? 'Lade …' : isPool
                                    ? `Weitere ${Math.min(remaining, pageSize)} von ${remaining.toLocaleString('de-DE')} Treffern anzeigen`
                                    : `Weitere ${pageSize} Stellen laden`}
                            </button>
                            <span className={res.meta.free ? 'an-muted' : 'an-form-error'}>
                                {isPool ? 'aus dem Zwischenspeicher, verbraucht kein Kontingent'
                                    : res.meta.free ? 'nächste Seite der Quelle, kostenlos'
                                        : `nächste Seite der Quelle – kostet bis zu ${pageSize} Credits${res.meta.matches ? ` (${res.meta.matches.toLocaleString('de-DE')} Treffer insgesamt)` : ''}`}
                            </span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
