// Blog-Beiträge der Kategorie „Fallstudie" (im Admin angelegt; Kategorien liegen
// als kommagetrennte Namen am Beitrag). Vergleich ohne Groß-/Kleinschreibung.
const CASE_STUDY_CATEGORIES = new Set(['fallstudie', 'fallstudien']);

export function isCaseStudyPost(post) {
    return (post?.categoryList || []).some((c) => CASE_STUDY_CATEGORIES.has(String(c).trim().toLowerCase()));
}
