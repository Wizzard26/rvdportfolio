import { getSetting, setSetting } from './settingsStore';

// Standardwerte für neue Freigaben: was bei fast jeder Bewerbung gleich ist
// (Dokumente, Verfügbarkeit, Arbeitsmodell, Gehalt, Mobilität, Link-Laufzeit).
// Gespeichert als ein JSON-Eintrag in settings. Neue Freigaben — manuell oder aus
// dem Radar — starten damit vorausgefüllt; bereits gesetzte Werte gewinnen immer.

const KEY = 'share_defaults';

export const DEFAULT_FIELDS = [
    'availability', 'employment_type', 'hours_from', 'hours_to', 'work_model',
    'salary_amount', 'salary_period', 'salary_hours', 'salary_basis', 'salary_tiers', 'salary_public',
    'mobility', 'show_showcase_cta',
];

const isEmpty = (v) => v == null || v === '' || v === 0 || v === '0' || v === '[]' || (Array.isArray(v) && !v.length);

export function getShareDefaults() {
    try {
        const d = JSON.parse(getSetting(KEY) || 'null');
        return d && typeof d === 'object' ? d : null;
    } catch { return null; }
}

export function saveShareDefaults(values = {}) {
    const d = { saved_at: new Date().toISOString().slice(0, 10) };
    for (const k of DEFAULT_FIELDS) d[k] = values[k] ?? '';
    d.documentIds = (values.documentIds || []).map(Number).filter(Boolean);
    d.expires_days = Math.max(0, parseInt(values.expires_days, 10) || 0);
    setSetting(KEY, JSON.stringify(d));
    return d;
}

export function clearShareDefaults() {
    setSetting(KEY, '');
}

function plusDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}

// Standardwerte in Freigabe-Daten einsetzen — nur in leere Felder.
export function applyShareDefaults(data = {}, defaults = getShareDefaults()) {
    if (!defaults) return data;
    const out = { ...data };
    for (const k of DEFAULT_FIELDS) if (isEmpty(out[k]) && !isEmpty(defaults[k])) out[k] = defaults[k];
    if (isEmpty(out.documentIds) && defaults.documentIds?.length) out.documentIds = defaults.documentIds;
    if (isEmpty(out.expires_at) && defaults.expires_days > 0) out.expires_at = plusDays(defaults.expires_days);
    return out;
}
