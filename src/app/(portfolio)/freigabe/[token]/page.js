import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { TbFileTypePdf } from "react-icons/tb";
import { FiDownload, FiLock, FiCheckCircle, FiArchive, FiLayers } from "react-icons/fi";
import { roboto_condensed } from "@/app/fonts";
import { getShareByToken, getShareRawByToken, shareCookieName, recordView, getConversation } from "@/lib/content/sharesStore";
import { unlockShareAction } from "@/lib/content/sharesActions";
import { SESSION_COOKIE } from "@/lib/auth";
import ShareResponse from "@/components/freigabe/ShareResponse";
import ShareKeyfacts from "@/components/freigabe/ShareKeyfacts";
import ShareVoices from "@/components/freigabe/ShareVoices";
import SharePrivateRefs from "@/components/freigabe/SharePrivateRefs";
import PersonalInfos from "@/components/personal/PersonalInfos";
import styles from "./styles.module.css";

const SENT_MSG = {
    question: 'Vielen Dank – Ihre Rückfrage ist angekommen. Ich melde mich zeitnah bei Ihnen.',
    termin: 'Vielen Dank – Ihre Terminvorschläge sind angekommen. Ich melde mich zur Abstimmung bei Ihnen.',
    bewertung: 'Vielen Dank für Ihre Bewertung – das hilft mir sehr weiter!',
};

export const dynamic = 'force-dynamic';

// Privater, per Link geteilter Bereich → nicht indexieren.
export const metadata = {
    title: 'Freigegebene Dokumente',
    robots: { index: false, follow: false },
};

// PLZ-Gate: fragt den Zugriffscode ab, bevor die Dokumente erscheinen.
function GateView({ token, title, error }) {
    return (
        <main className="main-content">
            <section>
                <div className="content-inner">
                    <div className={styles.gate}>
                        <FiLock aria-hidden="true" className={styles.gateIcon} />
                        <h1 className={roboto_condensed.className}>Geschützter Bereich</h1>
                        <p>{title ? `„${title}“ ist ` : 'Dieser Bereich ist '}durch einen Zugriffscode geschützt.
                            Bitte geben Sie den Code ein, den Sie erhalten haben.</p>
                        {error && <p className={styles.gateError}>Der Code ist nicht korrekt. Bitte versuchen Sie es erneut.</p>}
                        <form action={unlockShareAction} className={styles.gateForm}>
                            <input type="hidden" name="token" value={token} />
                            <input name="code" inputMode="numeric" autoComplete="off" placeholder="Zugriffscode"
                                   aria-label="Zugriffscode" required autoFocus />
                            <button type="submit" className={styles.gateBtn}>Freischalten</button>
                        </form>
                    </div>
                </div>
            </section>
        </main>
    );
}

