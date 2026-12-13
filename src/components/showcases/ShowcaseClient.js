'use client';
import { ranga, roboto_condensed } from "@/app/fonts";
import ShowCases from "@/components/showcases/ShowCases";
import ShowSwitch, { SHOWCASE_TABS } from "@/components/showcases/ShowSwitch";
import { useState, useEffect, useRef } from "react";

// Der interaktive Teil der Showcase-Seite (Tab-Umschaltung).
//
// Ausgelagert, damit `showcase/page.js` eine Server-Component bleiben kann:
// Nur Server-Components dürfen `metadata` exportieren — als 'use client'-Seite
// hätte die Showcase keinen eigenen Titel und keine eigene Beschreibung
// bekommen können.
//
// Einleitungstext und Switch liegen in einer gemeinsamen Zeile und teilen sich
// den `cases`-State mit der Galerie darunter; deshalb verläuft die Grenze zum
// Client hier und nicht enger.
export default function ShowcaseClient({ shopwareProjects = [], reactProjects = [], codejsProjects = [], galleryItems = [] }) {
    const [cases, setCases] = useState('shopware');
    const listTopRef = useRef(null);
    const barRef = useRef(null);

    // Anzahl je Tab: nur aktive Einträge (in der Admin-Vorschau sind auch inaktive dabei).
    // Grafik und Webdesign bewusst ohne Zahl.
    const activeCount = (arr) => arr.filter((x) => x.is_active !== 0).length;
    const counts = {
        shopware: activeCount(shopwareProjects),
        react: activeCount(reactProjects),
        codejs: activeCount(codejsProjects),
    };

    // Tab-Wechsel weiter unten: zurück an den Anfang der Liste (unter die
    // klebende Tab-Leiste), damit man nicht mitten in der neuen Kategorie landet.
    const changeCase = (key) => {
        setCases(key);
        const el = listTopRef.current;
        if (!el) return;
        // Ziel: Leiste sitzt an ihrer Ruheposition direkt über der Liste.
        const top = el.getBoundingClientRect().top + window.scrollY - (barRef.current?.offsetHeight || 0);
        if (window.scrollY > top) {
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
        }
    };

    // Deep-Link vom CV-Assistenten: /showcase#project-<id> öffnet die richtige
    // Kategorie und scrollt zum Projekt (auch wenn es in einem anderen Tab liegt).
    // Tab-Deep-Link (z. B. von der Startseite): /showcase#layouts öffnet den Tab.
    useEffect(() => {
        const key = window.location.hash.slice(1);
        if (key && SHOWCASE_TABS.some((t) => t.key === key)) setCases(key);
        const m = window.location.hash.match(/^#project-(\d+)$/);
        if (!m) return undefined;
        const pid = Number(m[1]);
        const has = (arr) => arr.some((p) => p.id === pid);
        const cat = has(shopwareProjects) ? 'shopware'
            : has(reactProjects) ? 'react'
                : has(codejsProjects) ? 'codejs' : null;
        if (!cat) return undefined;
        setCases(cat);
        const t = setTimeout(() => {
            document.getElementById(`project-${pid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 160);
        return () => clearTimeout(t);
    }, [shopwareProjects, reactProjects, codejsProjects]);

    return (
        <main className="main-content">
            <section>
                <div className="content-inner">
                    <h1 className={`${roboto_condensed.className}`}>Case Studies</h1>
                    <h2 className={`${ranga.className}`}>Referenzen, Auftragsarbeiten und Fingerübungen</h2>
                    <p>Hier finden Sie Arbeiten, die ich in den letzten Jahren angefertigt habe. Diese
                        entstanden für Wettbewerbe, freie Mitarbeit bei verschiedenen Agenturen sowie in
                        meiner Festanstellung als Frontend-Entwickler.</p>
                    <p>Die Sammlung besteht sowohl aus Auftragsarbeiten als auch aus Arbeiten, die einfach
                        nur zu eigenen Trainingszwecken erstellt wurden.</p>
                </div>
            </section>
            {/* Tab-Leiste klebt beim Scrollen durch die Liste oben (Header scrollt
                mit, das mobile Menü liegt mit z-index 10+ darüber). */}
            <div className="showcase-tabs" ref={barRef}>
                <div className="content-inner">
                    <ShowSwitch cases={cases} setCases={changeCase} counts={counts} />
                </div>
            </div>
            <div ref={listTopRef} />
            <ShowCases
                cases={cases}
                shopwareProjects={shopwareProjects}
                reactProjects={reactProjects}
                codejsProjects={codejsProjects}
                galleryItems={galleryItems}
            />
        </main>
    )
}
