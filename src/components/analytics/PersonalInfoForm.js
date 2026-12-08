'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';

// Platzhalter je Art: zeigen, wie ein Eintrag konkret (statt als Schlagwort) aussieht.
const HINTS = {
    hobby: {
        title: 'Darts', role: 'Vorstandsmitglied, Ligaspieler', period: 'seit 2015',
        description: 'Spiele in der Bezirksliga; im Vorstand zuständig für Spielbetrieb und Mitgliederverwaltung.',
        takeaway: 'Konzentration unter Druck, schnelles Kopfrechnen – und Verantwortung für einen Verein mit 60 Mitgliedern.',
    },
    domain: {
        title: 'Automotive', role: 'Ausbildung Kfz-Mechaniker', period: '2000–2003',
        description: 'Werkstattalltag, Fahrzeugtechnik, Ersatzteile und Abläufe in Autohaus und Werkstatt.',
        takeaway: 'Ich verstehe, wie Werkstätten und Teilehändler denken – hilfreich bei Shops für Kfz-Teile oder Autohaus-Lösungen.',
        keywords: 'Automotive, Kfz, Auto, Autos, Fahrzeuge, Autohaus, Werkstatt, Ersatzteile',
    },
};

export default function PersonalInfoForm({ action, info, kind: initialKind = 'hobby', kinds = [], targets = [] }) {
    const [state, formAction, pending] = useActionState(action, { error: null, values: null });
    const v = state.values || info || {};
    const [kind, setKind] = useState(v.kind || initialKind);
    const h = HINTS[kind] || HINTS.hobby;

    return (
        <form action={formAction} className="an-form">
            {info?.id && <input type="hidden" name="id" value={info.id} />}
            {state.error && <p className="an-form-error" role="alert">{state.error}</p>}

            <label className="an-field"><span>Art</span>
                <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                    {kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                </select>
            </label>

            <div className="an-field-row">
                <label className="an-field"><span>Titel *</span>
                    <input name="title" defaultValue={v.title || ''} required placeholder={h.title} /></label>
                <label className="an-field"><span>Rolle / Funktion</span>
                    <input name="role" defaultValue={v.role || ''} placeholder={h.role} /></label>
            </div>

            <label className="an-field"><span>Zeitraum <span className="an-muted">(frei, z. B. „seit 2015“ oder „2000–2003“)</span></span>
                <input name="period" defaultValue={v.period || ''} placeholder={h.period} /></label>

            <label className="an-field"><span>Beschreibung <span className="an-muted">(konkret: Aufgaben, Umfang, Zahlen)</span></span>
                <textarea name="description" rows={3} defaultValue={v.description || ''} placeholder={h.description} /></label>

            <label className="an-field"><span>Was das über mich sagt / Bezug zur Arbeit</span>
                <textarea name="takeaway" rows={2} defaultValue={v.takeaway || ''} placeholder={h.takeaway} /></label>

            <label className="an-field"><span>Stichworte <span className="an-muted">(kommagetrennt; auch Alltagswörter und Mehrzahl, nach denen gefragt wird – z. B. „Auto, Autos, Fahrzeuge“ neben „Kfz“; hilft dem CV-Assistenten)</span></span>
                <input name="keywords" defaultValue={v.keywords || ''} placeholder={h.keywords || 'Verein, Ehrenamt, Turniere'} /></label>

            <label className="an-check">
                <input type="checkbox" name="is_active" defaultChecked={info ? !!v.is_active : true} />
                <span>Aktiv <span className="an-muted">– ohne Haken: Entwurf, nirgends sichtbar</span></span>
            </label>

            <fieldset className="an-field an-checkgroup">
                <legend>Freigeben für</legend>
                {targets.map((t) => (
                    <label key={t.key} className="an-check">
                        {/* Neue Einträge: Freigaben vorausgewählt, öffentliche Bereiche bewusst aus. */}
                        <input type="checkbox" name={`show_${t.key}`} defaultChecked={info || state.values ? !!v[`show_${t.key}`] : t.key === 'shares'} />
                        <span><strong>{t.label}</strong> <span className="an-muted">– {t.hint}</span></span>
                    </label>
                ))}
            </fieldset>

            <div className="an-form-actions">
                <button type="submit" className="an-btn-primary" disabled={pending}>{pending ? 'Speichern …' : 'Speichern'}</button>
                <Link href={`/dashboard/persoenliche-infos?tab=${kind}`} className="an-btn-secondary">Abbrechen</Link>
            </div>
        </form>
    );
}
