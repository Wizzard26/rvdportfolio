import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiPlus } from 'react-icons/fi';
import { getPersonalInfos, countPersonalInfos, PERSONAL_KINDS, PERSONAL_TARGETS, normalizeKind } from '@/lib/content/personalInfoStore';
import PersonalInfoList from '@/components/analytics/PersonalInfoList';

export const dynamic = 'force-dynamic';

const NOTES = {
    hobby: 'Hobbys, Aktivitäten und Ehrenamt – z. B. Vereinsvorstand, Turniere, Zeichnen, Schach. Konkret statt Schlagwort: Rolle, Dauer und was du dort tust.',
    domain: 'Branchenwissen aus früheren Berufen und Tätigkeiten – z. B. Automotive durch die Kfz-Ausbildung, Industrieanlagen durch Tankkorrosionsschutz, Bau und Immobilien durch Akustik/Trockenbau. Der „Bezug zur Arbeit“ zeigt, warum das für einen Shop oder eine Software in dieser Branche zählt.',
};

export default async function PersonalInfosAdmin({ searchParams }) {
    await requireAdminPage();
    const sp = await searchParams;
    const tab = normalizeKind(sp?.tab);
    const items = getPersonalInfos(tab);
    const counts = countPersonalInfos();
    const current = PERSONAL_KINDS.find((k) => k.key === tab);

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <h1>Persönliche Infos</h1>
                    <p>Was nicht im Lebenslauf steht, aber etwas über Persönlichkeit und Fachwissen sagt · pro Freigabe zuordenbar</p>
                </div>
                <Link href={`/dashboard/persoenliche-infos/new?kind=${tab}`} className="an-btn-primary">
                    <FiPlus aria-hidden="true" /> Neuer Eintrag
                </Link>
            </div>

            <div className="an-tabs">
                {PERSONAL_KINDS.map((k) => (
                    <Link key={k.key} href={`/dashboard/persoenliche-infos?tab=${k.key}`} className={`an-tab${k.key === tab ? ' is-active' : ''}`}>
                        {k.label} <span className="an-muted" style={{ fontSize: '0.85em' }}>({counts[k.key]})</span>
                    </Link>
                ))}
            </div>

            <section className="an-card">
                <p className="an-card-note" style={{ marginTop: 0 }}>
                    {NOTES[tab]} Pro Eintrag gibst du gezielt frei, wo er erscheinen darf: Freigaben (dort zusätzlich je
                    Freigabe zuordnen), Über mich, CV-Assistent. Reihenfolge per Ziehen.
                </p>
                <PersonalInfoList items={items} targets={PERSONAL_TARGETS} emptyText={`Noch keine Einträge unter „${current.label}“ – füge oben den ersten hinzu.`} />
            </section>
        </div>
    );
}
