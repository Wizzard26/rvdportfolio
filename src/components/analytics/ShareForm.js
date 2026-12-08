'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FiActivity, FiBriefcase, FiEdit3, FiExternalLink, FiKey, FiLayout, FiPlus, FiTrash2 } from 'react-icons/fi';
import {
    buildShareText, PURPOSE_LABELS, CONTACT_GENDER_LABELS,
    EMPLOYMENT_LABELS, WORK_MODEL_LABELS, SALARY_PERIOD_LABELS,
    SALARY_BASIS_LABELS, DEFAULT_FULLTIME_HOURS, MAX_SALARY_TIERS, salaryText, salaryProRataText, salaryTierLines,
} from '@/lib/shareTemplate';
import { STATUS_LABELS, STATUS_ORDER, DONE_STATUS } from '@/lib/applicationStatus';
import ShareDocumentPicker from '@/components/analytics/ShareDocumentPicker';
import ShareTestimonialPicker from '@/components/analytics/ShareTestimonialPicker';
import SharePersonalInfoPicker from '@/components/analytics/SharePersonalInfoPicker';
import SharePrivateRefPicker from '@/components/analytics/SharePrivateRefPicker';
import ShareJobText from '@/components/analytics/ShareJobText';
import ShareCoverLetter from '@/components/analytics/ShareCoverLetter';
import ShareDefaultsBox from '@/components/analytics/ShareDefaultsBox';
import ShareFormCard from '@/components/analytics/ShareFormCard';

// Bereiche des Formulars in der Reihenfolge des Arbeitsablaufs. Alle Tabs
// bleiben im DOM (nur ausgeblendet) — so landen beim Speichern weiterhin alle
// Felder im FormData, und Assistent/Standardwerte lesen das ganze Formular.
const TABS = [
    { id: 'stelle', label: 'Stelle & Firma', icon: FiBriefcase },
    { id: 'anschreiben', label: 'Anschreiben', icon: FiEdit3 },
    { id: 'seite', label: 'Seiteninhalt', icon: FiLayout },
    { id: 'zugang', label: 'Zugang & Standard', icon: FiKey },
    { id: 'verlauf', label: 'Status & Notizen', icon: FiActivity },
];
const TAB_IDS = TABS.map((t) => t.id);
const RETURN_KEY = 'share-form-return';

// Serverfehler dem Tab zuordnen, in dem das Feld liegt.
const errorTabOf = (msg = '') => (/Dokument/i.test(msg) ? 'seite' : /Titel/i.test(msg) ? 'stelle' : null);

const trimmed = (x) => (x || '').toString().trim();

function todayPlus(days) {
    const d = new Date();
    d.setDate(d.getDate() + (Number(days) || 0));
    return d.toISOString().slice(0, 10);
}

// Lokale Datumsrechnung (YYYY-MM-DD, ohne UTC-Versatz).
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (iso) => new Date(`${iso}T12:00:00`);
function addDays(iso, days) {
    const d = fromIso(iso);
    d.setDate(d.getDate() + days);
    return isoLocal(d);
}
function addWorkdays(iso, days) {
    const d = fromIso(iso);
    while (days > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) days -= 1; }
    return isoLocal(d);
}
// Freitag dieser (offset 0) bzw. der nächsten Kalenderwoche (offset 1, Woche Mo–So).
// Ist der Freitag dieser Woche schon vorbei (Sa/So), gilt der kommende.
function fridayOf(offset) {
    const d = new Date();
    const mon0 = (d.getDay() + 6) % 7; // Mo = 0 … So = 6
    let toFri = 4 - mon0 + offset * 7;
    if (toFri < 0) toFri += 7;
    d.setDate(d.getDate() + toFri);
    return isoLocal(d);
}
// Angekündigte Rückmeldung → erwartetes Datum (Wiedervorlage = 2 Werktage danach).
const FEEDBACK_SPANS = [
    { label: 'diese Woche', note: 'Melden sich noch diese Woche', date: () => fridayOf(0) },
    { label: 'nächste Woche', note: 'Melden sich nächste Woche', date: () => fridayOf(1) },
    { label: 'in 2 Wochen', note: 'Melden sich in ca. 2 Wochen', date: () => addDays(isoLocal(new Date()), 14) },
    { label: 'in 3 Wochen', note: 'Melden sich in ca. 3 Wochen', date: () => addDays(isoLocal(new Date()), 21) },
    { label: 'Ende des Monats', note: 'Melden sich bis Monatsende', date: () => { const d = new Date(); return isoLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); } },
];

