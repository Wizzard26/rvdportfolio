import HeroContent from "@/components/herocontent/page";
import Teaser from "@/components/teaser/page";
import { getQuoteData } from "@/utils/getQuoteData";
import {ranga, roboto} from "@/app/fonts";
import styles from "./styles.module.css";
import Button from "@/components/button/Button";
import SkillGroups from "@/components/skillset/SkillGroups";
import { getProjects } from "@/lib/content/showcaseStore";
import BlockqoutesClient from "@/components/blockqoutes/BlockqoutesClient";
import ActivitySection from "@/components/activity/ActivitySection";
import RoleTyper from "@/components/about/RoleTyper";
import Testimonials from "@/components/testimonials/Testimonials";
import { getActiveTestimonials, ABOUT_KEY } from "@/lib/content/testimonialsStore";
import { getSetting } from "@/lib/content/settingsStore";
import { getPersonalInfosFor } from "@/lib/content/personalInfoStore";
import PersonalInfos from "@/components/personal/PersonalInfos";
import JsonLd from "@/components/seo/JsonLd";
import { breadcrumbSchema, pageMetadata, siteConfig } from "@/lib/seo";

// Dynamisch rendern, damit die Entwickler-Aktivität zur REQUEST-Zeit auf dem
// Server geholt wird (nur dort liegen die ACTIVITY_*-Tokens). Bei statischem
// Build-Prerender fehlen die Tokens → die Heatmap wäre dauerhaft weg. Der teure
// Abruf bleibt via unstable_cache (getActivity) auf 1×/Tag begrenzt.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
    title: 'Entwickler mit Designhintergrund',
    description:
        'Über 15 Jahre Erfahrung aus Agentur und E-Commerce: Shopware-6- und Web-Development mit React und Next.js – mit dem Blick eines gelernten Mediengestalters.',
    path: '/about-me',
});

// ProfilePage statt WebPage: sagt Suchmaschinen und LLMs, dass diese Seite das
// Profil einer Person beschreibt — und verweist über `mainEntity` auf das
// Person-Schema aus dem Layout.
const profileSchema = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': `${siteConfig.url}/about-me/#profilepage`,
    url: `${siteConfig.url}/about-me`,
    name: 'Über mich – René van Dinter',
    inLanguage: siteConfig.lang,
    isPartOf: { '@id': `${siteConfig.url}/#website` },
    mainEntity: { '@id': `${siteConfig.url}/#person` },
};

