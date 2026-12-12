import HeroContent from "@/components/herocontent/page";
import ShowcaseClient from "@/components/showcases/ShowcaseClient";
import JsonLd from "@/components/seo/JsonLd";
import { breadcrumbSchema, pageMetadata, showcaseSchema, siteConfig } from "@/lib/seo";
import { getProjects } from "@/lib/content/showcaseStore";
import { getGalleryItems } from "@/lib/content/galleryStore";
import Testimonials from "@/components/testimonials/Testimonials";
import { getActiveTestimonials, SHOWCASE_KEY } from "@/lib/content/testimonialsStore";
import { getSetting } from "@/lib/content/settingsStore";
import PreviewBanner from "@/components/preview/PreviewBanner";
import { isShowcasePreview, PREVIEW_ROBOTS } from "@/lib/preview";

export const dynamic = 'force-dynamic';

const metadata = pageMetadata({
    title: 'Showcase – Referenzen & Case Studies',
    description:
        'Ausgewählte Arbeiten von René van Dinter: Shopware-6-Plugins und Case Studies, React- und Next.js-Anwendungen, JavaScript-Demos sowie Layouts und Printdesign.',
    path: '/showcase',
});

// Admin-Vorschau (?preview=1 + Session) nie indexieren; sonst unverändert.
export async function generateMetadata({ searchParams }) {
    if (await isShowcasePreview(searchParams)) return { ...metadata, robots: PREVIEW_ROBOTS };
    return metadata;
}

// CollectionPage: markiert die Seite als kuratierte Sammlung von Arbeiten —
// die Form, in der Suchmaschinen und LLMs "zeig mir Referenzen von X"
// beantworten.
const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${siteConfig.url}/showcase/#collectionpage`,
    url: `${siteConfig.url}/showcase`,
    name: 'Showcase – Referenzen & Case Studies',
    description:
        'Ausgewählte Arbeiten aus Shopware-6-Entwicklung, React/Next.js, JavaScript sowie Grafik- und Webdesign.',
    inLanguage: siteConfig.lang,
    isPartOf: { '@id': `${siteConfig.url}/#website` },
    about: { '@id': `${siteConfig.url}/#person` },
    creator: { '@id': `${siteConfig.url}/#person` },
};

export default async function ShowCase({ searchParams }) {
    const pageName = "Showcase";
    // Vorschau: inaktive Projekte an ihrer echten Position mit anzeigen.
    const preview = await isShowcasePreview(searchParams);
    const projects = getProjects({ publicOnly: !preview });
    const shopwareProjects = projects.filter((p) => p.category === 'shopware');
    const reactProjects = projects.filter((p) => p.category === 'react');
    const codejsProjects = projects.filter((p) => p.category === 'codejs');
    const galleryItems = getGalleryItems({ publicOnly: true });
    const testimonials = getSetting(SHOWCASE_KEY) === '1' ? getActiveTestimonials() : [];
    // Untertitel unter den Tab-Namen: vorerst nur zur Ansicht, per Umgebungs-
    // variable einschaltbar (zur Laufzeit gelesen, ohne neuen Build).
    const showTabSubtitles = process.env.SHOWCASE_TAB_SUBTITLES === '1';

    return(
        <>
            {preview && <PreviewBanner>Showcase inklusive inaktiver Projekte</PreviewBanner>}
            <JsonLd data={[
                collectionSchema,
                showcaseSchema(preview ? projects.filter((p) => p.is_active) : projects),
                breadcrumbSchema([{ name: 'Showcase', path: '/showcase' }]),
            ]} />
            <HeroContent
                className={`hero-container`}
                pageName={pageName}
                imgPos="top"
                txtPos="right"
            />
            <ShowcaseClient
                shopwareProjects={shopwareProjects}
                reactProjects={reactProjects}
                codejsProjects={codejsProjects}
                galleryItems={galleryItems}
                showSubtitles={showTabSubtitles}
            />
            {testimonials.length > 0 && (
                <section>
                    <div className="content-inner">
                        <Testimonials items={testimonials} heading="Das sagen andere" />
                    </div>
                </section>
            )}
        </>
    )
}
