'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { FiExternalLink, FiSearch } from 'react-icons/fi';
import { probeJobSourceAction } from '@/lib/content/radarActions';

// Testseite: Stellen aus weiteren Quellen abfragen und sehen, was davon neu ist.
// Legt nichts an — dient der Entscheidung, ob sich eine Quelle lohnt.
const KNOWN = {
    stelle: { label: 'Stelle bekannt', cls: 'an-badge--warn' },
    firma: { label: 'Firma bekannt', cls: '' },
    '': { label: 'neu', cls: 'an-badge--ok' },
};

export default function RadarSourceProbe({ sources = [] }) {
    const firstReady = sources.find((s) => s.ready)?.id || sources[0]?.id || '';
    const [source, setSource] = useState(firstReady);
    const [q, setQ] = useState('Shopware');
    const [limit, setLimit] = useState(25);
    const [devOnly, setDevOnly] = useState(true);
    const [res, setRes] = useState(null);
    const [showRaw, setShowRaw] = useState(false);
    const [pending, start] = useTransition();
    const current = sources.find((s) => s.id === source);

    const run = (e) => {
        e.preventDefault();
        start(async () => setRes(await probeJobSourceAction({ source, q, limit, devOnly })));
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
                            <FiSearch aria-hidden="true" /> {pending ? 'Frage ab …' : 'Abfragen (nur ansehen)'}
                        </button>
                    </div>
                </div>
                <label className="an-check">
                    <input type="checkbox" checked={devOnly} onChange={(e) => setDevOnly(e.target.checked)} />
                    <span>Nur Entwickler-Stellen <span className="an-muted">— Titel mit Entwickler/Developer/Engineer …{source === 'theirstack' ? ' (filtert schon in der Abfrage, spart Credits)' : ' (nachträglich gefiltert)'}</span></span>
                </label>
                {current && <p className="an-sf-note" style={{ margin: 0 }}>{current.note}{!current.ready && ` – bitte ${current.keyEnv} in der Server-Konfiguration eintragen.`}</p>}
            </form>

            {res && !res.ok && <p className="an-form-error" role="status" style={{ marginTop: 12 }}>{res.error}</p>}
            {res?.ok && (
                <div style={{ marginTop: 16 }}>
                    <p className="an-card-note" role="status">
                        <strong>{res.stats.total}</strong> Stellen{res.stats.filtered ? ` (${res.stats.filtered} Nicht-Entwickler ausgeblendet)` : ''} · {res.stats.de} in Deutschland/ohne Land ·{' '}
                        <strong>{res.stats.neu} neu</strong> · {res.stats.firma} bei bekannter Firma · {res.stats.stelle} schon im Radar ·{' '}
                        {res.stats.mitDomain} mit Firmen-Domain · {res.stats.mitBeschreibung} mit Beschreibung
                        {source === 'nomado' && <><br />Daten: <a href="https://www.nomado24.de" target="_blank" rel="noopener noreferrer">Nomado24</a></>}
                    </p>
                    <label className="an-check" style={{ margin: '8px 0' }}>
                        <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} />
                        <span>Rohdaten der ersten Stelle zeigen (welche Felder liefert die Quelle?)</span>
                    </label>
                    {showRaw && res.jobs[0] && (
                        <pre style={{ maxHeight: 320, overflow: 'auto', fontSize: 12, background: '#f5f8f9', padding: 10, borderRadius: 8 }}>{JSON.stringify(res.jobs[0].origin, null, 2)}</pre>
                    )}
                    <div className="an-table-wrap">
                        <table className="an-table">
                            <thead><tr><th>Status</th><th>Stelle</th><th>Firma</th><th>Ort / Modell</th><th>Quelle</th><th>Datum</th></tr></thead>
                            <tbody>
                                {res.jobs.map((j, i) => (
                                    <tr key={`${j.id}-${i}`}>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            <span className={`an-badge ${KNOWN[j.known].cls}`}>{KNOWN[j.known].label}</span>
                                            {j.companyId ? <div style={{ fontSize: '0.82em' }}><Link href={`/dashboard/radar/${j.companyId}`}>im Radar</Link></div> : null}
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
                </div>
            )}
        </div>
    );
}
