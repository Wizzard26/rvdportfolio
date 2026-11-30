'use client';

import { useActionState } from 'react';
import { FiDownloadCloud } from 'react-icons/fi';
import { scrapeCareerJobsAction } from '@/lib/content/radarActions';

// Zieht on-demand die Stellen von der Karriereseite der Firma und legt sie als
// Chancen-Entwürfe an. Zeigt gefunden/neu/bekannt als Rückmeldung.
export default function CareerScrapeButton({ companyId }) {
    const [state, action, pending] = useActionState(scrapeCareerJobsAction, {});
    return (
        <form action={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input type="hidden" name="company_id" value={companyId} />
            <button type="submit" className="an-btn-secondary an-btn-small" disabled={pending}>
                <FiDownloadCloud aria-hidden="true" /> {pending ? 'Lese Karriereseite …' : 'Stellen von Karriereseite ziehen'}
            </button>
            <label className="an-check" style={{ margin: 0 }} title="Relevanzfilter aus: auch Nicht-Entwickler-Stellen übernehmen">
                <input type="checkbox" name="alle" value="1" /> <span className="an-muted">alle übernehmen (ohne Filter)</span>
            </label>
            {state?.ok && state.found > 0 && (
                <span className="an-badge an-badge--ok">
                    {state.found} gefunden · {state.added} neu{state.skipped ? ` · ${state.skipped} bekannt` : ''}{state.reactivated ? ` · ${state.reactivated} reaktiviert` : ''}{state.irrelevant ? ` · ${state.irrelevant} nicht relevant` : ''}
                </span>
            )}
            {state?.ok && state.ausgefiltert?.length > 0 && (
                <details style={{ flexBasis: '100%' }}>
                    <summary className="an-muted" style={{ cursor: 'pointer' }}>Ausgefiltert ({state.irrelevant}) – keine Entwickler-Stellen oder zu weit weg vom Profil</summary>
                    <ul className="an-card-note" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                        {state.ausgefiltert.map((a, i) => <li key={i}>{a.titel} <span className="an-muted">– {a.grund}</span></li>)}
                    </ul>
                </details>
            )}
            {state?.ok && state.found === 0 && (
                <span className="an-badge an-badge--warn">
                    Keine Stellen erkennbar{state.widget ? ` — Stellen liegen im ${state.widget}-Widget (per JS, nicht auslesbar); Karriereseite manuell prüfen` : ' — evtl. JS-Widget ohne Feed oder aktuell keine offenen Stellen'}
                </span>
            )}
            {state?.error && <span className="an-scan-error" role="alert">{state.error}</span>}
        </form>
    );
}
