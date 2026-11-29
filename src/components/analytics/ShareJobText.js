'use client';

import { useRef, useState, useTransition } from 'react';
import { FiDownload, FiExternalLink } from 'react-icons/fi';
import { fetchJobTextAction } from '@/lib/content/jobTextActions';
import ShareFormCard from '@/components/analytics/ShareFormCard';

// Stellenanzeige in der Freigabe-Bearbeitung: Link einlesen (Bundesagentur-API,
// Firmen-Website, Bewerbermanagement) oder Text von Hand einfügen. Der Text wird
// erst mit „Speichern“ der Freigabe übernommen — vorher prüfen und kürzen.

const SOURCE_LABELS = {
    ba: 'Bundesagentur (offizielle API)',
    jsonld: 'Firmen-Website (strukturierte Stellenbeschreibung)',
    html: 'Firmen-Website (Seiteninhalt)',
    manuell: 'von Hand eingefügt',
};

const isUrl = (s) => /^https?:\/\//i.test((s || '').trim());
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE') : '');

export default function ShareJobText({ values = {}, shareId = 0, radarUrl = '', formRef, onFilled }) {
    const [url, setUrl] = useState(values.job_text_url || radarUrl || (isUrl(values.job_ref) ? values.job_ref.trim() : ''));
    const [text, setText] = useState(values.job_text || '');
    const [source, setSource] = useState(values.job_text_source || '');
    const [at, setAt] = useState(values.job_text_at || '');
    const [result, setResult] = useState(null); // letzte Rückmeldung des Abrufs
    const [pending, startTransition] = useTransition();
    const confirmUntil = useRef(0); // zweiter Klick innerhalb von 8 s bestätigt das Überschreiben

    const load = () => {
        const el = formRef?.current?.elements;
        if (text.trim() && Date.now() > confirmUntil.current) {
            // Kein window.confirm im Admin — ein zweiter Klick bestätigt das Überschreiben.
            confirmUntil.current = Date.now() + 8000;
            setResult({ ok: false, confirm: true, error: 'Das Feld enthält schon Text. Zum Überschreiben erneut auf „Einlesen“ klicken.' });
            return;
        }
        confirmUntil.current = 0;
        startTransition(async () => {
            const res = await fetchJobTextAction({
                url, shareId, website: el?.website?.value || '', title: el?.position?.value || '',
            });
            setResult(res);
            if (res.ok) {
                setText(res.text);
                setSource(res.source);
                setAt(today());
                if (res.url) setUrl(res.url);
                onFilled?.(['stelle']);
            }
        });
    };

    const onTextChange = (e) => {
        setText(e.target.value);
        if (!source) { setSource('manuell'); setAt(today()); }
        if (!e.target.value.trim()) { setSource(''); setAt(''); }
    };

    const meta = result?.ok ? result.meta || {} : {};
    const metaLine = [
        meta.title && `„${meta.title}“`,
        meta.company,
        meta.location,
        meta.employmentType,
        meta.salary && `Gehalt: ${meta.salary}`,
        meta.datePosted && `veröffentlicht ${fmtDate(meta.datePosted)}`,
        meta.validThrough && `gültig bis ${fmtDate(meta.validThrough)}`,
    ].filter(Boolean).join(' · ');

    return (
        <ShareFormCard title="Stellenanzeige" kind="intern" note="Grundlage für das Anschreiben – der Text erscheint nie auf der Freigabe-Seite.">

            <input type="hidden" name="job_text_source" value={source} />
            <input type="hidden" name="job_text_at" value={at} />

            <div className="an-field-row" style={{ alignItems: 'flex-end' }}>
                <label className="an-field" style={{ flex: 1 }}>
                    <span>Link zur Stellenanzeige</span>
                    <input name="job_text_url" type="url" value={url} onChange={(e) => setUrl(e.target.value)}
                           placeholder="https://firma.de/karriere/shopware-entwickler" />
                </label>
                <div className="an-field" style={{ flex: '0 0 auto', flexDirection: 'row', gap: 8 }}>
                    <button type="button" className="an-btn-secondary" onClick={load} disabled={pending || !url.trim()}>
                        <FiDownload aria-hidden="true" /> {pending ? 'Lese ein …' : 'Einlesen'}
                    </button>
                    {isUrl(url) && (
                        <a className="an-btn-secondary" href={url} target="_blank" rel="noopener noreferrer" title="Anzeige im neuen Tab öffnen">
                            <FiExternalLink aria-hidden="true" /> Öffnen
                        </a>
                    )}
                </div>
            </div>

            {result && !result.ok && (
                <p className={result.confirm ? 'an-card-note' : 'an-form-error'} role="status" style={{ margin: '0 0 8px' }}>{result.error}</p>
            )}
            {result?.ok && (
                <p className="an-card-note" role="status" style={{ margin: '0 0 8px' }}>
                    Eingelesen: <strong>{SOURCE_LABELS[result.source]}</strong> · {result.text.length.toLocaleString('de-DE')} Zeichen
                    {metaLine && <><br />{metaLine}</>}
                    {result.hint && <><br /><span className="an-muted">{result.hint}</span></>}
                    <br /><span className="an-muted">Noch nicht gespeichert – bitte prüfen und dann die Freigabe speichern.</span>
                </p>
            )}

            <label className="an-field">
                <span>
                    Stellentext
                    {source && !result?.ok && (
                        <span className="an-muted"> — {SOURCE_LABELS[source] || source}{at ? `, ${fmtDate(at)}` : ''}</span>
                    )}
                    {text && <span className="an-muted"> · {text.length.toLocaleString('de-DE')} Zeichen</span>}
                </span>
                <textarea name="job_text" rows={text ? 14 : 5} value={text} onChange={onTextChange}
                          placeholder="Einlesen über den Link – oder den Text der Anzeige hier einfügen (z. B. bei Stepstone, LinkedIn, Indeed)." />
            </label>
        </ShareFormCard>
    );
}
