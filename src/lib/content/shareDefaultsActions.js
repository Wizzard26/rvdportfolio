'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { revalidatePath } from 'next/cache';
import { DEFAULT_FIELDS, saveShareDefaults, clearShareDefaults } from '@/lib/content/shareDefaults';

// Aktuellen Formularstand (Standard-Felder + Dokumente + Laufzeit) als
// Standardwerte für neue Freigaben merken.
export async function saveShareDefaultsAction(formData) {
    await requireAdmin();
    const g = (k) => (formData.get(k) || '').toString().trim();
    const values = {};
    for (const k of DEFAULT_FIELDS) values[k] = g(k);
    values.salary_public = formData.get('salary_public') ? 1 : 0;
    values.show_showcase_cta = formData.get('show_showcase_cta') ? 1 : 0;
    values.salary_tiers = JSON.stringify(formData.getAll('salary_tier_hours').map((h, i) => ({
        hours: String(h), amount: String(formData.getAll('salary_tier_amount')[i] || ''),
    })).filter((t) => t.hours || t.amount));
    values.documentIds = formData.getAll('document_ids');
    // Laufzeit: „Tage“-Feld, sonst aus einem gesetzten Ablaufdatum ableiten.
    let days = parseInt(g('expires_days'), 10) || 0;
    if (!days && /^\d{4}-\d{2}-\d{2}$/.test(g('expires_at'))) {
        days = Math.round((new Date(`${g('expires_at')}T12:00:00`) - new Date()) / 86400000);
    }
    values.expires_days = Math.max(0, days);
    const saved = saveShareDefaults(values);
    revalidatePath('/dashboard/dokumente/freigaben/new');
    return { ok: true, saved };
}

export async function clearShareDefaultsAction() {
    await requireAdmin();
    clearShareDefaults();
    revalidatePath('/dashboard/dokumente/freigaben/new');
    return { ok: true };
}
