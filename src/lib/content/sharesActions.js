'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import {
    createShare, updateShare, deleteShare, setShareActive, getShareByToken, getShareRawByToken,
    normalizeCode, shareCookieName, getShareForResponse, addQuestion, addAppointment, submitRejection, confirmSlot,
    addOwnerMessage, submitRating,
} from '@/lib/content/sharesStore';
import { sendOwnerMail } from '@/lib/mail';
import { siteConfig } from '@/lib/seo';
import { RATING_FACTORS } from '@/lib/applicationStatus';
import { syncOpportunityJobText, syncOpportunityStatusFromShare } from '@/lib/content/radarStore';

// Server Actions für die Freigaben (Dokument-Sammlungen mit geheimem Link).

function revalidate() {
    revalidatePath('/dashboard/freigaben');
    revalidatePath('/dashboard/bewerbungen');
}

function parse(formData) {
    const g = (k) => (formData.get(k) || '').toString();
    return {
        title: g('title'),
        message: g('message'),
        purpose: g('purpose'),
        company: g('company'),
        street: g('street'),
        zip: g('zip'),
        city: g('city'),
        contact: g('contact'),
        contact_gender: g('contact_gender'),
        position: g('position'),
        employment_type: g('employment_type'),
        hours_from: g('hours_from'),
        hours_to: g('hours_to'),
        work_model: g('work_model'),
        availability: g('availability'),
        salary_amount: g('salary_amount'),
        salary_period: g('salary_period'),
        salary_hours: g('salary_hours'),
        salary_basis: g('salary_basis'),
        // Gestaffelte Angabe: Zeilen paarweise (Std./Woche + Betrag) → JSON.
        salary_tiers: JSON.stringify(formData.getAll('salary_tier_hours').map((h, i) => ({
            hours: h, amount: (formData.getAll('salary_tier_amount')[i] || '').toString(),
        }))),
        salary_public: formData.get('salary_public') ? 1 : 0,
        skills: g('skills'),
        highlights: g('highlights'),
        motivation: g('motivation'),
        mobility: g('mobility'),
        job_ref: g('job_ref'),
        job_text: g('job_text'),
        job_text_url: g('job_text_url'),
        job_text_source: g('job_text_source'),
        job_text_at: g('job_text_at'),
        cover_subject: g('cover_subject'),
        cover_letter: g('cover_letter'),
        cover_analysis: g('cover_analysis'),
        cover_at: g('cover_at'),
        show_showcase_cta: formData.get('show_showcase_cta') ? 1 : 0,
        testimonialIds: formData.getAll('testimonial_ids').map((v) => Number(v)).filter(Boolean),
        privateRefIds: formData.getAll('private_ref_ids').map((v) => Number(v)).filter(Boolean),
        personalInfoIds: formData.getAll('personal_info_ids').map((v) => Number(v)).filter(Boolean),
        email: g('email'),
        website: g('website'),
        access_code: g('access_code'),
        sent_at: g('sent_at'),
        expires_at: g('expires_at'),
        status: g('status'),
        interview_at: g('interview_at'),
        interview_contact: g('interview_contact'),
        interview_people: g('interview_people'),
        decision_date: g('decision_date'),
        rejection_reason: g('rejection_reason'),
        followup_at: g('followup_at'),
        feedback_expected_at: g('feedback_expected_at'),
        feedback_expected_note: g('feedback_expected_note'),
        followed_up_at: g('followed_up_at'),
        followed_up_note: g('followed_up_note'),
        notes: g('notes'),
        is_active: formData.get('is_active') ? 1 : 0,
        documentIds: formData.getAll('document_ids').map((v) => Number(v)).filter(Boolean),
    };
}

