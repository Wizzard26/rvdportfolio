import { FiGlobe, FiLock, FiFileText, FiEye } from 'react-icons/fi';

// Karte im Freigabe-Formular mit Etikett, wo der Inhalt landet:
// public = auf der Freigabe-Seite sichtbar, intern = nur im Admin,
// pdf = fürs Anschreiben-PDF, mixed = teils sichtbar (Hinweis im note-Text).
const KINDS = {
    public: { icon: FiGlobe, label: 'Auf der Seite sichtbar' },
    intern: { icon: FiLock, label: 'Nur intern' },
    pdf: { icon: FiFileText, label: 'Für das Anschreiben-PDF' },
    mixed: { icon: FiEye, label: 'Teils sichtbar' },
};

export function VisBadge({ kind }) {
    const k = KINDS[kind];
    if (!k) return null;
    const Icon = k.icon;
    return <span className={`an-vis an-vis--${kind}`}><Icon aria-hidden="true" /> {k.label}</span>;
}

export default function ShareFormCard({ title, kind, note, children, className = '' }) {
    return (
        <section className={`an-sf-card ${title ? '' : 'an-sf-card--bare'} ${className}`.trim()}>
            <header className="an-sf-card-head">
                {title && <h2>{title}</h2>}
                <VisBadge kind={kind} />
            </header>
            {note && <p className="an-sf-note">{note}</p>}
            {children}
        </section>
    );
}
