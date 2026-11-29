import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiArrowLeft } from 'react-icons/fi';
import { getSuspiciousCompanyNames } from '@/lib/content/radarStore';
import RadarNameReview from '@/components/analytics/RadarNameReview';
import { formatNumber } from '@/lib/analytics/format';

export const dynamic = 'force-dynamic';

export default async function RadarNamenPage() {
    await requireAdminPage();
    const rows = getSuspiciousCompanyNames();

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href="/dashboard/radar" className="an-back"><FiArrowLeft aria-hidden="true" /> Zum Radar</Link>
                    <h1>Firmennamen prüfen</h1>
                    <p>{formatNumber(rows.length)} verdächtige Namen (ohne archivierte Firmen)</p>
                </div>
            </div>
            <section className="an-card an-full">
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    Frühere Scans haben den Seitentitel als Firmennamen übernommen – daher Namen wie „Karriere“,
                    „Senior Symfony Developer (m/w/d) E“, „Ihr Spezialist für …“ oder „Wartungsarbeiten“. Vorschlag ist
                    der Firmenname aus dem Impressum (vorab angehakt), sonst die Domain. „Impressum lesen“ holt bessere
                    Vorschläge live (Startseite + Impressum, robots-konform). Nur angehakte Zeilen werden übernommen;
                    jeder Vorschlag lässt sich vorher anpassen. Neue Scans wählen den Namen künftig selbst so.
                </p>
                <RadarNameReview rows={rows} />
            </section>
        </div>
    );
}
