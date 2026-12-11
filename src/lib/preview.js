import { isAdmin } from '@/lib/adminAuth';

// Admin-Vorschau unveröffentlichter Inhalte (Showcase, Blog, Doku) in der echten
// Frontend-Darstellung. Nur mit gültiger Admin-Session (serverseitig geprüft) –
// ein ?preview-Parameter allein schaltet nichts frei. Nur lesend; Vorschau-
// Aufrufe zählen nicht in Analytics (/api/collect verwirft Admin-Requests).
// Öffentliche Listen (Sitemap, llms.txt, Startseite, Assistent) nutzen weiter
// publicOnly und sind davon nicht betroffen.

// Showcase: Vorschau nur bei ?preview=1 UND Admin-Session.
export async function isShowcasePreview(searchParams) {
    const sp = (await searchParams) || {};
    if (sp.preview !== '1') return false;
    return isAdmin();
}

// Robots für Vorschauseiten: nie indexieren, Links nicht folgen.
export const PREVIEW_ROBOTS = { index: false, follow: false, nocache: true };
