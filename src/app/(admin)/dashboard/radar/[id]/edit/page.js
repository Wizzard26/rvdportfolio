import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FiArrowLeft } from 'react-icons/fi';
import RadarCompanyForm from '@/components/analytics/RadarCompanyForm';
import { updateCompanyAction } from '@/lib/content/radarActions';
import { getCompany, getLatestSnapshot } from '@/lib/content/radarStore';

export const dynamic = 'force-dynamic';

export default async function EditRadarCompany({ params }) {
    await requireAdminPage();
    const { id } = await params;
    const company = getCompany(Number(id));
    if (!company) notFound();
    const scan = getLatestSnapshot(company.id, { raw: true });
    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href={`/dashboard/radar/${company.id}`} className="an-back"><FiArrowLeft aria-hidden="true" /> Zur Firma</Link>
                    <h1>Firma bearbeiten</h1>
                </div>
            </div>
            <section className="an-card an-card-form">
                <RadarCompanyForm action={updateCompanyAction} company={company} scan={scan ? { plattform: scan.plattform, version: scan.version, frontend: scan.frontend, theme: scan.theme_typ } : null} />
            </section>
        </div>
    );
}
