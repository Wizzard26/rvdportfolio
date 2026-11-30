'use client';

import { useState, useTransition } from 'react';
import { FiBriefcase, FiSquare } from 'react-icons/fi';
import { jobScanBatchAction, discardIrrelevantCareerOppsAction, restoreRelevanceMisfiresAction } from '@/lib/content/radarActions';

// Batch-Karriereseiten-Scan: sammelt Entwickler-Stellen aus den Karriereseiten der
// Firmen als Job-Chancen (legitim, keine Portale; Relevanzfilter siehe radarRelevance.js).
// Läuft in Häppchen bis fertig.
export default function RadarJobScan({ pendingCount = 0, irrelevantCount = 0, misfires = { opps: 0, companies: 0 } }) {
    const [running, setRunning] = useState(false);
    const stopRef = useState(() => ({ stop: false }))[0];
    const [remaining, setRemaining] = useState(pendingCount);
    const [jobsAdded, setJobsAdded] = useState(0);
    const [jobsIrrelevant, setJobsIrrelevant] = useState(0);
    const [cleanup, setCleanup] = useState(irrelevantCount);
    const [cleanupMsg, setCleanupMsg] = useState('');
    const [cleaning, startCleaning] = useTransition();
    const [mis, setMis] = useState(misfires);
    const restore = () => startCleaning(async () => {
        const r = await restoreRelevanceMisfiresAction().catch(() => null);
        if (r?.ok) { setMis({ opps: 0, companies: 0 }); setCleanupMsg(`${r.opps} Stellen wieder geöffnet · ${r.companies} Arbeitgeber aus dem Archiv geholt.`); }
    });
    const discard = () => startCleaning(async () => {
        const r = await discardIrrelevantCareerOppsAction().catch(() => null);
        if (r?.ok) { setCleanup(0); setCleanupMsg(`${r.discarded} nicht relevante Chancen verworfen${r.archived ? ` · ${r.archived} Arbeitgeber ohne relevante Stelle archiviert` : ''}.`); }
    });
    const [log, setLog] = useState([]);

    async function start() {
        setRunning(true); stopRef.stop = false;
        let total = 0; let skippedTotal = 0; setJobsAdded(0); setJobsIrrelevant(0); setLog([]);
        for (let g = 0; g < 500 && !stopRef.stop; g += 1) {
            const fd = new FormData(); fd.set('limit', '5');
            let res;
            try { res = await jobScanBatchAction({}, fd); } catch { break; }
            if (!res?.ok) break;
            total += res.jobsAdded; setJobsAdded(total);
            skippedTotal += res.jobsIrrelevant || 0; setJobsIrrelevant(skippedTotal);
            setLog((l) => [...res.results.filter((r) => r.found || r.widget).map((r) => `#${r.id}: ${r.added} neu / ${r.found} gefunden${r.irrelevant ? ` (${r.irrelevant} nicht relevant)` : ''}${r.widget ? ` (${r.widget}-Widget)` : ''}`), ...l].slice(0, 60));
            setRemaining(res.remaining);
            if (res.remaining <= 0 || res.scanned === 0) break;
        }
        setRunning(false);
    }

    return (
        <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {!running ? (
                    <button type="button" className="an-btn-secondary" onClick={start} disabled={pendingCount === 0}>
                        <FiBriefcase aria-hidden="true" /> Karriereseiten nach Stellen absuchen ({pendingCount})
                    </button>
                ) : (
                    <button type="button" className="an-btn-secondary an-danger" onClick={() => { stopRef.stop = true; }}>
                        <FiSquare aria-hidden="true" /> Stoppen
                    </button>
                )}
                {running && <span className="an-badge an-badge--warn">läuft … noch {remaining}</span>}
                {jobsAdded > 0 && <span className="an-badge an-badge--ok">{jobsAdded} neue Stellen-Chancen</span>}
                {jobsIrrelevant > 0 && <span className="an-badge" title="Branchenfremd oder Rolle zu weit weg (Manager, Support, Vertrieb, Ausbildung …)">{jobsIrrelevant} nicht relevant übersprungen</span>}
            </div>
            <p className="an-sf-note" style={{ margin: '8px 0 0' }}>
                Übernommen werden alle Entwickler- und IT-Stellen (Entwickler, Developer, Frontend/Backend/Full-Stack, DevOps, QA, Admin, PHP/Shopware/JS …),
                auch mit fremdem Fachgebiet im Titel, sowie Shop-/E-Commerce-Rollen mit Shopsystem im Titel (z. B. „E-Commerce Manager – Shopware 6“). Übersprungen werden branchenfremde Stellen (Lager, Verkauf, SEO/SEA, Elektronik …) sowie IT-Stellen in der Rolle
                Manager/Leitung, Support oder Vertrieb und Ausbildung/Werkstudent/Praktikum. Einzeln lässt sich auf der Firmenseite ohne Filter importieren.
            </p>
            {cleanup > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                    <button type="button" className="an-btn-secondary an-btn-small" onClick={discard} disabled={cleaning}>
                        {cleaning ? 'Verwerfe …' : `${cleanup} nicht relevante Chancen verwerfen`}
                    </button>
                    <span className="an-muted">aus Karriereseiten und BA-Suche, vor dem Filter importiert, noch unbearbeitet (Status „neu“); BA-Arbeitgeber ohne verbleibende Stelle werden archiviert</span>
                </div>
            )}
            {(mis.opps + mis.companies) > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                    <button type="button" className="an-btn-secondary an-btn-small" onClick={restore} disabled={cleaning}>
                        {cleaning ? 'Stelle wieder her …' : `Zu streng aussortiert: ${mis.opps} Stellen / ${mis.companies} Arbeitgeber wiederherstellen`}
                    </button>
                    <span className="an-muted">nach der aktuellen Regel relevant (z. B. E-Commerce-Rollen mit Shopsystem) bzw. Arbeitgeber mit Shop-/IT-Bezug</span>
                </div>
            )}
            {cleanupMsg && <p className="an-muted" role="status" style={{ margin: '6px 0 0' }}>{cleanupMsg}</p>}
            {log.length > 0 && (
                <details style={{ marginTop: 10 }}>
                    <summary className="an-btn-secondary an-btn-small" style={{ display: 'inline-block' }}>Verlauf ({log.length})</summary>
                    <pre className="an-input" style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', maxHeight: 200, overflow: 'auto', fontSize: '0.82em' }}>{log.join('\n')}</pre>
                </details>
            )}
        </div>
    );
}
