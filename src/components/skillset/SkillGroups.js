import { roboto } from "@/app/fonts";
import styles from "@/components/skillset/styles.module.css";
import { skillGroups } from "@/lib/skillGroups";

// Kenntnisse als Gruppen ohne Stufen (reine Anzeige, nicht klickbar).
export default function SkillGroups() {
    return (
        <div className={styles.groups}>
            {skillGroups.map((group) => (
                <div key={group.title} className={styles.group}>
                    <h3 className={`${roboto.className} ${styles.groupTitle}`}>{group.title}</h3>
                    <ul className={styles.groupList}>
                        {group.items.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                </div>
            ))}
        </div>
    );
}
