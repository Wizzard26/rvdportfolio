import { isScheduled } from '@/lib/publishDate';

// Badge-Text für einen unveröffentlichten Eintrag (client-sicher):
// inaktiv → „Inaktiv", aktiv aber Datum in der Zukunft → „Geplant · YYYY-MM-DD".
// Veröffentlichte Einträge bekommen kein Badge.
export function previewLabel(item, { scheduling = false } = {}) {
    if (!item) return null;
    if (!item.is_active) return 'Inaktiv';
    if (scheduling && isScheduled(item.published_at)) return `Geplant · ${String(item.published_at).slice(0, 10)}`;
    return null;
}
