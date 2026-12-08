import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FiArrowLeft } from 'react-icons/fi';
import PersonalInfoForm from '@/components/analytics/PersonalInfoForm';
import { updatePersonalInfoAction } from '@/lib/content/personalInfoActions';
import { getPersonalInfo, PERSONAL_KINDS, PERSONAL_TARGETS } from '@/lib/content/personalInfoStore';

export const dynamic = 'force-dynamic';

export default async function EditPersonalInfo({ params }) {
    await requireAdminPage();
    const { id } = await params;
    const info = getPersonalInfo(Number(id));
    if (!info) notFound();

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href={`/dashboard/persoenliche-infos?tab=${info.kind}`} className="an-back"><FiArrowLeft aria-hidden="true" /> Zu den Persönlichen Infos</Link>
                    <h1>Eintrag bearbeiten</h1>
                </div>
            </div>
            <section className="an-card an-card-form">
                <PersonalInfoForm action={updatePersonalInfoAction} info={info} kinds={PERSONAL_KINDS} targets={PERSONAL_TARGETS} />
            </section>
        </div>
    );
}
