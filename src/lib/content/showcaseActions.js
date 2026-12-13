'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
    createProject, updateProject, deleteProject, reorderProjects, setProjectActive,
} from '@/lib/content/showcaseStore';
import { saveUploadedImage, imageAiHint } from '@/lib/content/media';

// Server Actions für die Showcase-Projekte.

// Whitelist fest im Code hinterlegter interaktiver Komponenten.
const COMPONENTS = new Set(['CallEvent', 'WebPage', 'Slider', 'Lottogenerator', 'Cartsystem', 'Modalbox']);
const CATEGORIES = new Set(['shopware', 'react', 'codejs']);
const VARIANTS = new Set(['full', 'compact']);

function revalidate() {
    revalidatePath('/showcase');
    revalidatePath('/dashboard/showcase');
}

// Nach dem Speichern: Bei Galerie/Slider auf der Edit-Seite bleiben (dort liegt
// der Bild-Manager), sonst zurück zur Übersicht.
function afterSaveTarget(id, mediaType) {
    return (mediaType === 'gallery' || mediaType === 'slider') && id
        ? `/dashboard/showcase/${id}`
        : '/dashboard/showcase';
}

// KI-Kennzeichnung für Projektbilder: manueller Haken ODER (bei neuem Upload)
// Metadaten-Hinweis. Nur relevant, wenn das Medium ein Bild ist.
async function resolveAiImage(formData, mediaType) {
    if (mediaType !== 'image') return false;
    if (formData.get('ai_image') != null) return true;
    const file = formData.get('image');
    if (file && typeof file === 'object' && typeof file.arrayBuffer === 'function' && file.size > 0) {
        return await imageAiHint(file);
    }
    return false;
}

// Bestimmt das Medium je nach Typ: Bild (Upload hat Vorrang vor Auswahl),
// Video-Pfad oder Whitelist-Komponente.
async function resolveMedia(formData, mediaType) {
    if (mediaType === 'image') {
        const file = formData.get('image');
        if (file && typeof file === 'object' && typeof file.arrayBuffer === 'function' && file.size > 0) {
            return await saveUploadedImage(file); // kann werfen
        }
        return (formData.get('image_select') || '').toString();
    }
    if (mediaType === 'video') return (formData.get('video_path') || '').toString();
    if (mediaType === 'component') {
        const c = (formData.get('component') || '').toString();
        return COMPONENTS.has(c) ? c : '';
    }
    return '';
}

// Fallstudien-Link: nur interne Pfade (/blog/…), keine externen oder
// protokoll-relativen URLs (auch kein Backslash: „/\host" werten Browser wie „//host").
// null = ungültig, '' = leer.
const CASE_STUDY_ERROR = 'Fallstudie (Link): bitte einen internen Pfad angeben, z. B. /blog/fallstudie-calculator-builder';

function parseCaseStudyUrl(raw) {
    const v = (raw || '').toString().trim();
    if (!v) return '';
    return /^\/[^\s\\/][^\s\\]*$/.test(v) && v.length <= 300 ? v : null;
}

function parseCommon(formData) {
    const category = (formData.get('category') || 'shopware').toString();
    const variant = (formData.get('variant') || 'full').toString();
    return {
        category: CATEGORIES.has(category) ? category : 'shopware',
        variant: VARIANTS.has(variant) ? variant : 'full',
        name: (formData.get('name') || '').toString().trim(),
        headline: (formData.get('headline') || '').toString().trim(),
        intro: (formData.get('intro') || '').toString(),
        features: (formData.get('features') || '').toString(),
        tech: (formData.get('tech') || '').toString(),
        schema_type: (formData.get('schema_type') || '').toString(),
        application_category: (formData.get('application_category') || '').toString().trim(),
        media_type: (formData.get('media_type') || 'none').toString(),
        sandbox_html: (formData.get('sandbox_html') || '').toString(),
        sandbox_css: (formData.get('sandbox_css') || '').toString(),
        sandbox_js: (formData.get('sandbox_js') || '').toString(),
        media_alt: (formData.get('media_alt') || '').toString().trim(),
        case_study_url: parseCaseStudyUrl(formData.get('case_study_url')),
        is_active: formData.get('is_active') ? 1 : 0,
    };
}

export async function createProjectAction(prevState, formData) {
    await requireAdmin();
    const data = parseCommon(formData);
    if (!data.name) return { error: 'Titel fehlt', values: data };
    if (data.case_study_url === null) return { error: CASE_STUDY_ERROR, values: { ...data, case_study_url: (formData.get('case_study_url') || '').toString() } };
    let media;
    try { media = await resolveMedia(formData, data.media_type); } catch (e) { return { error: e.message, values: data }; }
    const ai_image = await resolveAiImage(formData, data.media_type);
    const id = createProject({ ...data, media, ai_image });
    revalidate();
    redirect(afterSaveTarget(Number(id), data.media_type));
}

export async function updateProjectAction(prevState, formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const data = parseCommon(formData);
    if (!data.name) return { error: 'Titel fehlt', values: { ...data, id } };
    if (data.case_study_url === null) return { error: CASE_STUDY_ERROR, values: { ...data, id, case_study_url: (formData.get('case_study_url') || '').toString() } };
    let media;
    try { media = await resolveMedia(formData, data.media_type); } catch (e) { return { error: e.message, values: { ...data, id } }; }
    // Kein neuer Upload & keine Auswahl bei image → vorhandenes Medium behalten.
    if (data.media_type === 'image' && !media) {
        media = (formData.get('current_media') || '').toString();
    }
    const ai_image = await resolveAiImage(formData, data.media_type);
    updateProject(id, { ...data, media, ai_image });
    revalidate();
    redirect(afterSaveTarget(id, data.media_type));
}

export async function deleteProjectAction(formData) {
    await requireAdmin();
    deleteProject(Number(formData.get('id')));
    revalidate();
}

// Aktiv/Entwurf umschalten (Ein-Klick aus der Liste).
export async function toggleProjectAction(formData) {
    await requireAdmin();
    setProjectActive(Number(formData.get('id')), formData.get('active') === '1');
    revalidate();
}

export async function reorderProjectsAction(category, orderedIds) {
    await requireAdmin();
    if (!Array.isArray(orderedIds)) return;
    reorderProjects(category, orderedIds);
    revalidate();
}
