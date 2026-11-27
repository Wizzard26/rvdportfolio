import { requireAdminPage } from '@/lib/adminAuth';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FiArrowLeft } from 'react-icons/fi';
import ShareForm from '@/components/analytics/ShareForm';
import { updateShareAction, addOwnerMessageAction } from '@/lib/content/sharesActions';
import { getShare, getShareEvents, getConversation } from '@/lib/content/sharesStore';
import { getDocuments } from '@/lib/content/documentsStore';
import { getActiveTestimonials } from '@/lib/content/testimonialsStore';
import { getActivePrivateRefs } from '@/lib/content/privateRefsStore';
import { getRadarContextForShare } from '@/lib/content/radarStore';
import { siteConfig } from '@/lib/seo';
import { getShareDefaults } from '@/lib/content/shareDefaults';
import ShareLink from '@/components/analytics/ShareLink';
import ShareTimeline from '@/components/analytics/ShareTimeline';
import ShareReactions from '@/components/analytics/ShareReactions';
import ShareConversation from '@/components/freigabe/ShareConversation';

export const dynamic = 'force-dynamic';

export default async function EditShare({ params }) {
    await requireAdminPage();
    const { id } = await params;
    const share = getShare(Number(id));
    if (!share) notFound();
    const documents = getDocuments();
    const testimonials = getActiveTestimonials();
    const privateRefs = getActivePrivateRefs();
    const events = getShareEvents(share.id);
    const conversation = getConversation(share.id);
    const radarUrl = getRadarContextForShare(share.id)?.quell_url || '';

    return (
        <div className="an-dashboard">
            <div className="an-head">
                <div>
                    <Link href="/dashboard/freigaben" className="an-back"><FiArrowLeft aria-hidden="true" /> Zu den Freigaben</Link>
                    <h1>Freigabe bearbeiten</h1>
                    <ShareLink path={`/freigabe/${share.token}`} />
                </div>
            </div>
            <div className="an-edit-grid">
                <div className="an-edit-main">
                    <ShareReactions share={share} />
                    <section className="an-card an-card-form an-card-wide">
                        <ShareForm action={updateShareAction} share={share} documents={documents} testimonials={testimonials} privateRefs={privateRefs} radarUrl={radarUrl} shareUrl={`${siteConfig.url}/freigabe/${share.token}`} defaults={getShareDefaults()} />
                    </section>
                </div>
                <aside className="an-edit-side">
                    <section className="an-card">
                        <h2 className="an-catgroup-title">Gesprächsverlauf</h2>
                        <ShareConversation
                            messages={conversation}
                            perspective="owner"
                            sendAction={addOwnerMessageAction}
                            hiddenName="id"
                            hiddenValue={share.id}
                            placeholder="Antwort an den Arbeitgeber …"
                        />
                    </section>
                    <section className="an-card">
                        <h2 className="an-catgroup-title">Verlauf</h2>
                        <ShareTimeline events={events} />
                    </section>
                </aside>
            </div>
        </div>
    );
}
