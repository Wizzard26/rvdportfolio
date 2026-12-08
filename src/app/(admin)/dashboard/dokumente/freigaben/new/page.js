import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { FiArrowLeft } from 'react-icons/fi';
import ShareForm from '@/components/analytics/ShareForm';
import { createShareAction } from '@/lib/content/sharesActions';
import { getDocuments } from '@/lib/content/documentsStore';
import { getActiveTestimonials } from '@/lib/content/testimonialsStore';
import { getActivePrivateRefs } from '@/lib/content/privateRefsStore';
import { getPersonalInfosFor } from '@/lib/content/personalInfoStore';
import { getShareDefaults, applyShareDefaults } from '@/lib/content/shareDefaults';

export const dynamic = 'force-dynamic';

export default async function NewShare() {
    await requireAdminPage();
    const documents = getDocuments();
    const testimonials = getActiveTestimonials();
    const privateRefs = getActivePrivateRefs();
    const personalInfos = getPersonalInfosFor('shares');
    const defaults = getShareDefaults();
    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href="/dashboard/freigaben" className="an-back"><FiArrowLeft aria-hidden="true" /> Zu den Freigaben</Link>
                    <h1>Neue Freigabe</h1>
                </div>
            </div>
            <ShareForm action={createShareAction} documents={documents} testimonials={testimonials} privateRefs={privateRefs} personalInfos={personalInfos}
                       initial={applyShareDefaults({}, defaults)} defaults={defaults} />
        </div>
    );
}
