'use client';

import { useRef, useState, useTransition } from 'react';
import { FiBookmark } from 'react-icons/fi';
import { saveShareDefaultsAction, clearShareDefaultsAction } from '@/lib/content/shareDefaultsActions';

// „Diese Werte als Standard merken“: Dokumente, Verfügbarkeit, Arbeitsmodell,
// Gehalt, Mobilität und Link-Laufzeit aus dem aktuellen Formular werden zur
// Vorbelegung jeder neuen Freigabe (manuell oder aus dem Radar).

const fmtDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE') : '');

function summary(d) {
    if (!d) return '';
    const parts = [];
    if (d.documentIds?.length) parts.push(`${d.documentIds.length} Dokument${d.documentIds.length > 1 ? 'e' : ''}`);
    if (d.availability) parts.push('Verfügbarkeit');
    if (d.work_model) parts.push('Arbeitsmodell');
    if (d.employment_type) parts.push('Umfang');
    if (d.salary_amount || (d.salary_tiers && d.salary_tiers !== '[]')) parts.push('Gehalt');
    if (d.mobility) parts.push('Mobilität');
    if (d.expires_days) parts.push(`Laufzeit ${d.expires_days} Tage`);
    return parts.join(', ') || 'keine Felder gefüllt';
}

export default function ShareDefaultsBox({ formRef, defaults = null }) {
    const [current, setCurrent] = useState(defaults);
    const [msg, setMsg] = useState(null);
    const [pending, startTransition] = useTransition();
    const confirmUntil = useRef(0);

    const save = () => {
        if (!formRef?.current) return;
        const fd = new FormData(formRef.current);
        startTransition(async () => {
            const res = await saveShareDefaultsAction(fd);
            if (res?.ok) {
                setCurrent(res.saved);
                setMsg({ ok: true, text: `Gemerkt: ${summary(res.saved)}. Gilt ab der nächsten neuen Freigabe.` });
            }
        });
    };

    const clear = () => {
        if (Date.now() > confirmUntil.current) {
            confirmUntil.current = Date.now() + 8000;
            setMsg({ ok: true, text: 'Zum Löschen der Standardwerte erneut klicken.' });
            return;
        }
        confirmUntil.current = 0;
        startTransition(async () => {
            await clearShareDefaultsAction();
            setCurrent(null);
            setMsg({ ok: true, text: 'Standardwerte gelöscht.' });
        });
    };

    return (
        <div className="an-card-note" style={{ margin: '12px 0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: '1 1 260px' }}>
                <strong>Standardwerte für neue Freigaben:</strong>{' '}
                {current ? <>{summary(current)} <span className="an-muted">(gemerkt am {fmtDate(current.saved_at)})</span></> : <span className="an-muted">noch keine gemerkt</span>}
                {msg && <><br /><span role="status">{msg.text}</span></>}
            </span>
            <button type="button" className="an-btn-secondary an-btn-small" onClick={save} disabled={pending}
                    title="Dokumente, Verfügbarkeit, Arbeitsmodell/Umfang, Gehalt, Mobilität und Laufzeit dieses Formulars merken">
                <FiBookmark aria-hidden="true" /> Diese Werte als Standard merken
            </button>
            {current && (
                <button type="button" className="an-btn-secondary an-btn-small" onClick={clear} disabled={pending}>Standard löschen</button>
            )}
        </div>
    );
}
