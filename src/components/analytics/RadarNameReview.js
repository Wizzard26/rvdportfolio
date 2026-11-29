'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { FiCheck, FiExternalLink, FiSearch } from 'react-icons/fi';
import { suggestCompanyNamesAction, renameCompaniesAction } from '@/lib/content/radarActions';

// Prüfliste verdächtiger Firmennamen: Vorschlag prüfen/anpassen, anhaken, übernehmen.
// „Impressum lesen“ holt für die sichtbaren Zeilen einen besseren Vorschlag live.
export default function RadarNameReview({ rows = [] }) {
    const [items, setItems] = useState(() => rows.map((r) => ({
        ...r, value: r.suggestion.name, source: r.suggestion.source,
        // Vorschläge aus dem Impressum sind verlässlich → vorab angehakt.
        checked: r.suggestion.source === 'Impressum', note: '',
    })));
    const [msg, setMsg] = useState(null);
    const [pending, start] = useTransition();
    const [loading, startLoad] = useTransition();
    const [progress, setProgress] = useState('');

    const update = (id, patch) => setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)));

    const lookup = (targets) => startLoad(async () => {
        const todo = targets.filter((t) => t.domain);
        for (let i = 0; i < todo.length; i += 8) {
            setProgress(`Lese Impressum … ${Math.min(i + 8, todo.length)} / ${todo.length}`);
            const res = await suggestCompanyNamesAction(todo.slice(i, i + 8).map((t) => ({ id: t.id, domain: t.domain }))).catch(() => ({}));
            setItems((list) => list.map((it) => {
                const r = res[it.id];
                if (!r) return it;
                if (!r.ok) return { ...it, note: r.error };
                return { ...it, value: r.name, source: r.source, checked: r.source !== 'Domain', note: '' };
            }));
        }
        setProgress('');
    });

    const save = () => {
        const entries = items.filter((it) => it.checked && it.value.trim()).map((it) => ({ id: it.id, name: it.value }));
        if (!entries.length) { setMsg({ ok: false, text: 'Keine Zeile angehakt.' }); return; }
        start(async () => {
            const res = await renameCompaniesAction(entries);
            if (res?.ok) {
                const done = new Set(entries.map((e) => e.id));
                setItems((list) => list.filter((it) => !done.has(it.id)));
                setMsg({ ok: true, text: `${res.changed} Firmennamen übernommen.` });
            }
        });
    };

    const allChecked = items.length > 0 && items.every((it) => it.checked);
    const checkedCount = items.filter((it) => it.checked).length;

    if (!items.length) return <p className="an-empty">Keine verdächtigen Firmennamen (mehr). 👍</p>;

    return (
        <div>
            <div className="an-form-actions" style={{ marginTop: 0, marginBottom: 12, flexWrap: 'wrap' }}>
                <button type="button" className="an-btn-secondary an-btn-small" onClick={() => lookup(items.filter((it) => it.source !== 'Impressum'))} disabled={loading || pending}>
                    <FiSearch aria-hidden="true" /> {loading ? progress || 'Lese …' : 'Impressum lesen (für alle ohne Impressum-Vorschlag)'}
                </button>
                <button type="button" className="an-btn-primary an-btn-small" onClick={save} disabled={pending || loading || !checkedCount}>
                    <FiCheck aria-hidden="true" /> {pending ? 'Speichere …' : `${checkedCount} Namen übernehmen`}
                </button>
                {msg && <span className={msg.ok ? 'an-muted' : 'an-form-error'} role="status">{msg.text}</span>}
            </div>
            <div className="an-table-wrap">
                <table className="an-table">
                    <thead>
                        <tr>
                            <th><input type="checkbox" checked={allChecked} aria-label="Alle anhaken" onChange={(e) => setItems((list) => list.map((it) => ({ ...it, checked: e.target.checked })))} /></th>
                            <th>Aktueller Name</th><th>Grund</th><th>Neuer Name</th><th>Quelle</th><th />
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((it) => (
                            <tr key={it.id}>
                                <td><input type="checkbox" checked={it.checked} aria-label={`${it.name || it.domain} übernehmen`} onChange={(e) => update(it.id, { checked: e.target.checked })} /></td>
                                <td style={{ maxWidth: 260 }}>
                                    <Link href={`/dashboard/radar/${it.id}`}>{it.name || <em className="an-muted">(leer)</em>}</Link>
                                    {it.domain && <div className="an-muted" style={{ fontSize: '0.82em' }}><a href={`https://${it.domain}`} target="_blank" rel="noopener noreferrer">{it.domain} <FiExternalLink aria-hidden="true" /></a></div>}
                                </td>
                                <td className="an-muted" style={{ whiteSpace: 'nowrap' }}>{it.issue}</td>
                                <td style={{ minWidth: 220 }}>
                                    <input className="an-name-input" value={it.value} onChange={(e) => update(it.id, { value: e.target.value, checked: true })} aria-label="Neuer Name" />
                                    {it.note && <div className="an-muted" style={{ fontSize: '0.82em' }}>{it.note}</div>}
                                </td>
                                <td className="an-muted" style={{ whiteSpace: 'nowrap' }}>{it.source || '—'}</td>
                                <td>
                                    {it.domain && (
                                        <button type="button" className="an-icon-btn" title="Impressum dieser Firma lesen" aria-label="Impressum lesen" onClick={() => lookup([it])} disabled={loading}>
                                            <FiSearch aria-hidden="true" />
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
