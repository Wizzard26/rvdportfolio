'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import {
    DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import {
    SortableContext, verticalListSortingStrategy, arrayMove, useSortable, sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FiMove, FiEdit2, FiTrash2, FiHeart, FiTool } from 'react-icons/fi';
import { reorderPersonalInfosAction, deletePersonalInfoAction, togglePersonalInfoAction } from '@/lib/content/personalInfoActions';
import StatusToggle from '@/components/analytics/StatusToggle';

function Row({ p, targets }) {
    const on = targets.filter((t) => p[`show_${t.key}`]);
    const meta = [p.role, p.period].filter(Boolean).join(' · ');
    const Icon = p.kind === 'domain' ? FiTool : FiHeart;
    return (
        <>
            <span className="an-media-badge" title={p.kind === 'domain' ? 'Domainwissen' : 'Hobby / Aktivität'}><Icon aria-hidden="true" /></span>
            <div className="an-station-main">
                <div className="an-station-title">
                    {p.title || '(ohne Titel)'}
                    {meta && <span className="an-badge">{meta}</span>}
                    {on.map((t) => <span key={t.key} className="an-badge an-badge--ok" title={t.hint}>{t.label}</span>)}
                    {!on.length && <span className="an-badge an-badge--warn" title="Für keinen Bereich freigegeben">nirgends freigegeben</span>}
                </div>
                {(p.description || p.takeaway) && <div className="an-station-sub">{p.description || p.takeaway}</div>}
            </div>
            <div className="an-station-actions">
                <StatusToggle action={togglePersonalInfoAction} id={p.id} active={!!p.is_active} />
                <Link href={`/dashboard/persoenliche-infos/${p.id}`} className="an-icon-btn" title="Bearbeiten"><FiEdit2 /></Link>
                <form action={deletePersonalInfoAction} className="an-inline-form">
                    <input type="hidden" name="id" value={p.id} />
                    <button type="submit" className="an-icon-btn an-danger" title="Löschen"><FiTrash2 /></button>
                </form>
            </div>
        </>
    );
}

function StaticRow({ p, targets }) {
    return (
        <li className="an-station">
            <span className="an-drag-handle" title="Ziehen"><FiMove aria-hidden="true" /></span>
            <Row p={p} targets={targets} />
        </li>
    );
}

function SortableRow({ p, targets }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id });
    const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
    return (
        <li ref={setNodeRef} style={style} className="an-station">
            <button type="button" className="an-drag-handle" title="Ziehen" {...attributes} {...listeners}>
                <FiMove aria-hidden="true" />
            </button>
            <Row p={p} targets={targets} />
        </li>
    );
}

// DnD-Baum erst nach dem Mount (client-only), sonst @dnd-kit SSR-Hydration-Mismatch.
export default function PersonalInfoList({ items: initial, emptyText, targets = [] }) {
    const [items, setItems] = useState(initial);
    useEffect(() => { setItems(initial); }, [initial]);

    const [mounted, setMounted] = useState(false);
    useEffect(() => { setMounted(true); }, []);

    const [, startTransition] = useTransition();
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const onDragEnd = ({ active, over }) => {
        if (!over || active.id === over.id) return;
        const oldIndex = items.findIndex((p) => p.id === active.id);
        const newIndex = items.findIndex((p) => p.id === over.id);
        if (oldIndex < 0 || newIndex < 0) return;
        const next = arrayMove(items, oldIndex, newIndex);
        setItems(next);
        startTransition(() => reorderPersonalInfosAction(next.map((p) => p.id)));
    };

    if (items.length === 0) return <p className="an-empty">{emptyText}</p>;

    if (!mounted) {
        return <ul className="an-stationlist">{items.map((p) => <StaticRow key={p.id} p={p} targets={targets} />)}</ul>;
    }

    return (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={items.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                <ul className="an-stationlist">{items.map((p) => <SortableRow key={p.id} p={p} targets={targets} />)}</ul>
            </SortableContext>
        </DndContext>
    );
}
