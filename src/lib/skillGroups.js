// Kenntnisse auf /about-me: Gruppen ohne Stufen. Zu jeder Technologie zählt die
// Seite die AKTIVEN Showcase-Projekte, die sie als Technik-Tag tragen.
// `tags` = Schreibweisen, unter denen die Technologie im Feld „Technik“ der
// Showcase-Projekte vorkommt (Vergleich ohne Groß-/Kleinschreibung). Wer im Admin
// eine neue Schreibweise einführt, ergänzt sie hier. Ohne `tags` keine Zahl.
export const skillGroups = [
    {
        title: 'Shopware',
        items: [
            { label: 'PHP', tags: ['PHP'] },
            { label: 'Symfony', tags: ['Symfony'] },
            { label: 'Twig', tags: ['Twig'] },
            { label: 'Vue.js (Admin)', tags: ['Vue.js', 'Vue', 'Vue 3'] },
            { label: 'Store-API', tags: ['Store-API', 'Store API'] },
        ],
    },
    {
        title: 'Frontend',
        items: [
            { label: 'JavaScript', tags: ['JavaScript', 'JS'] },
            { label: 'React', tags: ['React', 'React.js'] },
            { label: 'Next.js', tags: ['Next.js', 'NextJS'] },
            { label: 'SCSS', tags: ['SCSS', 'Sass', 'SASS/LESS'] },
            { label: 'HTML/CSS', tags: ['HTML/CSS', 'HTML', 'HTML5', 'CSS', 'CSS3'] },
        ],
    },
    {
        title: 'Backend & Betrieb',
        items: [
            { label: 'REST-APIs', tags: ['REST-APIs', 'REST-API', 'REST API', 'REST'] },
            { label: 'MySQL', tags: ['MySQL', 'MariaDB', 'MySQL/MariaDB'] },
            { label: 'Docker', tags: ['Docker', 'Docker Compose'] },
            { label: 'Git', tags: ['Git'] },
        ],
    },
    {
        title: 'Gestaltung',
        items: [
            { label: 'UI/UX' },
            { label: 'Typografie' },
            { label: 'Weblayout' },
        ],
    },
];

// Anzahl der Projekte je Technologie (ein Projekt zählt pro Technologie einmal,
// auch wenn es mehrere Schreibweisen trägt).
export function countSkillProjects(projects) {
    const norm = (s) => String(s).trim().toLowerCase();
    const tagSets = projects.map((p) => new Set((p.techList || []).map(norm)));
    return skillGroups.map((group) => ({
        ...group,
        items: group.items.map((item) => {
            const tags = (item.tags || []).map(norm);
            const count = tags.length ? tagSets.filter((set) => tags.some((t) => set.has(t))).length : 0;
            return { label: item.label, count };
        }),
    }));
}
