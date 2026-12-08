'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getSessionId } from '@/lib/analytics/track';
import styles from './assistant.module.css';

const STARTERS = [
    'Welche Erfahrung hast du mit Shopware?',
    'Womit arbeitest du am liebsten?',
    'Bist du aktuell verfügbar?',
    'Zeig mir ein Projekt.',
];

const INTRO = {
    role: 'bot',
    lead: 'Moin! Ich bin Renés KI-Assistent und beantworte Fragen zu seinem Profil – Erfahrung, Projekte, Tech-Stack, Verfügbarkeit. Die Antworten kommen ausschließlich aus seinen echten Unterlagen.',
    items: [],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function AssistantWidget() {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState([INTRO]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const listRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        if (open) inputRef.current?.focus();
    }, [open]);

    useEffect(() => {
        const list = listRef.current;
        if (!list) return;
        // Neue Antwort: an ihren Anfang scrollen (längere Texte sonst nur ab dem Ende sichtbar).
        const all = list.querySelectorAll('[data-msg]');
        const last = all[all.length - 1];
        const top = !loading && last?.dataset.msg === 'bot'
            ? list.scrollTop + last.getBoundingClientRect().top - list.getBoundingClientRect().top - 8
            : list.scrollHeight;
        list.scrollTo({ top, behavior: 'smooth' });
    }, [messages, loading]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        if (open) window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    // Von außen öffnbar (z. B. Hero-CTA „Fragen Sie meinen KI-Assistenten"):
    // ein entkoppeltes Custom-Event statt globalem State.
    useEffect(() => {
        const onOpen = () => setOpen(true);
        window.addEventListener('assistant:open', onOpen);
        return () => window.removeEventListener('assistant:open', onOpen);
    }, []);

    // Anonymes „geöffnet"-Signal (cookiefrei) – zeigt im Dashboard, wie oft der
    // Assistent überhaupt aufgeklappt wird. Kein Frage-Inhalt, kein Cookie.
    useEffect(() => {
        if (!open) return;
        try {
            fetch('/api/assistant', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ event: 'open', sid: getSessionId(), path: window.location.pathname }),
                keepalive: true,
            }).catch(() => {});
        } catch { /* Tracking darf nie stören */ }
    }, [open]);

    const ask = async (question) => {
        const q = question.trim();
        if (!q || loading) return;
        setMessages((m) => [...m, { role: 'user', text: q }]);
        setInput('');
        setLoading(true);
        try {
            // Kleiner „Denkprozess": Antwort UND Mindestdenkzeit abwarten, damit
            // der Tipp-Indikator sichtbar bleibt und sich das Ganze natürlich anfühlt.
            const [res] = await Promise.all([
                fetch('/api/assistant', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ question: q, sid: getSessionId(), path: window.location.pathname }),
                }),
                sleep(650),
            ]);
            const data = await res.json();
            setMessages((m) => [...m, {
                role: 'bot',
                lead: data.lead || (data.items?.length ? '' : 'Dazu habe ich gerade keine Antwort.'),
                items: data.items || [],
            }]);
        } catch {
            setMessages((m) => [...m, { role: 'bot', lead: 'Da ist etwas schiefgelaufen – bitte versuch es gleich noch einmal.', items: [] }]);
        } finally {
            setLoading(false);
        }
    };

    const onSubmit = (e) => {
        e.preventDefault();
        ask(input);
    };

    const showStarters = messages.length <= 1 && !loading;

    return (
        <>
            <button
                type="button"
                className={styles.launcher}
                aria-expanded={open}
                aria-controls="cv-assistant-panel"
                aria-label={open ? 'Schließen' : 'Fragen zu René?'}
                onClick={() => setOpen((v) => !v)}
            >
                <span aria-hidden="true" className={styles.launcherIcon}>{open ? '✕' : '💬'}</span>
                <span className={styles.launcherLabel}>{open ? 'Schließen' : 'Fragen zu René?'}</span>
            </button>

            {open && (
                <section id="cv-assistant-panel" className={styles.panel} aria-label="René-KI-Assistent">
                    <header className={styles.head}>
                        <div>
                            <strong>René-KI-Assistent</strong>
                            <span className={styles.headSub}>KI · antwortet nur aus echten Unterlagen</span>
                        </div>
                        <button type="button" className={styles.close} aria-label="Assistent schließen" onClick={() => setOpen(false)}>✕</button>
                    </header>

                    <div className={styles.messages} ref={listRef}>
                        {messages.map((m, i) => (
                            m.role === 'user' ? (
                                <div key={i} data-msg="user" className={styles.user}><p>{m.text}</p></div>
                            ) : (
                                <div key={i} data-msg="bot" className={styles.bot}>
                                    {m.lead ? <p>{m.lead}</p> : null}
                                    {/* Antwort als Text → Quellen nur noch kompakt als Links. */}
                                    {m.items?.length > 0 && m.items.every((it) => !it.text) && m.lead ? (
                                        <div className={styles.sources}>
                                            <span className={styles.sourcesLabel}>Mehr dazu</span>
                                            {m.items.map((it) => (
                                                <Link key={it.url + it.label} href={it.url} className={styles.sourceLink} onClick={() => setOpen(false)}>
                                                    {it.label} →
                                                </Link>
                                            ))}
                                        </div>
                                    ) : m.items?.map((it) => (
                                        <div key={it.url + it.label} className={styles.source}>
                                            {it.text ? <span className={styles.sourceText}>{it.text}</span> : null}
                                            <Link href={it.url} className={styles.link} onClick={() => setOpen(false)}>
                                                {it.label} →
                                            </Link>
                                        </div>
                                    ))}
                                </div>
                            )
                        ))}
                        {loading && (
                            <div className={styles.bot}>
                                <p className={styles.typing} aria-label="schaut nach">
                                    <span className={styles.dot} /><span className={styles.dot} /><span className={styles.dot} />
                                </p>
                            </div>
                        )}
                    </div>

                    {showStarters && (
                        <div className={styles.starters}>
                            {STARTERS.map((s) => (
                                <button key={s} type="button" className={styles.chip} onClick={() => ask(s)}>{s}</button>
                            ))}
                        </div>
                    )}

                    <form className={styles.form} onSubmit={onSubmit}>
                        <input
                            ref={inputRef}
                            className={styles.input}
                            type="text"
                            value={input}
                            maxLength={500}
                            placeholder="Frage zu Renés Profil …"
                            aria-label="Deine Frage"
                            onChange={(e) => setInput(e.target.value)}
                        />
                        <button type="submit" className={styles.send} disabled={loading || !input.trim()}>Senden</button>
                    </form>
                </section>
            )}
        </>
    );
}
