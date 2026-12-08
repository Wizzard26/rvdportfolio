import { FiTool, FiHeart } from 'react-icons/fi';
import styles from './personalInfos.module.css';

// „Hinter dem Code“: Branchenwissen und Engagement/Hobbys. Wird auf der
// Freigabe-Seite (zugeordnete Einträge) und auf About-me (dafür freigegebene Einträge)
// genutzt. Branchenwissen zuerst — es zahlt direkt auf die Stelle ein.
function Meta({ p }) {
    const meta = [p.role, p.period].filter(Boolean).join(' · ');
    return meta ? <p className={styles.meta}>{meta}</p> : null;
}

function Item({ p }) {
    const Icon = p.kind === 'domain' ? FiTool : FiHeart;
    return (
        <li className={styles.card}>
            <div className={styles.cardHead}>
                <span className={styles.icon}><Icon aria-hidden="true" /></span>
                <h3 className={styles.title}>{p.title}</h3>
            </div>
            <Meta p={p} />
            {p.description && <p className={styles.text}>{p.description}</p>}
            {p.takeaway && (
                <p className={styles.takeaway}>{p.takeaway}</p>
            )}
        </li>
    );
}

// columns: 2 (Freigabe, neben Seitenleiste) oder 3 (volle Breite, About-me; Karten je Reihe gleich hoch).
export default function PersonalInfos({ items = [], heading = '', intro = '', centered = false, columns = 2 }) {
    const domain = items.filter((p) => p.kind === 'domain');
    const hobby = items.filter((p) => p.kind !== 'domain');
    if (!domain.length && !hobby.length) return null;

    return (
        <div className={styles.wrap} id="abseits-vom-code">
            {heading && <h2 className={`${styles.heading} ${centered ? styles.centered : ''}`.trim()}>{heading}</h2>}
            {intro && <p className={`${styles.intro} ${centered ? styles.centered : ''}`.trim()}>{intro}</p>}
            {domain.length > 0 && (
                <section className={styles.group} aria-label="Branchenwissen und Erfahrungen">
                    <h3 className={styles.groupTitle}>Branchenwissen &amp; Erfahrungen</h3>
                    <ul className={`${styles.grid} ${columns === 3 ? styles.grid3 : ''}`.trim()}>{domain.map((p) => <Item key={p.id} p={p} />)}</ul>
                </section>
            )}
            {hobby.length > 0 && (
                <section className={styles.group} aria-label="Engagement und Interessen">
                    <h3 className={styles.groupTitle}>Engagement &amp; Interessen</h3>
                    <ul className={`${styles.grid} ${columns === 3 ? styles.grid3 : ''}`.trim()}>{hobby.map((p) => <Item key={p.id} p={p} />)}</ul>
                </section>
            )}
        </div>
    );
}
