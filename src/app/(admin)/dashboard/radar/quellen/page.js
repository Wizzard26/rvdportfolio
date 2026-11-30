import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiArrowLeft } from 'react-icons/fi';
import { jobSourceStatus, getTheirStackCredits } from '@/lib/content/jobSources';
import RadarSourceProbe from '@/components/analytics/RadarSourceProbe';

export const dynamic = 'force-dynamic';

export default async function RadarQuellenPage() {
    await requireAdminPage();
    const sources = jobSourceStatus();
    const credits = sources.find((s) => s.id === 'theirstack')?.ready ? await getTheirStackCredits() : null;

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href="/dashboard/radar" className="an-back"><FiArrowLeft aria-hidden="true" /> Zum Radar</Link>
                    <h1>Weitere Stellenquellen</h1>
                    <p>Offizielle APIs von Stellen-Aggregatoren abfragen und passende Stellen ins Radar übernehmen</p>
                </div>
            </div>
            <section className="an-card an-full">
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    Ergänzend zur Bundesagentur und den eigenen Karriereseiten-Scans: Lohnt sich eine Quelle? Die Abfrage
                    zeigt je Stelle, ob sie <strong>neu</strong> ist, die Firma schon im Radar steht oder die Stelle bereits
                    erfasst ist. Angehakte Stellen werden als Firma + Chance übernommen (Eignung „Bewerbung“, mit Bewertung;
                    bei TheirStack inkl. Beschreibung und Tech-Stack). Bekannte Stellen bekommen nur den Link als weitere Quelle.
                </p>
                <ul className="an-card-note" style={{ margin: '0 0 12px', paddingLeft: 18 }}>
                    {sources.map((s) => (
                        <li key={s.id}><strong>{s.label}</strong>: {s.ready ? 'bereit' : `Schlüssel fehlt (${s.keyEnv})`} – {s.note}</li>
                    ))}
                </ul>
                <RadarSourceProbe sources={sources} initialCredits={credits} />
            </section>
        </div>
    );
}
