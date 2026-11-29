'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FiAlertTriangle } from 'react-icons/fi';
import { checkOpportunityDuplicateAction } from '@/lib/content/radarActions';

// Hinweis im Formular „Chance anlegen“: Sobald Titel oder Quell-URL eingegeben sind,
// wird geprüft, ob es die Stelle schon gibt (BA-Referenz, Link, ähnlicher Titel).
// Blockiert nichts — anlegen bleibt möglich.
export default function RadarOppDupHint({ companyId }) {
    const ref = useRef(null);
    const [hit, setHit] = useState(null);

    useEffect(() => {
        const form = ref.current?.closest('form');
        if (!form) return undefined;
        let timer;
        let seq = 0;
        const check = () => {
            clearTimeout(timer);
            timer = setTimeout(async () => {
                const titel = form.elements.titel?.value || '';
                const url = form.elements.quell_url?.value || '';
                if (titel.trim().length < 4 && !url.trim()) { setHit(null); return; }
                const mine = ++seq;
                const res = await checkOpportunityDuplicateAction({ companyId, titel, url }).catch(() => null);
                if (mine === seq) setHit(res || null);
            }, 500);
        };
        form.addEventListener('input', check);
        return () => { clearTimeout(timer); form.removeEventListener('input', check); };
    }, [companyId]);

    return (
        <div ref={ref} aria-live="polite">
            {hit && (
                <p className="an-form-error" style={{ margin: 0 }}>
                    <FiAlertTriangle aria-hidden="true" /> Diese Stelle gibt es wahrscheinlich schon:{' '}
                    <Link href={`/dashboard/radar/${hit.company_id}`}>„{hit.titel}“</Link>
                    {Number(hit.company_id) !== Number(companyId) && hit.company_name ? ` bei ${hit.company_name}` : ''}
                    {' '}({hit.status}). Trotzdem anlegen ist möglich.
                </p>
            )}
        </div>
    );
}