export async function createShareAction(prevState, formData) {
    await requireAdmin();
    const data = parse(formData);
    if (!data.title.trim()) return { error: 'Titel fehlt', values: data };
    if (data.documentIds.length === 0) return { error: 'Bitte mindestens ein Dokument auswählen.', values: data };
    const { id } = createShare(data);
    revalidate();
    // Auf der gerade angelegten Freigabe bleiben (Referenzen/Dokumente weiter pflegen).
    redirect(`/dashboard/dokumente/freigaben/${id}`);
}

// Radar-Chance zur Freigabe mitziehen (Absage / keine Rückmeldung).
function syncRadar(shareId, status) {
    const companies = syncOpportunityStatusFromShare(shareId, status);
    if (!companies.length) return;
    revalidatePath('/dashboard/radar');
    companies.forEach((cid) => revalidatePath(`/dashboard/radar/${cid}`));
}

export async function updateShareAction(prevState, formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const data = parse(formData);
    if (!data.title.trim()) return { error: 'Titel fehlt', values: { ...data, id } };
    if (data.documentIds.length === 0) return { error: 'Bitte mindestens ein Dokument auswählen.', values: { ...data, id } };
    updateShare(id, data);
    syncOpportunityJobText(id, data.job_text);
    syncRadar(id, data.status);
    revalidate();
    // Nicht zur Liste springen — auf der Freigabe bleiben (mehrere Referenzen nacheinander).
    redirect(`/dashboard/dokumente/freigaben/${id}`);
}

export async function deleteShareAction(formData) {
    await requireAdmin();
    deleteShare(Number(formData.get('id')));
    revalidate();
    revalidatePath('/dashboard/radar', 'layout');
}

export async function toggleShareAction(formData) {
    await requireAdmin();
    setShareActive(Number(formData.get('id')), formData.get('active') === '1');
    revalidate();
}

// Öffentliches PLZ-Gate: prüft den Code gegen die hinterlegte PLZ und setzt bei
// Erfolg ein Cookie, das die Freigabe-Seite freischaltet.
export async function unlockShareAction(formData) {
    const token = (formData.get('token') || '').toString();
    const code = (formData.get('code') || '').toString();
    const share = getShareByToken(token);
    if (share && share.access_code && normalizeCode(code) === normalizeCode(share.access_code)) {
        (await cookies()).set(shareCookieName(share.id), '1', {
            httpOnly: true, sameSite: 'lax', path: `/freigabe/${token}`, maxAge: 60 * 60 * 24 * 7,
        });
        redirect(`/freigabe/${token}`);
    }
    redirect(`/freigabe/${token}?gate=1`);
}

// ---- Öffentliche Reaktionen des Arbeitgebers (per Token, kein Login) ----

