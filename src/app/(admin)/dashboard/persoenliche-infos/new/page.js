import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiArrowLeft } from 'react-icons/fi';
import PersonalInfoForm from '@/components/analytics/PersonalInfoForm';
import { createPersonalInfoAction } from '@/lib/content/personalInfoActions';
import { PERSONAL_KINDS, PERSONAL_TARGETS, normalizeKind } from '@/lib/content/personalInfoStore';

export const dynamic = 'force-dynamic';

export default async function NewPersonalInfo({ searchParams }) {
    await requireAdminPage();
    const sp = await searchParams;
    const kind = normalizeKind(sp?.kind);
    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href={`/dashboard/persoenliche-infos?tab=${kind}`} className="an-back"><FiArrowLeft aria-hidden="true" /> Zu den Persönlichen Infos</Link>
                    <h1>Neuer Eintrag</h1>
                </div>
            </div>
            <section className="an-card an-card-form">
                <PersonalInfoForm action={createPersonalInfoAction} kind={kind} kinds={PERSONAL_KINDS} targets={PERSONAL_TARGETS} />
            </section>
        </div>
    );
}
