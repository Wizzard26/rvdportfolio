'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
    createPersonalInfo, updatePersonalInfo, deletePersonalInfo, reorderPersonalInfos, setPersonalInfoActive, normalizeKind, PERSONAL_TARGETS,
} from '@/lib/content/personalInfoStore';

function revalidate() {
    revalidatePath('/dashboard/persoenliche-infos');
    revalidatePath('/about-me');
    // Freigabe-Seiten und der CV-Assistent lesen pro Anfrage → keine Revalidierung nötig.
}

function parse(formData) {
    const g = (k) => (formData.get(k) || '').toString().trim();
    return {
        kind: normalizeKind(g('kind')),
        title: g('title'),
        role: g('role'),
        period: g('period'),
        description: g('description'),
        takeaway: g('takeaway'),
        keywords: g('keywords'),
        ...Object.fromEntries(PERSONAL_TARGETS.map((t) => [`show_${t.key}`, formData.get(`show_${t.key}`) ? 1 : 0])),
        is_active: formData.get('is_active') ? 1 : 0,
    };
}

const listUrl = (kind) => `/dashboard/persoenliche-infos?tab=${kind}`;

export async function createPersonalInfoAction(prevState, formData) {
    await requireAdmin();
    const data = parse(formData);
    if (!data.title) return { error: 'Titel fehlt', values: data };
    createPersonalInfo(data);
    revalidate();
    redirect(listUrl(data.kind));
}

export async function updatePersonalInfoAction(prevState, formData) {
    await requireAdmin();
    const id = Number(formData.get('id'));
    const data = parse(formData);
    if (!data.title) return { error: 'Titel fehlt', values: { ...data, id } };
    updatePersonalInfo(id, data);
    revalidate();
    redirect(listUrl(data.kind));
}

export async function deletePersonalInfoAction(formData) {
    await requireAdmin();
    deletePersonalInfo(Number(formData.get('id')));
    revalidate();
}

export async function togglePersonalInfoAction(formData) {
    await requireAdmin();
    setPersonalInfoActive(Number(formData.get('id')), formData.get('active') === '1');
    revalidate();
}

export async function reorderPersonalInfosAction(orderedIds) {
    await requireAdmin();
    if (!Array.isArray(orderedIds)) return;
    reorderPersonalInfos(orderedIds);
    revalidate();
}