export default function ShareForm({ action, share, documents = [], testimonials = [], privateRefs = [], personalInfos = [], radarUrl = '', shareUrl = '', previewPath = '', initial = null, defaults = null }) {
    const [state, formAction, pending] = useActionState(action, { error: null, values: null });
    const v = state.values || share || initial || {};

    const formRef = useRef(null);

    // Aktiver Tab steht im URL-Hash (#anschreiben …): Neuladen/Zurück landet am selben
    // Ort, der Radar springt nach dem Anlegen direkt zum Anschreiben.
    const [tab, setTab] = useState('stelle');
    const tabRef = useRef(tab);
    tabRef.current = tab;
    // Nach dem Speichern leitet die Action um und die Seite baut sich neu auf —
    // der zuletzt offene Tab kommt aus der Sitzung zurück (nur wenige Sekunden gültig).
    useEffect(() => {
        const h = window.location.hash.slice(1);
        let ret = null;
        try {
            ret = JSON.parse(sessionStorage.getItem(RETURN_KEY) || 'null');
            sessionStorage.removeItem(RETURN_KEY);
        } catch { /* ohne Storage: Standard-Tab */ }
        if (TAB_IDS.includes(h)) setTab(h);
        else if (ret && Date.now() - ret.at < 20000 && TAB_IDS.includes(ret.tab)) {
            setTab(ret.tab);
            window.history.replaceState(null, '', `#${ret.tab}`);
        }
        if (ret && Date.now() - ret.at < 20000) setSaved(true);
    }, []);
    // Mobil scrollt die Tab-Leiste horizontal → aktiven Tab sichtbar halten.
    useEffect(() => {
        // Nur die Leiste selbst scrollen (scrollIntoView würde auch die Seite verschieben).
        const el = document.getElementById(`sf-tab-${tab}`);
        const bar = el?.parentElement;
        if (!bar || bar.scrollWidth <= bar.clientWidth) return;
        const left = el.offsetLeft - bar.offsetLeft;
        if (left < bar.scrollLeft || left + el.offsetWidth > bar.scrollLeft + bar.clientWidth) {
            bar.scrollTo({ left: Math.max(0, left - 16), behavior: 'smooth' });
        }
    }, [tab]);
    const goTo = (id) => {
        setTab(id);
        window.history.replaceState(null, '', `#${id}`);
    };

    // Ungespeicherte Änderungen je Tab (Punkt am Tab + Hinweis an der Speichern-Leiste).
    const [dirty, setDirty] = useState({});
    const anyDirty = Object.keys(dirty).length > 0;
    const [errorTab, setErrorTab] = useState(null);
    const [saved, setSaved] = useState(false);

    // Ergebnis des Speicherns: Bei Erfolg leitet die Action um (state bleibt gleich),
    // bei einem Fehler kommt ein neuer state zurück → in den betroffenen Tab springen.
    const submitState = useRef(null);
    const showError = !!state.error && state !== submitState.current?.before;
    useEffect(() => {
        const sub = submitState.current;
        if (!sub?.before) return;
        if (pending) { sub.started = true; return; }
        if (!sub.started) return;
        const failed = state !== sub.before && !!state.error;
        submitState.current = { before: failed ? null : state };
        if (failed) {
            try { sessionStorage.removeItem(RETURN_KEY); } catch { /* egal */ }
            const t = errorTabOf(state.error);
            setErrorTab(t);
            if (t) goTo(t);
            setSaved(false);
        } else {
            setDirty({});
            setErrorTab(null);
            setSaved(true);
            // Die Umleitung nach dem Speichern verwirft den Hash → wiederherstellen.
            window.history.replaceState(null, '', `#${tabRef.current}`);
        }
    }, [pending, state]);

    // Pflichtfeld in einem ausgeblendeten Tab: Der Browser könnte es nicht
    // anzeigen → in den Tab wechseln und die Meldung am Feld zeigen.
    const invalidShown = useRef(false);
    const handleInvalid = (e) => {
        if (invalidShown.current) return;
        invalidShown.current = true;
        setTimeout(() => { invalidShown.current = false; }, 300);
        const t = e.target.closest('[data-tab]')?.dataset.tab;
        if (!t) return;
        setErrorTab(t);
        if (t !== tab) {
            e.preventDefault();
            goTo(t);
            requestAnimationFrame(() => e.target.reportValidity?.());
        }
    };
    const messageRef = useRef(null);
    const availabilityRef = useRef(null);
    const expiresRef = useRef(null);
    const [status, setStatus] = useState(v.status || 'offen');
    const [empType, setEmpType] = useState(v.employment_type || '');
    // Standard: Vollzeit-Basis. Bestehende Freigaben mit bereits gepflegtem Gehalt
    // (ohne Bezugsart) behalten exakt ihre bisherige Ausgabe („bei X Std./Woche“).
    const [salaryBasis, setSalaryBasis] = useState(
        v.salary_basis && v.salary_basis !== 'staffel' ? v.salary_basis
            : (share?.id && trimmed(v.salary_amount) && v.salary_basis !== 'staffel' ? 'stunden' : 'vollzeit'));
    // Gestaffelte Angabe: Gehaltswunsch je Wochenstunden nebeneinander. Die
    // einfache Spanne bleibt dabei erhalten (wird nur ausgeblendet).
    const [staffel, setStaffel] = useState(v.salary_basis === 'staffel');
    const [tiers, setTiers] = useState(() => {
        try {
            const list = typeof v.salary_tiers === 'string' ? JSON.parse(v.salary_tiers || '[]') : (v.salary_tiers || []);
            return Array.isArray(list) ? list.map((t) => ({ hours: String(t.hours || ''), amount: String(t.amount || '') })) : [];
        } catch { return []; }
    });
    const setTier = (i, key, value) => setTiers((list) => list.map((t, j) => (j === i ? { ...t, [key]: value } : t)));
    const toggleStaffel = (on) => {
        setStaffel(on);
        if (!on || tiers.length) return;
        // Vorbelegung aus dem Umfang: Teilzeit von/bis, bei „Voll- oder Teilzeit“ + Vollzeit.
        const el = formRef.current?.elements;
        const hours = [Number(el?.hours_from?.value) || 0, Number(el?.hours_to?.value) || 0];
        if (empType === 'vollzeit' || empType === 'beides') hours.push(DEFAULT_FULLTIME_HOURS);
        const uniq = [...new Set(hours.filter((h) => h > 0))].sort((a, b) => a - b);
        setTiers((uniq.length ? uniq : [0]).map((h) => ({ hours: h ? String(h) : '', amount: '' })));
    };

    // Live-Vorschau der Gehaltszeile (so erscheint sie auf der Freigabe-Seite)
    // plus – nur intern – die anteilige Teilzeit-Umrechnung.
    const readSalary = (el) => ({
        salary_amount: el?.salary_amount?.value ?? v.salary_amount, salary_period: el?.salary_period?.value ?? v.salary_period,
        salary_hours: el?.salary_hours?.value ?? v.salary_hours, salary_basis: el?.salary_basis?.value ?? salaryBasis,
        employment_type: el?.employment_type?.value ?? empType,
        hours_from: el?.hours_from?.value ?? v.hours_from, hours_to: el?.hours_to?.value ?? v.hours_to,
    });
    const [salaryData, setSalaryData] = useState(() => readSalary(null));
    const refreshSalary = () => setSalaryData(readSalary(formRef.current?.elements));
    // Vorschau der einfachen Spanne: Bezugsart aus dem State (im Staffel-Modus
    // trägt das DOM-Feld salary_basis den Wert 'staffel').
    const rangeData = { ...salaryData, salary_basis: salaryBasis };

    const fillTemplate = () => {
        const el = formRef.current?.elements;
        if (!el || !messageRef.current) return;
        messageRef.current.value = buildShareText({
            purpose: el.purpose?.value, company: el.company?.value,
            contact: el.contact?.value, contact_gender: el.contact_gender?.value,
            position: el.position?.value, motivation: el.motivation?.value,
            job_ref: el.job_ref?.value,
        });
    };

    // Absenden per onSubmit statt action={formAction}: Bei einer Form-Action setzt
    // React 19 das Formular nach JEDEM Absenden zurück — auch bei einem
    // Validierungsfehler. Selects mit defaultValue sprangen dadurch auf ihren
    // Ausgangswert. So bleibt alles exakt stehen, wie es eingegeben wurde.
    const handleSubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        submitState.current = { before: state };
        setSaved(false);
        try { sessionStorage.setItem(RETURN_KEY, JSON.stringify({ tab, at: Date.now() })); } catch { /* egal */ }
        startTransition(() => formAction(fd));
    };

    // Programmatisch gefüllte Felder (Einlesen, Antwort übernehmen) lösen kein change aus.
    const markDirty = (ids) => { setDirty((d) => ({ ...d, ...Object.fromEntries(ids.map((id) => [id, true])) })); setSaved(false); };

    const handleChange = (e) => {
        refreshSalary();
        if (e.target.closest?.('[data-no-dirty]')) return; // z. B. KI-Einstellungen (eigene Speicherung)
        const t = e.target.closest?.('[data-tab]')?.dataset.tab;
        if (t && !dirty[t]) setDirty((d) => ({ ...d, [t]: true }));
        if (saved) setSaved(false);
    };

    // Status-Helfer: Wiedervorlage aus angekündigter Rückmeldung / Nachfassen ableiten.
    const setFollowup = (iso) => {
        const el = formRef.current?.elements;
        if (el?.followup_at) el.followup_at.value = iso;
    };
    const setFeedbackSpan = (sp) => {
        const el = formRef.current?.elements;
        if (!el) return;
        const date = sp.date();
        el.feedback_expected_at.value = date;
        if (!el.feedback_expected_note.value.trim()) el.feedback_expected_note.value = sp.note;
        setFollowup(addWorkdays(date, 2));
        markDirty(['verlauf']);
    };
    const followedUpToday = () => {
        const el = formRef.current?.elements;
        if (!el) return;
        const today = isoLocal(new Date());
        el.followed_up_at.value = today;
        setFollowup(addDays(today, 7));
        markDirty(['verlauf']);
    };
    // „Keine Rückmeldung“ schließt die Bewerbung: Link sperren, Abschlussdatum setzen
    // (der Server erzwingt beides ebenfalls).
    const changeStatus = (next) => {
        setStatus(next);
        const el = formRef.current?.elements;
        if (next === 'keine_rueckmeldung' && el) {
            if (el.is_active) el.is_active.checked = false;
            if (el.decision_date && !el.decision_date.value) el.decision_date.value = isoLocal(new Date());
            markDirty(['verlauf', 'zugang']);
        }
    };

    const setAvailability = (text) => { if (availabilityRef.current) availabilityRef.current.value = text; };

    const setExpiryDays = () => {
        const el = formRef.current?.elements;
        const days = el?.expires_days?.value;
        if (expiresRef.current && days) expiresRef.current.value = todayPlus(days);
    };

    const panel = (id) => ({ 'data-tab': id, role: 'tabpanel', id: `sf-panel-${id}`, 'aria-labelledby': `sf-tab-${id}`, hidden: tab !== id, className: 'an-sf-panel' });

    return (
        <div className="an-sf">
            <div className="an-sf-bar">
                <div className="an-sf-tabs" role="tablist" aria-label="Bereiche der Freigabe">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab" id={`sf-tab-${t.id}`} aria-controls={`sf-panel-${t.id}`}
                                aria-selected={tab === t.id} className={`an-sf-tab${tab === t.id ? ' is-active' : ''}`} onClick={() => goTo(t.id)}>
                            <t.icon aria-hidden="true" /> {t.label}
                            {errorTab === t.id ? <span className="an-sf-dot an-sf-dot--error" title="Hier fehlt etwas" />
                                : dirty[t.id] ? <span className="an-sf-dot" title="Ungespeicherte Änderungen" /> : null}
                        </button>
                    ))}
                </div>
                <div className="an-sf-actions">
                    {showError ? <span className="an-sf-state an-sf-state--error" role="alert">Nicht gespeichert: {state.error}</span>
                        : anyDirty ? <span className="an-sf-state">Ungespeicherte Änderungen</span>
                            : saved ? <span className="an-sf-state an-sf-state--ok" role="status">Gespeichert ✓</span> : null}
                    {previewPath && (
                        <a className="an-btn-secondary an-btn-small" href={previewPath} target="_blank" rel="noopener noreferrer"
                           title="Freigabe-Seite im neuen Tab öffnen (gespeicherter Stand, zählt nicht als Aufruf)">
                            <FiExternalLink aria-hidden="true" /> Vorschau
                        </a>
                    )}
                    <Link href="/dashboard/freigaben" className="an-btn-secondary an-btn-small an-sf-cancel">Abbrechen</Link>
                    <button type="submit" form="share-form" className="an-btn-primary" disabled={pending}>{pending ? 'Speichern …' : 'Speichern'}</button>
                </div>
            </div>

        <form id="share-form" ref={formRef} onSubmit={handleSubmit} className="an-form an-projectform" onChange={handleChange} onInvalidCapture={handleInvalid}>
            {share?.id && <input type="hidden" name="id" value={share.id} />}
            {showError && <p className="an-form-error" role="alert">Nicht gespeichert: {state.error} Deine Eingaben sind noch da — bitte korrigieren und erneut speichern.</p>}

            {/* ── 1 · Stelle & Firma ─────────────────────────────────── */}
            <div {...panel('stelle')}>
                <ShareFormCard title="Grunddaten" kind="mixed" note="Der Titel ist die Überschrift der Freigabe-Seite; der Anlass steuert nur den Baustein-Text.">
                    <div className="an-field-row">
                        <label className="an-field">
                            <span>Anlass</span>
                            <select name="purpose" defaultValue={v.purpose || 'bewerbung'}>
                                {Object.entries(PURPOSE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </select>
                        </label>
                        <label className="an-field">
                            <span>Titel * <span className="an-muted">(sieht der Empfänger)</span></span>
                            <input name="title" defaultValue={v.title || ''} required placeholder="Bewerbungsunterlagen – Musterfirma GmbH" />
                        </label>
                    </div>
                </ShareFormCard>

                <ShareFormCard title="Firma &amp; Ansprechpartner" kind="mixed"
                               note="Firma, Anrede und Ansprechpartner fließen in die Ansprache des Seitentexts. Adresse, E-Mail und Website bleiben intern (die Website hilft beim Einlesen der Anzeige).">
                    <div className="an-field-row">
                        <label className="an-field"><span>Firmenname</span>
                            <input name="company" defaultValue={v.company || ''} placeholder="Musterfirma GmbH" /></label>
                        <label className="an-field"><span>Anrede <span className="an-muted">(steuert „Sehr geehrte…“)</span></span>
                            <select name="contact_gender" defaultValue={v.contact_gender || ''}>
                                {Object.entries(CONTACT_GENDER_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </select></label>
                    </div>
                    <label className="an-field"><span>Name des Ansprechpartners <span className="an-muted">(Nachname genügt, z. B. Muster)</span></span>
                        <input name="contact" defaultValue={v.contact || ''} placeholder="Muster" /></label>
                    <label className="an-field"><span>Straße &amp; Nr.</span>
                        <input name="street" defaultValue={v.street || ''} placeholder="Musterstraße 1" /></label>
                    <div className="an-field-row">
                        <label className="an-field"><span>PLZ</span>
                            <input name="zip" defaultValue={v.zip || ''} placeholder="12345" /></label>
                        <label className="an-field"><span>Ort</span>
                            <input name="city" defaultValue={v.city || ''} placeholder="Musterstadt" /></label>
                    </div>
                    <div className="an-field-row">
                        <label className="an-field"><span>E-Mail <span className="an-muted">(Absender der Benachrichtigungen)</span></span>
                            <input type="email" name="email" defaultValue={v.email || ''} placeholder="kontakt@musterfirma.de" /></label>
                        <label className="an-field"><span>Web-Adresse</span>
                            <input name="website" defaultValue={v.website || ''} placeholder="musterfirma.de" /></label>
                    </div>
                </ShareFormCard>

                <ShareFormCard title="Stelle" kind="public" note="Die Position erscheint in „Auf einen Blick“, der Fundort im Seitentext.">
                    <div className="an-field-row">
                    <label className="an-field"><span>Stelle / Position</span>
                        <input name="position" defaultValue={v.position || ''} placeholder="Web-Developer (m/w/d)" /></label>
                    <label className="an-field"><span>Fundort der Stelle <span className="an-muted">(bei Stellen-Bewerbung)</span></span>
                        <input name="job_ref" defaultValue={v.job_ref || ''} placeholder="Ihre Anzeige auf LinkedIn vom 20.07." /></label>
                    </div>
                </ShareFormCard>

                <ShareJobText values={v} shareId={share?.id || 0} radarUrl={radarUrl} formRef={formRef} onFilled={markDirty} />
            </div>

            {/* ── 2 · Anschreiben ───────────────────────────────────── */}
            <div {...panel('anschreiben')}>
                <ShareCoverLetter values={v} formRef={formRef} shareUrl={shareUrl} onGoto={goTo} onFilled={markDirty} />
            </div>

            {/* ── 3 · Seiteninhalt (alles, was der Empfänger sieht) ───────── */}
            <div {...panel('seite')}>
                {previewPath && (
                    <p className="an-sf-note an-sf-preview">
                        Alles in diesem Tab erscheint auf der Freigabe-Seite.{' '}
                        <a href={previewPath} target="_blank" rel="noopener noreferrer"><FiExternalLink aria-hidden="true" /> Vorschau öffnen</a>
                        <span className="an-muted"> (zeigt den gespeicherten Stand)</span>
                    </p>
                )}
                <ShareFormCard title="Ansprache" kind="public" note="„Warum ihr“ fließt in den Baustein-Text ein – erst ausfüllen, dann „Text aus Firmendaten erzeugen“.">
                <label className="an-field">
                    <span>„Warum ihr“ – Passung in 1–2 Sätzen <span className="an-muted">(macht das Anschreiben individuell)</span></span>
                    <textarea name="motivation" rows={3} defaultValue={v.motivation || ''}
                              placeholder="Ihr Fokus auf saubere Shopware-Architektur passt genau zu dem, wofür ich brenne …" />
                </label>
                <label className="an-field">
                    <span>Persönlicher Text <span className="an-muted">(Teaser auf der Seite)</span></span>
                    <textarea ref={messageRef} name="message" rows={8} defaultValue={v.message || ''}
                              placeholder="Sehr geehrte Damen und Herren, …" />
                    <button type="button" className="an-btn-secondary an-btn-small" onClick={fillTemplate}>
                        Text aus Firmendaten erzeugen
                    </button>
                </label>
                </ShareFormCard>

                <ShareFormCard title="Auf einen Blick (Keyfacts)" kind="public" note="Scannbare Übersichts-Karte. Das Gehalt erscheint nur mit Haken „auf der Seite anzeigen“.">
                    <div className="an-field-row">
                        <label className="an-field"><span>Arbeitsmodell</span>
                            <select name="work_model" defaultValue={v.work_model || ''}>
                                <option value="">— keine Angabe —</option>
                                {Object.entries(WORK_MODEL_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </select></label>
                        <label className="an-field"><span>Umfang</span>
                            <select name="employment_type" value={empType} onChange={(e) => setEmpType(e.target.value)}>
                                <option value="">— keine Angabe —</option>
                                {Object.entries(EMPLOYMENT_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </select></label>
                    </div>
                    {(empType === 'teilzeit' || empType === 'beides') && (
                        <div className="an-field-row">
                            <label className="an-field"><span>Stunden/Woche von</span>
                                <input type="number" name="hours_from" min="0" max="60" defaultValue={v.hours_from || ''} placeholder="20" /></label>
                            <label className="an-field"><span>Stunden/Woche bis</span>
                                <input type="number" name="hours_to" min="0" max="60" defaultValue={v.hours_to || ''} placeholder="30" /></label>
                        </div>
                    )}

                    <label className="an-field"><span>Verfügbar ab</span>
                        <input name="availability" ref={availabilityRef} defaultValue={v.availability || ''}
                               placeholder="sofort / ab 01.09.2026 / nach Absprache" /></label>
                    <div className="an-inline-days">
                        <button type="button" className="an-btn-secondary an-btn-small" onClick={() => setAvailability('sofort')}>sofort</button>
                        <button type="button" className="an-btn-secondary an-btn-small" onClick={() => setAvailability('zum nächstmöglichen Zeitpunkt')}>nächstmöglich</button>
                        <button type="button" className="an-btn-secondary an-btn-small" onClick={() => setAvailability('nach Absprache')}>nach Absprache</button>
                    </div>

                    <label className="an-check">
                        <input type="checkbox" checked={staffel} onChange={(e) => toggleStaffel(e.target.checked)} />
                        <span>Gestaffelte Angabe <span className="an-muted">— Gehaltswunsch je Wochenstunden nebeneinander (z. B. 24 / 30 / 40 Std.)</span></span>
                    </label>
                    {staffel && <input type="hidden" name="salary_basis" value="staffel" />}
                    <div className="an-field-row">
                        <label className="an-field" style={staffel ? { display: 'none' } : undefined}><span>Gehaltswunsch <span className="an-muted">(Betrag)</span></span>
                            <input name="salary_amount" defaultValue={v.salary_amount || ''} placeholder="55.000–60.000" /></label>
                        <label className="an-field"><span>Zeitraum</span>
                            <select name="salary_period" defaultValue={v.salary_period || ''}>
                                <option value="">— keine Angabe —</option>
                                {Object.entries(SALARY_PERIOD_LABELS).map(([k, label]) => <option key={k} value={k}>{label.replace('/ ', 'pro ')}</option>)}
                            </select></label>
                    </div>
                    {/* Ausgeschaltet nur ausgeblendet → Stufen bleiben beim Speichern erhalten. */}
                    {(staffel || tiers.length > 0) && (
                        <div className="an-salary-tiers" style={staffel ? undefined : { display: 'none' }}>
                            {tiers.map((t, i) => (
                                <div className="an-field-row an-salary-tier" key={i}>
                                    <label className="an-field"><span>Gehalt bezogen auf <span className="an-muted">(Std./Woche)</span></span>
                                        <input type="number" name="salary_tier_hours" min="1" max="60" value={t.hours} placeholder="24"
                                               onChange={(e) => setTier(i, 'hours', e.target.value)} /></label>
                                    <label className="an-field"><span>Gehaltswunsch <span className="an-muted">(Betrag)</span></span>
                                        <input name="salary_tier_amount" value={t.amount} placeholder="45.000"
                                               onChange={(e) => setTier(i, 'amount', e.target.value)} /></label>
                                    <button type="button" className="an-icon-btn an-danger" title="Stufe entfernen" aria-label="Stufe entfernen"
                                            onClick={() => setTiers((list) => list.filter((_, j) => j !== i))}><FiTrash2 /></button>
                                </div>
                            ))}
                            {tiers.length < MAX_SALARY_TIERS && (
                                <button type="button" className="an-btn-secondary an-btn-small" onClick={() => setTiers((list) => [...list, { hours: '', amount: '' }])}>
                                    <FiPlus aria-hidden="true" /> Stufe hinzufügen
                                </button>
                            )}
                        </div>
                    )}
                    <div className="an-field-row" style={staffel ? { display: 'none' } : undefined}>
                        <label className="an-field"><span>Gehaltswunsch gilt für</span>
                            <select name={staffel ? undefined : 'salary_basis'} value={salaryBasis} onChange={(e) => setSalaryBasis(e.target.value)}>
                                {Object.entries(SALARY_BASIS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </select></label>
                        {salaryBasis === 'vollzeit' ? (
                            <label className="an-field"><span>Vollzeit = Std./Woche <span className="an-muted">(leer = {DEFAULT_FULLTIME_HOURS})</span></span>
                                <input type="number" name="salary_hours" min="0" max="60" defaultValue={v.salary_hours || ''} placeholder={String(DEFAULT_FULLTIME_HOURS)} className="an-days-input" /></label>
                        ) : (
                            <label className="an-field"><span>Gehalt bezogen auf <span className="an-muted">(Std./Woche – optional → „… bei 24 Std./Woche“)</span></span>
                                <input type="number" name="salary_hours" min="0" max="60" defaultValue={v.salary_hours || ''} placeholder="24" className="an-days-input" /></label>
                        )}
                    </div>
                    {staffel ? (salaryTierLines({ salary_tiers: tiers, salary_period: salaryData.salary_period }).length > 0 && (
                        <p className="an-card-note" style={{ margin: '0 0 8px' }}>
                            Vorschau (eine Zeile je Stufe, nach Stunden sortiert):
                            {salaryTierLines({ salary_tiers: tiers, salary_period: salaryData.salary_period }).map((line) => <span key={line}><br /><strong>{line}</strong></span>)}
                        </p>
                    )) : salaryText(rangeData) && (
                        <p className="an-card-note" style={{ margin: '0 0 8px' }}>
                            Vorschau: <strong>{salaryText(rangeData)}</strong>
                            {salaryProRataText(rangeData) && <><br /><span className="an-muted">Nur intern – anteilig umgerechnet: {salaryProRataText(rangeData)}</span></>}
                            {salaryBasis === 'stunden' && (empType === 'beides') && <><br /><span className="an-muted">Tipp: Bei „Voll- oder Teilzeit“ ist „Vollzeit-Basis“ oder die gestaffelte Angabe eindeutiger – sonst wirkt die ganze Spanne wie für genau diese Stundenzahl.</span></>}
                        </p>
                    )}
                    <label className="an-check">
                        <input type="checkbox" name="salary_public" defaultChecked={!!v.salary_public} />
                        <span>Gehaltswunsch auf der Seite anzeigen <span className="an-muted">— sonst nur intern sichtbar</span></span>
                    </label>

                    <label className="an-field"><span>Kern-Skills <span className="an-muted">(eine pro Zeile oder komma­getrennt → Chips)</span></span>
                        <textarea name="skills" rows={3} defaultValue={v.skills || ''} placeholder={"Shopware 6\nNext.js / React\nPHP, JavaScript, SQL"} /></label>
                    <label className="an-field"><span>Besonderheiten <span className="an-muted">(eine pro Zeile → Stichpunkte)</span></span>
                        <textarea name="highlights" rows={3} defaultValue={v.highlights || ''} placeholder={"8 Jahre E-Commerce-Erfahrung\nEigene Plugins im Shopware Store"} /></label>
                    <label className="an-field"><span>Standort &amp; Mobilität <span className="an-muted">(optional)</span></span>
                        <input name="mobility" defaultValue={v.mobility || ''} placeholder="Raum Musterstadt · pendel-/umzugsbereit" /></label>
                </ShareFormCard>

                <ShareFormCard kind="public">
                    <ShareDocumentPicker documents={documents} initialIds={v.documentIds || []} />
                </ShareFormCard>

                <ShareFormCard title="Referenzen &amp; Arbeitsproben" kind="public">
                    <ShareTestimonialPicker testimonials={testimonials} initialIds={v.testimonialIds || []} />
                    <SharePrivateRefPicker refs={privateRefs} initialIds={v.privateRefIds || []} />
                    <label className="an-check">
                        <input type="checkbox" name="show_showcase_cta" defaultChecked={!!v.show_showcase_cta} />
                        <span>Button „Meine Referenzprojekte ansehen" (zur Showcase, öffnet neuen Tab)</span>
                    </label>
                </ShareFormCard>

                <ShareFormCard title="Hinter dem Code" kind="public">
                    <SharePersonalInfoPicker infos={personalInfos} initialIds={v.personalInfoIds || []} />
                </ShareFormCard>
            </div>

            {/* ── 4 · Zugang & Standardwerte ─────────────────────────── */}
            <div {...panel('zugang')}>
                <ShareFormCard title="Zugang zum Link" kind="public" note="Wirkt direkt darauf, ob und wie der Empfänger die Seite öffnen kann.">
                <label className="an-check">
                    <input type="checkbox" name="is_active" defaultChecked={share ? !!v.is_active : true} />
                    <span>Aktiv – Link funktioniert (ohne Haken: gesperrt/widerrufen)</span>
                </label>
                <label className="an-field">
                    <span>Zugriffscode (optional) <span className="an-muted">— z. B. die PLZ der Firma</span></span>
                    <input name="access_code" defaultValue={v.access_code || ''} placeholder="12345" />
                    <span className="an-card-note">Ist ein Code gesetzt, muss der Empfänger ihn eingeben, bevor die Dokumente erscheinen.</span>
                </label>
                    <label className="an-field"><span>Ablaufdatum (optional) – danach schließt der Link automatisch</span>
                        <input type="date" name="expires_at" defaultValue={v.expires_at || ''} ref={expiresRef} /></label>
                    <div className="an-inline-days">
                        <input type="number" name="expires_days" min="1" placeholder="Tage" className="an-days-input" />
                        <button type="button" className="an-btn-secondary an-btn-small" onClick={setExpiryDays}>+ Tage ab heute</button>
                    </div>
                </ShareFormCard>

                <ShareFormCard title="Standardwerte für neue Freigaben" kind="intern"
                               note="Merkt Dokumente, Verfügbarkeit, Arbeitsmodell/Umfang, Gehalt, Mobilität, Showcase-Button und Link-Laufzeit („Tage“) dieses Formulars. Neue Freigaben – manuell oder aus dem Radar – starten damit vorausgefüllt.">
                    <ShareDefaultsBox formRef={formRef} defaults={defaults} />
                </ShareFormCard>
            </div>

            {/* ── 5 · Status & Notizen (intern) ──────────────────────── */}
            <div {...panel('verlauf')}>
                <ShareFormCard title="Bewerbungsstatus" kind="intern">
                <label className="an-field"><span>Status im Bewerbungsprozess</span>
                    <select name="status" value={status} onChange={(e) => changeStatus(e.target.value)}>
                        {STATUS_ORDER.map((k) => <option key={k} value={k}>{STATUS_LABELS[k]}</option>)}
                    </select>
                </label>

                {/* Alle Unterfelder bleiben im DOM (nur ausgeblendet): Ein Statuswechsel
                    löscht so keine bereits erfassten Gesprächs- oder Feedback-Daten. */}
                <div hidden={!['gespraech', 'warte_feedback', 'naechste_runde'].includes(status)}>
                    <div className="an-field-row">
                        <label className="an-field"><span>Gesprächstermin (Datum &amp; Uhrzeit)</span>
                            <input type="datetime-local" name="interview_at" defaultValue={v.interview_at || ''} /></label>
                        <label className="an-field"><span>Ansprechpartner im Gespräch</span>
                            <input name="interview_contact" defaultValue={v.interview_contact || ''} placeholder="Herr Schmidt" /></label>
                    </div>
                    <label className="an-field"><span>Weitere beteiligte Personen</span>
                        <input name="interview_people" defaultValue={v.interview_people || ''} placeholder="Teamleitung, HR" /></label>
                </div>

                <div className="an-sf-substatus" hidden={status !== 'warte_feedback'}>
                    <span className="an-sf-sublabel">Rückmeldung angekündigt</span>
                    <div className="an-inline-days">
                        {FEEDBACK_SPANS.map((sp) => (
                            <button key={sp.label} type="button" className="an-btn-secondary an-btn-small" onClick={() => setFeedbackSpan(sp)}>{sp.label}</button>
                        ))}
                    </div>
                    <div className="an-field-row">
                        <label className="an-field"><span>Rückmeldung erwartet bis</span>
                            <input type="date" name="feedback_expected_at" defaultValue={v.feedback_expected_at || ''}
                                   onChange={(e) => e.target.value && setFollowup(addWorkdays(e.target.value, 2))} /></label>
                        <label className="an-field"><span>Was wurde gesagt? <span className="an-muted">(optional)</span></span>
                            <input name="feedback_expected_note" defaultValue={v.feedback_expected_note || ''} placeholder="Melden sich nächste Woche nach Abstimmung im Team" /></label>
                    </div>
                    <p className="an-sf-note" style={{ margin: 0 }}>Die Wiedervorlage (Karte „Termine“) springt auf 2 Werktage danach – ab dann zeigt die Bewerbungsübersicht „Feedback überfällig – nachfassen“.</p>
                </div>

                <div className="an-sf-substatus" hidden={status !== 'nachgefasst'}>
                    <div className="an-field-row">
                        <label className="an-field"><span>Nachgefasst am</span>
                            <span className="an-inline-days">
                                <input type="date" name="followed_up_at" defaultValue={v.followed_up_at || ''} className="an-date-input"
                                       onChange={(e) => e.target.value && setFollowup(addDays(e.target.value, 7))} />
                                <button type="button" className="an-btn-secondary an-btn-small" onClick={followedUpToday}>heute</button>
                            </span></label>
                        <label className="an-field"><span>Wie / Ergebnis <span className="an-muted">(optional)</span></span>
                            <input name="followed_up_note" defaultValue={v.followed_up_note || ''} placeholder="Telefonisch bei Frau Muster – Entscheidung bis Monatsende" /></label>
                    </div>
                    <p className="an-sf-note" style={{ margin: 0 }}>Die Wiedervorlage springt auf eine Woche nach dem Nachfassen.</p>
                </div>

                <div hidden={!DONE_STATUS.includes(status)}>
                    <label className="an-field"><span>{status === 'zusage' ? 'Zusage am' : status === 'absage' ? 'Absage am' : 'Abgeschlossen am'}</span>
                        <input type="date" name="decision_date" defaultValue={v.decision_date || ''} /></label>
                </div>
                <div hidden={status !== 'absage'}>
                    <label className="an-field"><span>Grund der Absage</span>
                        <textarea name="rejection_reason" rows={3} defaultValue={v.rejection_reason || ''} /></label>
                </div>
                {status === 'keine_rueckmeldung' && (
                    <p className="an-card-note" style={{ margin: 0 }}>
                        Schließt die Bewerbung wie eine Absage: Beim Speichern wird der Freigabe-Link gesperrt (Tab „Zugang“)
                        und das Abschlussdatum gesetzt. Der Arbeitgeber erhält keine Nachricht.
                    </p>
                )}
                </ShareFormCard>

                <ShareFormCard title="Termine" kind="intern">
                <div className="an-field-row">
                    <label className="an-field"><span>Zugestellt am</span>
                        <input type="date" name="sent_at" defaultValue={v.sent_at || ''} /></label>
                    <label className="an-field"><span>Wiedervorlage / nachfassen am</span>
                        <input type="date" name="followup_at" defaultValue={v.followup_at || ''} /></label>
                </div>
                </ShareFormCard>

                <ShareFormCard title="Interne Notizen" kind="intern">
                <label className="an-field"><span>Interne Notizen (nur im Admin)</span>
                    <textarea name="notes" rows={3} defaultValue={v.notes || ''} placeholder="z. B. Recruiter angerufen, …" /></label>
                </ShareFormCard>
            </div>
        </form>

        </div>
    );
}
