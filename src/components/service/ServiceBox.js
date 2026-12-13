import Link from "next/link";
import {roboto_condensed} from "@/app/fonts";
import Reveal from "@/components/reveal/Reveal";
import styles from "./styles.module.css";

// Optionaler Link unten in der Box; der Box-Titel steht versteckt im
// zugänglichen Namen, damit mehrere Links in der Linkliste unterscheidbar sind.
export default function ServiceBox({id, title, boxtext, link, linktext}) {
    return (
        <Reveal
            className={`card-dark col-12 col-md-6 col-lg-6 col-xl-3 ${styles.box}`}
            delay={0.1 * id}
        >
            <h3 className={`${roboto_condensed.className}`}>{title}</h3>
            <p>{boxtext} </p>
            {link && linktext && (
                <p className={styles.more}>
                    <Link href={link} className={`${roboto_condensed.className} ${styles.link}`}>
                        {linktext}<span className="visually-hidden">: {title}</span>
                    </Link>
                </p>
            )}
        </Reveal>
    )
}
