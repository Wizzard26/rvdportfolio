import { roboto } from "@/app/fonts";
import styles from "@/components/skillset/styles.module.css";
import { countSkillProjects } from "@/lib/skillGroups";

// Kenntnisse als Gruppen ohne Stufen; je Technologie die Zahl der aktiven
// Showcase-Projekte mit passendem Technik-Tag (0 → keine Zahl).
export default function SkillGroups({ projects = [] }) {
    const groups = countSkillProjects(projects);
    return (
        <div className={styles.groups}>
            {groups.map((group) => (
                <div key={group.title} className={styles.group}>
                    <h3 className={`${roboto.className} ${styles.groupTitle}`}>{group.title}</h3>
                    <ul className={styles.groupList}>
                        {group.items.map((item) => (
                            <li key={item.label}>
                                {item.label}
                                {item.count > 0 && (
                                    <span className={styles.groupCount}>
                                        {' · '}{item.count} {item.count === 1 ? 'Projekt' : 'Projekte'}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </div>
    );
}