function ShareView({ share, sent, conversation, rated }) {
    const many = share.documents.length > 1;
    const voices = share.testimonials || [];
    const hasVoices = voices.length > 0;
    const privateRefs = share.privateRefs || [];
    // Datum fürs Wasserzeichen (serverseitig, force-dynamic → frisch pro Aufruf).
    const stamp = new Date().toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });
    return (
        <main className="main-content">
            <section>
                <div className="content-inner">
                    {SENT_MSG[sent] && (
                        <p className={styles.sentBanner}><FiCheckCircle aria-hidden="true" /> {SENT_MSG[sent]}</p>
                    )}
                    <div className={styles.shareGrid}>
                        <div className={styles.shareMain}>
                            <header className={styles.teaser}>
                                <h1 className={roboto_condensed.className}>{share.title || 'Freigegebene Dokumente'}</h1>
                                {share.company && <p className={styles.forWhom}>Zusammengestellt für {share.company}</p>}
                                {share.message && <p className={styles.message}>{share.message}</p>}
                            </header>

                            <div className={`${styles.topBand} ${hasVoices ? styles.topBandTwo : ''}`}>
                                <ShareKeyfacts share={share} inBand={hasVoices} />
                                {hasVoices && <ShareVoices items={voices} />}
                            </div>

                            {share.documents.length === 0 ? (
                                <p>Für diese Freigabe sind derzeit keine Dokumente hinterlegt.</p>
                            ) : (
                                <>
                                    <div className={styles.tiles}>
                                        {share.documents.map((d) => (
                                            <a key={d.id} href={d.file} download className={styles.tile}>
                                                <TbFileTypePdf aria-hidden="true" className={styles.tilePdf} />
                                                <span className={styles.tileTitle}>{d.title}</span>
                                                <span className={styles.tileDownload}><FiDownload aria-hidden="true" /> PDF herunterladen</span>
                                            </a>
                                        ))}
                                    </div>

                                    {many && (
                                        <div className={styles.actions}>
                                            <a href={`/freigabe/${share.token}/download`} className={styles.allBtn}>
                                                <FiArchive aria-hidden="true" /> Alle Unterlagen herunterladen (ZIP)
                                            </a>
                                        </div>
                                    )}
                                </>
                            )}

                            {share.show_showcase_cta ? (
                                <div className={styles.actions}>
                                    <a href="/showcase" target="_blank" rel="noopener noreferrer" className={styles.allBtn}>
                                        <FiLayers aria-hidden="true" /> Meine Referenzprojekte ansehen
                                    </a>
                                </div>
                            ) : null}

                            {privateRefs.length > 0 && (
                                <SharePrivateRefs items={privateRefs} company={share.company} stamp={stamp} />
                            )}

                            <PersonalInfos items={share.personalInfos || []} />

                            <p className={styles.note}>Diese Dokumente wurden privat über einen persönlichen Link mit Ihnen geteilt.</p>
                        </div>

                        <div className={styles.shareSide}>
                            <ShareResponse token={share.token} conversation={conversation} confirmedSlot={share.confirmed_slot} rated={rated} />
                        </div>
                    </div>
                </div>
            </section>
        </main>
    );
}

// Nach einer Absage durch den Arbeitgeber.
function RejectedView() {
    return (
        <main className="main-content">
            <section>
                <div className="content-inner">
                    <div className={styles.gate}>
                        <FiCheckCircle aria-hidden="true" className={styles.gateIcon} />
                        <h1 className={roboto_condensed.className}>Vielen Dank für Ihre Rückmeldung</h1>
                        <p>Der Vorgang ist damit abgeschlossen. Vielen Dank für Ihr ehrliches Feedback – das hilft mir sehr weiter.</p>
                    </div>
                </div>
            </section>
        </main>
    );
}

function ClosedView() {
    return (
        <main className="main-content">
            <section>
                <div className="content-inner">
                    <div className={styles.gate}>
                        <FiCheckCircle aria-hidden="true" className={styles.gateIcon} />
                        <h1 className={roboto_condensed.className}>Vielen Dank!</h1>
                        <p>Dieser Zugang wurde geschlossen. Der Link ist nicht mehr gültig.</p>
                    </div>
                </div>
            </section>
        </main>
    );
}

export default async function SharePage({ params, searchParams }) {
    const { token } = await params;
    const sp = await searchParams;
    const share = getShareByToken(token);
    if (!share) {
        // Gerade selbst geschlossen? → Dank-Ansicht statt 404.
        if (sp?.closed === '1' && getShareRawByToken(token)) return <ClosedView />;
        notFound();
    }

    const cookieStore = await cookies();
    const isOwner = !!cookieStore.get(SESSION_COOKIE)?.value; // eigene Vorschau nicht zählen

    if (share.access_code) {
        const unlocked = cookieStore.get(shareCookieName(share.id))?.value === '1';
        if (!unlocked) {
            return <GateView token={token} title={share.title} error={sp?.gate === '1'} />;
        }
    }

    // Hat der Arbeitgeber selbst abgesagt? → Vorgang abgeschlossen.
    if (share.employer_closed) return <RejectedView />;

    if (!isOwner) recordView(share.id);

    const conversation = getConversation(share.id);
    return <ShareView share={share} sent={sp?.sent} conversation={conversation} rated={share.rated_at > 0} />;
}