function esc(s) {
    return (s || '').toString().replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function adminLink(id) {
    return `${siteConfig.url}/dashboard/dokumente/freigaben/${id}`;
}
async function notify(share, titel, bodyHtml) {
    const wer = share.company || share.title || 'Ein Arbeitgeber';
    const absender = [esc(share.contact), share.email && `&lt;${esc(share.email)}&gt;`, esc(share.website)].filter(Boolean).join(' · ');
    await sendOwnerMail(
        `Bewerbung: ${titel} – ${wer}`,
        `<p><strong>${esc(wer)}</strong> hat auf „${esc(share.title)}" reagiert:</p>${bodyHtml}
         ${absender ? `<p>Absender: ${absender}</p>` : ''}
         <p><a href="${adminLink(share.id)}">Im Admin öffnen</a></p>`,
        share.email,
    );
}

export async function submitQuestionAction(formData) {
    const token = (formData.get('token') || '').toString();
    const message = (formData.get('message') || '').toString().trim();
    const share = getShareForResponse(token);
    if (!share || !message) redirect(`/freigabe/${token}`);
    addQuestion(share.id, message);
    revalidate();
    await notify(share, 'Rückfrage', `<blockquote>${esc(message).replace(/\n/g, '<br>')}</blockquote>`);
    redirect(`/freigabe/${token}?sent=question`);
}

export async function submitAppointmentAction(formData) {
    const token = (formData.get('token') || '').toString();
    const slots = [1, 2, 3, 4].map((i) => (formData.get(`slot_${i}`) || '').toString().trim()).filter(Boolean);
    const contact = (formData.get('contact') || '').toString().trim();
    const people = (formData.get('people') || '').toString().trim();
    const message = (formData.get('message') || '').toString().trim();
    const share = getShareForResponse(token);
    if (!share || slots.length === 0) redirect(`/freigabe/${token}`);
    addAppointment(share.id, slots, { contact, people, message });
    revalidate();
    const list = slots.map((s) => `<li>${esc(s.replace('T', ' '))} Uhr</li>`).join('');
    const rows = [
        contact && `<p><strong>Ansprechpartner:in:</strong> ${esc(contact)}</p>`,
        people && `<p><strong>Weitere Teilnehmer:</strong> ${esc(people)}</p>`,
        message && `<blockquote>${esc(message)}</blockquote>`,
    ].filter(Boolean).join('');
    await notify(share, 'Terminvorschlag', `<ul>${list}</ul>${rows}`);
    redirect(`/freigabe/${token}?sent=termin`);
}

export async function submitRatingAction(formData) {
    const token = (formData.get('token') || '').toString();
    const share = getShareForResponse(token);
    if (!share) redirect(`/freigabe/${token}`);
    const data = {};
    RATING_FACTORS.forEach((f) => { data[f.key] = formData.get(`rating_${f.key}`); });
    submitRating(share.id, data);
    revalidate();
    const stars = (n) => '★'.repeat(Number(n) || 0) + '☆'.repeat(5 - (Number(n) || 0));
    const rows = RATING_FACTORS.map((f) => `${esc(f.label)}: ${stars(data[f.key])}`).join('<br>');
    await notify(share, 'Bewertung', `<p>${rows}</p>`);
    redirect(`/freigabe/${token}?sent=bewertung`);
}

export async function submitRejectionAction(formData) {
    const token = (formData.get('token') || '').toString();
    const share = getShareForResponse(token);
    if (!share) redirect(`/freigabe/${token}`);
    const data = { reason: (formData.get('reason') || '').toString().trim() };
    RATING_FACTORS.forEach((f) => { data[f.key] = formData.get(`rating_${f.key}`); });
    submitRejection(share.id, data);
    syncRadar(share.id, 'absage');
    revalidate();
    const stars = (n) => '★'.repeat(Number(n) || 0) + '☆'.repeat(5 - (Number(n) || 0));
    const ratingRows = RATING_FACTORS.map((f) => `${esc(f.label)}: ${stars(data[f.key])}`).join('<br>');
    await notify(share, 'Absage', `
        <p>${data.reason ? esc(data.reason).replace(/\n/g, '<br>') : '(kein Grund angegeben)'}</p>
        <p>${ratingRows}</p>`);
    redirect(`/freigabe/${token}?sent=absage`);
}

// Admin bestätigt einen vom Arbeitgeber vorgeschlagenen Termin.
export async function confirmSlotAction(formData) {
    await requireAdmin();
    confirmSlot(Number(formData.get('id')), (formData.get('slot') || '').toString());
    revalidate();
}

// René schreibt eine Nachricht in den Gesprächsverlauf (aus dem Admin).
export async function addOwnerMessageAction(formData) {
    await requireAdmin();
    addOwnerMessage(Number(formData.get('id')), (formData.get('message') || '').toString());
    revalidate();
}

// „Alles heruntergeladen": schließt den Zugang (Freigabe wird deaktiviert, Link
// danach ungültig). Vom Empfänger auf der Freigabe-Seite ausgelöst.
export async function finishShareAction(formData) {
    const token = (formData.get('token') || '').toString();
    const share = getShareRawByToken(token);
    if (share) setShareActive(share.id, false);
    revalidatePath(`/freigabe/${token}`);
    redirect(`/freigabe/${token}?closed=1`);
}
