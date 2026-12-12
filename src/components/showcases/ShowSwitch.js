'use client';
import { track } from "@/lib/analytics/track";

// Tabs der Showcase. `key` bleibt stabil (Deep-Links, Kategorien in der DB);
// `track` ist der bisherige Analytics-Name, damit die Statistik vergleichbar
// bleibt, auch wenn sich die sichtbare Bezeichnung ändert.
export const SHOWCASE_TABS = [
    { key: 'shopware', label: 'Shopware', track: 'Shopware', sub: 'Eigene Plugins & Shop-Erweiterungen' },
    { key: 'react', label: 'Fullstack-Projekte', track: 'Next.js / React', sub: 'Plattformen, Portale & Web-Apps' },
    { key: 'codejs', label: 'JS-Widgets', track: 'JavaScript', sub: 'Slider, Rechner, Menüs & mehr' },
    { key: 'layouts', label: 'Grafik und Webdesign', track: 'Grafik und Webdesign', sub: 'Layouts & Gestaltung' },
];

// Echte Buttons (fokussierbar, Enter/Leertaste); aria-pressed markiert den
// aktiven Tab. `counts` = Anzahl aktiver Einträge je Tab (fehlt → keine Zahl).
// Untertitel nur auf breiten Bildschirmen (CSS blendet sie darunter aus).
export default function ShowSwitch({ cases, setCases, counts = {} }) {
    const switchTo = (tab) => {
        setCases(tab.key);
        track('interaction', { name: `Showcase-Tab: ${tab.track}` });
    };

    return (
        <div className="switch-btn" role="group" aria-label="Kategorie wählen">
            {SHOWCASE_TABS.map((tab) => {
                const active = cases === tab.key;
                const n = counts[tab.key];
                return (
                    <button key={tab.key} type="button" aria-pressed={active}
                            className={active ? 'active btn btn--primary-full' : 'btn btn--primary'}
                            onClick={() => switchTo(tab)}>
                        <span className="switch-label">
                            {tab.label}{typeof n === 'number' && <span className="switch-count"> · {n}</span>}
                        </span>
                        {' '}<span className="switch-sub">{tab.sub}</span>
                    </button>
                );
            })}
        </div>
    )
}
