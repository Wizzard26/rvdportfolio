'use client';
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    FiGrid, FiUsers, FiActivity, FiShare2, FiTarget, FiDatabase, FiFileText, FiLayers, FiDownload, FiBriefcase, FiInbox, FiEdit3, FiCpu, FiMessageSquare, FiMessageCircle, FiEyeOff, FiShield, FiRadio, FiSend, FiSmile,
} from "react-icons/fi";
import { roboto_condensed } from "@/app/fonts";

// Navigation der Admin-Sidebar, gruppiert. Reihenfolge = Anzeige.
const NAV_GROUPS = [
    {
        title: 'Analytics',
        items: [
            { href: '/dashboard', label: 'Überblick', icon: FiGrid, exact: true },
            { href: '/dashboard/audience', label: 'Zielgruppe', icon: FiUsers },
            { href: '/dashboard/behavior', label: 'Verhalten', icon: FiActivity },
            { href: '/dashboard/acquisition', label: 'Herkunft', icon: FiShare2 },
            { href: '/dashboard/goals', label: 'Ziele', icon: FiTarget },
            { href: '/dashboard/bots', label: 'KI & Bots', icon: FiCpu },
            { href: '/dashboard/assistant', label: 'KI-Assistent', icon: FiMessageCircle },
            { href: '/dashboard/sicherheit', label: 'Sicherheit', icon: FiShield },
            { href: '/dashboard/events', label: 'Ereignisse', icon: FiDatabase },
        ],
    },
    {
        title: 'Inhalte',
        items: [
            { href: '/dashboard/vita', label: 'Vita', icon: FiFileText },
            { href: '/dashboard/showcase', label: 'Showcase', icon: FiLayers },
            { href: '/dashboard/persoenliche-infos', label: 'Persönliche Infos', icon: FiSmile },
            { href: '/dashboard/blog', label: 'Blog & Doku', icon: FiEdit3 },
            { href: '/dashboard/dokumente', label: 'Dokumente', icon: FiDownload },
            { href: '/dashboard/freigaben', label: 'Freigaben', icon: FiSend },
            { href: '/dashboard/referenzen', label: 'Referenzen', icon: FiMessageSquare },
            { href: '/dashboard/vertrauliche-referenzen', label: 'Vertrauliche Referenzen', icon: FiEyeOff },
            { href: '/dashboard/bewerbungen', label: 'Bewerbungen', icon: FiBriefcase },
            { href: '/dashboard/angebote', label: 'Angebote', icon: FiInbox },
            { href: '/dashboard/radar', label: 'Radar', icon: FiRadio },
        ],
    },
];

export default function AdminSidebar() {
    const pathname = usePathname();

    return (
        <aside className="adm-sidebar">
            <div className={`adm-brand ${roboto_condensed.className}`}>
                <span className="adm-brand-name">René van Dinter</span>
                <span className="adm-brand-sub">Administration</span>
            </div>

            {NAV_GROUPS.map((group) => (
                <nav className="adm-nav" key={group.title}>
                    <div className="adm-nav-title">{group.title}</div>
                    <ul>
                        {group.items.map(({ href, label, icon: Icon, exact }) => {
                            const active = exact ? pathname === href : pathname.startsWith(href);
                            return (
                                <li key={href}>
                                    <Link href={href} className={active ? 'is-active' : ''}>
                                        <Icon aria-hidden="true" />
                                        <span>{label}</span>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </nav>
            ))}
        </aside>
    );
}
