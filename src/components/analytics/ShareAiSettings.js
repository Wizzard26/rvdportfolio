'use client';

import { useState, useTransition } from 'react';
import { listAiModelsAction, saveAiSettingsAction } from '@/lib/content/aiActions';

// KI-Einstellungen des Anschreiben-Assistenten: Haupt- und Ersatzmodell aus den
// konfigurierten Anbietern wählen, Tageslimit setzen. Die Felder haben bewusst
// kein name-Attribut — sie gehören nicht zum Freigabe-Formular.

function ModelPicker({ label, value, onChange, providers }) {
    const [models, setModels] = useState(value.model ? [value.model] : []);
    const [msg, setMsg] = useState('');
    const [pending, start] = useTransition();

    const load = (provider) => {
        if (!provider) { setModels([]); return; }
        setMsg('');
        start(async () => {
            const res = await listAiModelsAction(provider);
            if (!res.ok) { setMsg(res.error); setModels([]); return; }
            setModels(res.models);
            if (!res.models.length) setMsg('Keine passenden Modelle gefunden.');
        });
    };

    return (
        <fieldset className="an-field an-checkgroup">
            <legend>{label}</legend>
            <div className="an-field-row">
                <label className="an-field"><span>Anbieter</span>
                    <select value={value.provider} onChange={(e) => { onChange({ provider: e.target.value, model: '' }); load(e.target.value); }}>
                        <option value="">— keiner —</option>
                        {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select></label>
                <label className="an-field"><span>Modell {pending && <span className="an-muted">(lädt …)</span>}</span>
                    <select value={value.model} onChange={(e) => onChange({ ...value, model: e.target.value })} disabled={!value.provider}
                            onFocus={() => { if (value.provider && models.length <= 1 && !pending) load(value.provider); }}>
                        <option value="">— Modell wählen —</option>
                        {models.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select></label>
            </div>
            {msg && <p className="an-form-error" style={{ margin: 0 }}>{msg}</p>}
        </fieldset>
    );
}

export default function ShareAiSettings({ status, onSaved }) {
    const [primary, setPrimary] = useState(status.settings.primary);
    const [fallback, setFallback] = useState(status.settings.fallback);
    const [limit, setLimit] = useState(status.settings.dailyLimit);
    const [msg, setMsg] = useState(null);
    const [pending, start] = useTransition();

    if (!status.providers.length) return null;

    const save = () => start(async () => {
        const res = await saveAiSettingsAction({ primary, fallback, dailyLimit: limit });
        if (res?.ok) {
            onSaved?.(res.settings);
            setMsg('Gespeichert.');
        }
    });

    return (
        <details className="an-cl-ai-settings" open={!status.ready} data-no-dirty>
            <summary>KI-Einstellungen</summary>
            <ModelPicker label="Hauptmodell" value={primary} onChange={setPrimary} providers={status.providers} />
            <ModelPicker label="Ersatzmodell (optional – springt ein, wenn das Hauptmodell ausgelastet ist, und zum Vergleichen)" value={fallback} onChange={setFallback} providers={status.providers} />
            <div className="an-field-row" style={{ alignItems: 'end' }}>
                <label className="an-field"><span>Tageslimit (Kostenbremse)</span>
                    <input type="number" min="1" max="500" value={limit} onChange={(e) => setLimit(e.target.value)} className="an-days-input" /></label>
                <div className="an-form-actions" style={{ marginTop: 0 }}>
                    <button type="button" className="an-btn-secondary" onClick={save} disabled={pending || !primary.model}>Einstellungen speichern</button>
                    {msg && <span className="an-muted" role="status">{msg}</span>}
                </div>
            </div>
            <p className="an-sf-note" style={{ margin: 0 }}>
                Schlüssel ohne hinterlegtes Zahlungsmittel verwenden – ein erschöpftes Gratis-Kontingent endet dann mit einer Meldung statt einer Rechnung.
                Der persönliche Freigabe-Link wird nicht an den Anbieter gesendet.
            </p>
        </details>
    );
}
