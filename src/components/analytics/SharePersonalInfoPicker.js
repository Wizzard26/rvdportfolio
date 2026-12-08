'use client';

import { useState } from 'react';
import { FiPlus, FiX, FiHeart, FiTool, FiChevronUp, FiChevronDown } from 'react-icons/fi';

// Ordnet einer Freigabe einzelne Persönliche Infos zu (Hobbys/Engagement und
// Branchenwissen, passend zum Empfänger). Reihenfolge = Anzeige auf der Freigabe.
// Für jeden gewählten Eintrag wird ein verstecktes personal_info_ids-Feld gerendert.
export default function SharePersonalInfoPicker({ infos = [], initialIds = [] }) {
    const [ids, setIds] = useState(() => initialIds.map(Number).filter(Boolean));
    const [pick, setPick] = useState('');

    const byId = new Map(infos.map((p) => [p.id, p]));
    const available = infos.filter((p) => !ids.includes(p.id));
    const groups = [['domain', 'Domainwissen / Erfahrungen'], ['hobby', 'Hobby / Aktivitäten']];

    const add = () => {
        const id = Number(pick);
        if (!id || ids.includes(id)) return;
        setIds((prev) => [...prev, id]);
        setPick('');
    };
    const remove = (id) => setIds((prev) => prev.filter((x) => x !== id));
    const move = (index, dir) => setIds((prev) => {
        const next = [...prev];
        const to = index + dir;
        if (to < 0 || to >= next.length) return prev;
        [next[index], next[to]] = [next[to], next[index]];
        return next;
    });

    return (
        <fieldset className="an-field an-checkgroup">
            <legend>Persönliche Infos auf dieser Freigabe <span className="an-muted">(Branchenwissen passend zur Firma, dazu Engagement/Hobbys)</span></legend>

            {infos.length === 0 ? (
                <p className="an-muted">Noch keine aktiven, für Freigaben freigegebenen Einträge – unter „Persönliche Infos“ anlegen bzw. freigeben.</p>
            ) : (
                <>
                    {ids.length === 0 ? (
                        <p className="an-muted">Keine zugeordnet – unten passende Einträge auswählen (leer = kein Abschnitt „Hinter dem Code“).</p>
                    ) : (
                        <ul className="an-doclist">
                            {ids.map((id, i) => {
                                const p = byId.get(id);
                                if (!p) return null;
                                const Icon = p.kind === 'domain' ? FiTool : FiHeart;
                                return (
                                    <li key={id} className="an-docitem">
                                        <Icon aria-hidden="true" className="an-docicon" />
                                        <span className="an-docname">
                                            <strong>{p.title}</strong>{p.role ? <span className="an-muted"> · {p.role}</span> : ''}
                                        </span>
                                        <div className="an-doc-actions">
                                            <button type="button" className="an-icon-btn" title="nach oben"
                                                    onClick={() => move(i, -1)} disabled={i === 0}><FiChevronUp aria-hidden="true" /></button>
                                            <button type="button" className="an-icon-btn" title="nach unten"
                                                    onClick={() => move(i, 1)} disabled={i === ids.length - 1}><FiChevronDown aria-hidden="true" /></button>
                                            <button type="button" className="an-icon-btn an-danger" title="Entfernen"
                                                    onClick={() => remove(id)}><FiX aria-hidden="true" /></button>
                                        </div>
                                        <input type="hidden" name="personal_info_ids" value={id} />
                                    </li>
                                );
                            })}
                        </ul>
                    )}

                    {available.length > 0 ? (
                        <div className="an-docadd">
                            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Persönliche Info auswählen">
                                <option value="">— Eintrag wählen —</option>
                                {groups.map(([kind, label]) => {
                                    const opts = available.filter((p) => p.kind === kind);
                                    if (!opts.length) return null;
                                    return (
                                        <optgroup key={kind} label={label}>
                                            {opts.map((p) => <option key={p.id} value={p.id}>{[p.title, p.role].filter(Boolean).join(' · ')}</option>)}
                                        </optgroup>
                                    );
                                })}
                            </select>
                            <button type="button" className="an-btn-secondary an-btn-small" onClick={add} disabled={!pick}>
                                <FiPlus aria-hidden="true" /> Hinzufügen
                            </button>
                        </div>
                    ) : (
                        <p className="an-muted">Alle aktiven Einträge sind zugeordnet.</p>
                    )}
                </>
            )}
        </fieldset>
    );
}