export default async function AboutMe() {
    const pageName = "AboutMe";
    //const { author, quote } = await getQuoteData();
    const quoteData = await getQuoteData();
    const testimonials = getSetting(ABOUT_KEY) === '1' ? getActiveTestimonials() : [];
    const personalInfos = getPersonalInfosFor('about');

    return (
        <>
            <JsonLd data={[profileSchema, breadcrumbSchema([{ name: 'Über mich', path: '/about-me' }])]} />
            <main className="main-content">
            <HeroContent
                className={`hero-container`}
                pageName={pageName}
                imgPos="top"
            />
            <Teaser
                className="main--teaser"
                pageName={pageName}
                afterText={<RoleTyper />}
            />
            <BlockqoutesClient quoteData={quoteData}  />
            <section className="secondary--bg">
                <div className="content-inner">
                    <h2 className={`${roboto.className} is--centered`}>Meine Kenntnisse</h2>
                    <div className={'row'}>
                        <div className={`col-12 col-md-6`}>
                            <h2 className={roboto.className}>Erworbene Fähigkeiten</h2>
                            <SkillGroups projects={getProjects({ publicOnly: true })} />
                        </div>
                        <div className={'col-12 col-md-6'}>
                            <h2 className={roboto.className}>Das digitale Credo</h2>
                            <h3 className={ranga.className}><span className={styles.inQoute}>Digitaler Darwinismus</span> Weiterentwickeln statt „Das haben wir immer so gemacht“</h3>
                            <p>Im Web setzt sich nicht die stärkste Lösung durch, sondern die anpassungsfähigste. Frameworks, Standards und Werkzeuge ändern sich ständig – zuletzt am deutlichsten durch KI.</p>
                            <p>Für mich gehört sie heute zum Werkzeugkasten wie Git oder Docker. Ich nutze sie täglich – für Routinearbeit, Tests, Recherche und als zweites Paar Augen im Code-Review. Architektur, Entscheidungen und die Verantwortung für den Code bleiben bei mir. So entstehen Projekte schneller, ohne dass Qualität oder Wartbarkeit leiden.</p>
                            <p>Diese Seite ist selbst ein Beispiel dafür – bis hin zum eigenen KI-Assistenten, der nur aus meinen echten Unterlagen antwortet.</p>
                        </div>
                    </div>
                </div>
            </section>

            <ActivitySection />


            <section>
                <div className="content-inner">
                    <h2 className={`${roboto.className} is--centered`}>Aufgabenbereiche und Arbeitsweisen</h2>
                    <div className={'row'}>
                        <div className={'col-12 col-md-6'}>
                            <h3 className={ranga.className}>Arbeiten als Shopware- und Web-Developer</h3>
                            <p>Heute entwickle ich vor allem im Shopware-6-Umfeld: Plugins mit PHP und Symfony, Storefront-Themes mit Twig und SCSS und Erweiterungen der Administration mit Vue.js. Daneben baue ich Web-Apps mit React und Next.js, vom Frontend bis zum eigenen Admin-Backend. Bevor ich loslege, arbeite ich mich in die Anforderung ein, kläre offene Punkte und plane die Umsetzung so, dass sie sich später gut erweitern lässt. Sauberer, wartbarer Code und aktuelle Standards sind für mich die Grundlage, nicht die Kür.</p>
                            <p>Im Team setze ich auf kurze Wege: früh abstimmen, Zwischenstände zeigen, Feedback direkt einarbeiten. So fallen Änderungen auf, solange sie noch wenig Aufwand machen. Am Ende zählt für mich ein Ergebnis, das technisch stabil läuft, sich gut bedienen lässt und auch nach dem Livegang noch gut zu pflegen ist.</p>
                        </div>
                        <div className={'col-12 col-md-6'}>
                            <h3 className={ranga.className}>Mein Fundament: Mediengestalter Digital und Print</h3>
                            <p>Bevor Code zu meinem Beruf wurde, habe ich gestaltet: Logos, Geschäftsausstattungen, Flyer, Plakate und Weblayouts – vom Briefing über Konzept und Entwurf bis zur fertigen Datei. Dabei habe ich gelernt, Kundenwünsche in eine klare visuelle Lösung zu übersetzen, und warum Typografie, Farbe und Weißraum über die Wirkung entscheiden. Außerdem habe ich gelernt, Termine zu halten, auch wenn mehrere Projekte gleichzeitig laufen.</p>
                            <p>Dieses Handwerk nutze ich heute als Entwickler jeden Tag: Ich setze Designvorlagen nicht nur um, ich verstehe sie, und ich erkenne früh, wo ein Layout in der Umsetzung hakt. Mit Designern spreche ich dieselbe Sprache. Und wenn es keine Vorlage gibt, entwerfe ich selbst eine durchdachte Oberfläche.</p>
                        </div>
                    </div>
                    <div className="col-12 is--centered">
                        <Button
                            href="/contact"
                            title="Sie haben Fragen?"
                            style="secondary-full"
                            text="Sie haben Fragen?"
                        />
                    </div>
                </div>
            </section>

            {personalInfos.length > 0 && (
                <section className="secondary--bg">
                    <div className="content-inner">
                        <h2 className={`${roboto.className} is--centered`}>Abseits vom Code</h2>
                        <PersonalInfos items={personalInfos} columns={3} centered
                                       intro="Branchenwissen aus früheren Tätigkeiten und was mich neben der Entwicklung beschäftigt." />
                    </div>
                </section>
            )}

            {testimonials.length > 0 && (
                <section className="secondary--bg">
                    <div className="content-inner">
                        <h2 className={`${roboto.className} is--centered`}>Das sagen andere</h2>
                        <Testimonials items={testimonials} heading="" />
                    </div>
                </section>
            )}
            </main>
        </>
    )
}