import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiArrowLeft } from 'react-icons/fi';
import { jobSourceStatus } from '@/lib/content/jobSources';
import RadarSourceProbe from '@/components/analytics/RadarSourceProbe';

export const dynamic = 'force-dynamic';

export default async function RadarQuellenPage() {
    await requireAdminPage();
    const sources = jobSourceStatus();

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href="/dashboard/radar" className="an-back"><FiArrowLeft aria-hidden="true" /> Zum Radar</Link>
                    <h1>Weitere Stellenquellen (Test)</h1>
                    <p>Offizielle APIs von Stellen-Aggregatoren ausprobieren – es wird nichts angelegt</p>
                </div>
            </div>
            <section className="an-card an-full">
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    Ergänzend zur Bundesagentur und den eigenen Karriereseiten-Scans: Lohnt sich eine Quelle? Die Abfrage
                    zeigt je Stelle, ob sie <strong>neu</strong> ist, die Firma schon im Radar steht oder die Stelle bereits
                    erfasst ist (gleicher Abgleich wie beim Import). Erst wenn eine Quelle überzeugt, bauen wir die Übernahme ein.
                </p>
                <ul className="an-card-note" style={{ margin: '0 0 12px', paddingLeft: 18 }}>
                    {sources.map((s) => (
                        <li key={s.id}><strong>{s.label}</strong>: {s.ready ? 'bereit' : `Schlüssel fehlt (${s.keyEnv})`} – {s.note}</li>
                    ))}
                </ul>
                <RadarSourceProbe sources={sources} />
            </section>
        </div>
    );
}
