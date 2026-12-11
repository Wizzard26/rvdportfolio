// Zeitgesteuerte Veröffentlichung (client-sicher, ohne Server-Importe).
// published_at ist ein reines Datum (YYYY-MM-DD). Ein aktiver Beitrag ist ab
// 00:00 Uhr Europe/Berlin an diesem Tag öffentlich. Leere oder nicht-ISO-Werte
// gelten als veröffentlicht (Altbestand bleibt sichtbar).

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

// Heutiges Datum in Berlin als YYYY-MM-DD.
export function berlinToday(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
}

export function isScheduled(publishedAt, today = berlinToday()) {
    const d = String(publishedAt || '');
    return ISO_DATE.test(d) && d.slice(0, 10) > today;
}

// Öffentlich sichtbar: aktiv UND Datum erreicht.
export function isPostLive(post, today = berlinToday()) {
    return !!post?.is_active && !isScheduled(post.published_at, today);
}
