import { notFound } from 'next/navigation';
import { roboto } from '@/app/fonts';
import Markdown from '@/components/blog/Markdown';
import DocsShell from '@/components/docs/DocsShell';
import JsonLd from '@/components/seo/JsonLd';
import { pageMetadata, techArticleSchema, breadcrumbSchema, ogImageUrl } from '@/lib/seo';
import { getSpaceBySlug } from '@/lib/content/docSpacesStore';
import { getDocsBySpace, getDocBySpaceAndSlug } from '@/lib/content/postsStore';
import { buildDocTree, flattenDocs, extractHeadings } from '@/lib/docsTree';
import styles from '@/components/docs/docs.module.css';
import { isAdmin } from '@/lib/adminAuth';
import { PREVIEW_ROBOTS } from '@/lib/preview';
import { previewLabel } from '@/lib/previewLabel';
import PreviewBanner, { PreviewBadge } from '@/components/preview/PreviewBanner';

// Inhalte aus content.db (admin-editierbar) → dynamisch. Nur aktive Bereiche +
// Seiten sind öffentlich. `noindex` bleibt vorerst gesetzt (wie Blog).
// Eingeloggte Admins sehen inaktive Seiten/Bereiche als Vorschau (noindex, Banner).
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
    const { space, slug } = await params;
    const s = getSpaceBySlug(space);
    const doc = s ? getDocBySpaceAndSlug(s.id, slug) : null;
    const published = !!doc && !!s.is_active && !!doc.is_active;
    if (!doc || (!published && !(await isAdmin()))) {
        return pageMetadata({ title: 'Seite nicht gefunden', description: 'Diese Doku-Seite existiert nicht.', path: `/docs/${space}/${slug}`, noindex: true });
    }
    const meta = pageMetadata({
        title: `${doc.title} · ${s.name}`,
        description: doc.teaser || `Dokumentation: ${doc.title}`,
        path: `/docs/${s.slug}/${doc.slug}`,
        image: ogImageUrl(doc.title, s.name),
    });
    return published ? meta : { ...meta, robots: PREVIEW_ROBOTS };
}

export default async function DocPage({ params }) {
    const { space, slug } = await params;
    const s = getSpaceBySlug(space);
    const doc = s ? getDocBySpaceAndSlug(s.id, slug) : null;
    if (!doc) notFound();
    // Inaktive Seite oder inaktiver Bereich → 404, außer in der Admin-Vorschau.
    const preview = !(s.is_active && doc.is_active);
    if (preview && !(await isAdmin())) notFound();

    // In der Vorschau auch inaktive Seiten im Baum (echte Position prüfbar).
    const docs = getDocsBySpace(s.id, { publicOnly: !preview });
    const tree = buildDocTree(docs);
    const flat = flattenDocs(tree);
    const index = flat.findIndex((d) => d.id === doc.id);
    const prev = index > 0 ? flat[index - 1] : null;
    const next = index >= 0 && index < flat.length - 1 ? flat[index + 1] : null;
    const headings = extractHeadings(doc.body);

    return (
        <>
            {preview && <PreviewBanner>{s.is_active ? 'Diese Doku-Seite ist öffentlich noch nicht sichtbar' : 'Dieser Doku-Bereich ist inaktiv'}</PreviewBanner>}
            {!preview && <JsonLd data={[
                techArticleSchema(doc, s),
                breadcrumbSchema([
                    { name: 'Doku', path: '/docs' },
                    { name: s.name, path: `/docs/${s.slug}` },
                    { name: doc.title, path: `/docs/${s.slug}/${doc.slug}` },
                ]),
            ]} />}
            <DocsShell space={s} tree={tree} activeSlug={doc.slug} headings={headings} prev={prev} next={next}>
                {preview && <PreviewBadge label={previewLabel(doc) || 'Bereich inaktiv'} />}
                <h1 className={`${styles.docTitle} ${roboto.className}`}>{doc.title}</h1>
                {doc.subline && <p className={styles.docSubline}>{doc.subline}</p>}
                {doc.body && <Markdown>{doc.body}</Markdown>}
            </DocsShell>
        </>
    );
}
