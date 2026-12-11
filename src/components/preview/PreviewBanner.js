import styles from './preview.module.css';

// Hinweisleiste oben auf Vorschauseiten (nur für eingeloggte Admins gerendert).
export default function PreviewBanner({ children }) {
    return (
        <div className={styles.banner} role="status">
            <strong>Vorschau – nicht veröffentlicht</strong>
            {children ? <span> · {children}</span> : null}
        </div>
    );
}

// Status-Badge am einzelnen Eintrag: „Inaktiv" bzw. „Geplant · YYYY-MM-DD".
export function PreviewBadge({ label }) {
    if (!label) return null;
    return <span className={styles.badge}>{label}</span>;
}
