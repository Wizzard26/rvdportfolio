import styles from "@/app/(portfolio)/blog/styles.module.css";
import Link from "next/link";
import Image from "next/image";
import {ranga, roboto} from "@/app/fonts";
import Reveal from "@/components/reveal/Reveal";
import AiBadge from "@/components/ai/AiBadge";

// Bildpfad: Uploads liegen als absoluter /media/…-Pfad vor, Alt-Bilder als
// bloßer Dateiname unter /img/blog/. Kein Bild → Platzhalter.
function imageSrc(image) {
    if (!image) return '/img/blog/no-image.jpg';
    return image.startsWith('/') ? image : `/img/blog/${image}`;
}

export default function BlogArticle ({blogEntry, button = false, articleCols = 'col-12', index}) {
    return (
        <Reveal
            delay={Math.min((index - 1) * 0.08, 0.32)}
            className={`${styles.blogEntryBox} ${articleCols} `} >
            <div className={`${styles.blogImageContainer}`}>
                {blogEntry.ai_image ? <AiBadge /> : null}
                {/* Dekorativer Zweitlink zum selben Ziel wie der Titel: aus Screenreader
                    und Tab-Reihenfolge genommen (kein namenloser/doppelter Link). */}
                <Link className={styles.blogImageLink} href={`/blog/${blogEntry.slug}`}
                      aria-hidden="true" tabIndex={-1}>
                    <Image className={`${styles.blogEntryImage}`} src={imageSrc(blogEntry.image)} width={640} height={360} alt="" />
                </Link>
            </div>

            <div className={`${styles.blogEntryTextBox}`} >
                <Link href={`/blog/${blogEntry.slug}`} className="blog-title"><h2 className={roboto.className}>{blogEntry.title}</h2></Link>
                <h3 className={ranga.className}>{blogEntry.subline}</h3>
                <p className={styles.blogTeaser}>{blogEntry.teaser}</p>
                { button &&
                    <Link href={`/blog/${blogEntry.slug}`}>Weiterlesen<span className="visually-hidden">: {blogEntry.title}</span></Link>
                }
            </div>
        </Reveal>
    )
}
