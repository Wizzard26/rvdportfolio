'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { FiAlertTriangle, FiCheck, FiClipboard, FiCopy, FiCpu, FiExternalLink } from 'react-icons/fi';
import { buildCoverLetterPromptAction } from '@/lib/content/jobTextActions';
import { REQUIRED_SECTIONS, parseCoverLetterAnswer } from '@/lib/coverLetterParse';
import { buildShareText } from '@/lib/shareTemplate';
import ShareFormCard from '@/components/analytics/ShareFormCard';
import ShareAiSettings from '@/components/analytics/ShareAiSettings';
import { checkCoverLetter } from '@/lib/coverLetterRules';
import { getAiStatusAction, generateCoverLetterAction } from '@/lib/content/aiActions';

// Anschreiben-Assistent ohne KI-API: (1) Prompt aus Stellentext + Eckdaten +
// Profil erzeugen und kopieren, (2) in Claude.ai o. ä. einfügen, (3) die Antwort hier
// einfügen → „Warum ihr“, Betreff, Anschreiben und Analyse landen in den Feldern.
// Gespeichert wird erst mit „Speichern“ der Freigabe.

const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE') : '');

async function copyText(text, fallbackEl) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // Fallback (z. B. ohne Clipboard-Berechtigung): Text markieren und kopieren.
        if (!fallbackEl) return false;
        fallbackEl.focus();
        fallbackEl.select();
        try { return document.execCommand('copy'); } catch { return false; }
    }
}

// Aktueller Formularstand als einfaches Objekt (auch ungespeicherte Eingaben).
function readForm(form) {
    if (!form) return {};
    const fd = new FormData(form);
    const v = {};
    for (const [k, val] of fd.entries()) if (typeof val === 'string' && !(k in v)) v[k] = val;
    v.salary_tiers = JSON.stringify(fd.getAll('salary_tier_hours').map((h, i) => ({
        hours: String(h), amount: String(fd.getAll('salary_tier_amount')[i] || ''),
    })));
    return v;
}

// „Ansprechpartner laut Anzeige: Frau Gabriele Sebastian“ → { gender: 'frau', name: 'Sebastian' }
// (Format der Freigabe: Anrede-Auswahl + Nachname → „Sehr geehrte Frau Sebastian“).
function contactFromAnalysis(analysis) {
    const line = (analysis || '').match(/^[\s*#-]*Ansprechpartner[^:\n]*:[\s*]*(.+)$/im)?.[1]?.trim() || '';
    const clean = line.replace(/[„“"*]/g, '').replace(/\s*\(.*\)\s*$/, '').trim();
    if (!clean || /keine?r?\b|nicht genannt|unbekannt|^[-–—]$/i.test(clean)) return null;
    const m = clean.match(/^(Frau|Herr)\s+(.+)$/i);
    if (m) {
        // Titel bleiben Teil der Anrede („Sehr geehrter Herr Dr. Müller“), Vorname entfällt.
        const titles = (m[2].match(/^((?:(?:Prof|Dr)\.\s*)+)/i)?.[1] || '').replace(/\s+/g, ' ').trim();
        const parts = m[2].slice(titles.length).trim().split(/\s+/);
        return { gender: m[1].toLowerCase(), name: [titles, parts[parts.length - 1]].filter(Boolean).join(' ') };
    }
    if (/^team\b/i.test(clean)) return { gender: 'team', name: '' };
    return { gender: 'divers', name: clean };
}

// Felder, ohne die die KI Wünsche wie Teilzeit/Remote/Eintritt nicht berücksichtigen kann.
function missingFacts(v) {
    const miss = [];
    if (!String(v.availability || '').trim()) miss.push('Verfügbarkeit');
    if (!String(v.work_model || '').trim() && !String(v.employment_type || '').trim()) miss.push('Arbeitsmodell/Umfang');
    if (!String(v.contact || '').trim()) miss.push('Ansprechpartner');
    return miss;
}

export default function ShareCoverLetter({ values = {}, formRef, shareUrl = '', onGoto, onFilled }) {
    const [laenge, setLaenge] = useState('standard');
    const [ton, setTon] = useState('auto');
    const [fokus, setFokus] = useState('');
    const [prompt, setPrompt] = useState('');
    const [promptMsg, setPromptMsg] = useState(null);
    const [answer, setAnswer] = useState('');
    const [answerMsg, setAnswerMsg] = useState(null);

    const [subject, setSubject] = useState(values.cover_subject || '');
    const [letter, setLetter] = useState(values.cover_letter || '');
    const [analysis, setAnalysis] = useState(values.cover_analysis || '');
    const [coverAt, setCoverAt] = useState(values.cover_at || '');
    const [copied, setCopied] = useState('');

    const [pending, startTransition] = useTransition();
    // KI-Direktanbindung (optional): Status laden, erzeugen, Ergebnis-Info.
    const [ai, setAi] = useState(null);
    const [aiPending, startAi] = useTransition();
    const [aiMsg, setAiMsg] = useState(null);
    useEffect(() => { getAiStatusAction().then(setAi).catch(() => setAi(null)); }, []);
    // Sekundenzähler während die KI schreibt (Gratis-Modelle brauchen teils über eine Minute).
    const [aiSeconds, setAiSeconds] = useState(0);
    useEffect(() => {
        if (!aiPending) return undefined;
        setAiSeconds(0);
        const t = setInterval(() => setAiSeconds((s) => s + 1), 1000);
        return () => clearInterval(t);
    }, [aiPending]);
    const promptRef = useRef(null);
    const letterRef = useRef(null);

    const makePrompt = () => {
        setPromptMsg(null);
        startTransition(async () => {
            const formValues = readForm(formRef?.current);
            const res = await buildCoverLetterPromptAction(formValues, { laenge, ton, fokus, shareUrl });
            if (!res.ok) { setPromptMsg({ ok: false, text: res.error }); return; }
            setPrompt(res.prompt);
            // Erst rendern lassen, damit der Fallback das Textfeld markieren kann.
            await new Promise((r) => setTimeout(r, 0));
            const ok = await copyText(res.prompt, promptRef.current);
            const miss = missingFacts(formValues);
            const note = miss.length
                ? ` Hinweis: ${miss.join(', ')} ${miss.length > 1 ? 'sind' : 'ist'} in der Freigabe leer — ${miss.includes('Ansprechpartner') && miss.length === 1 ? 'die KI sucht ihn in der Anzeige.' : 'dann erwähnt das Anschreiben z. B. Teilzeit- oder Remote-Wünsche nicht. Ggf. erst ausfüllen und neu erzeugen.'}`
                : '';
            setPromptMsg(ok
                ? { ok: true, text: `Prompt kopiert (${res.prompt.length.toLocaleString('de-DE')} Zeichen). Jetzt in Claude.ai (oder eine andere KI) einfügen und die Antwort unten zurückkopieren.${note}` }
                : { ok: false, text: 'Kopieren nicht möglich — bitte den Prompt in der Vorschau markieren und von Hand kopieren.' });
        });
    };

    const generate = (which = 'primary') => {
        setAiMsg(null);
        setAnswerMsg(null);
        startAi(async () => {
            const res = await generateCoverLetterAction(readForm(formRef?.current), { laenge, ton, fokus, shareUrl }, which);
            if (!res?.ok) { setAiMsg({ ok: false, text: res?.error || 'KI-Anfrage fehlgeschlagen.' }); return; }
            setAnswer(res.text);
            applyAnswer(res.text);
            setAi((a) => (a ? { ...a, usedToday: (a.usedToday || 0) + 1 } : a));
            setAiMsg({
                ok: true,
                text: `Erzeugt mit ${res.model} in ${Math.round(res.ms / 1000)} s${res.fallbackUsed ? ` (Ersatzmodell – ${res.errors.join(' · ')})` : ''}.`,
            });
        });
    };

    const applyAnswer = (text = answer) => {
        const parts = parseCoverLetterAnswer(text);
        const missing = REQUIRED_SECTIONS.filter((s) => !parts[s]);
        if (missing.length) {
            setAnswerMsg({ ok: false, text: `In der Antwort fehlen Abschnitte: ${missing.join(', ')}. Bitte die komplette Antwort mit den „=== … ===“-Markierungen einfügen.` });
            return;
        }
        const el = formRef?.current?.elements;
        // Seitentext nur neu bauen, wenn er leer ist oder noch dem unveränderten
        // Baustein-Text entspricht — selbst Geschriebenes bleibt unangetastet.
        const templateOf = () => buildShareText({
            purpose: el?.purpose?.value, company: el?.company?.value, contact: el?.contact?.value,
            contact_gender: el?.contact_gender?.value, position: el?.position?.value,
            motivation: el?.motivation?.value, job_ref: el?.job_ref?.value,
        });
        const msgBefore = (el?.message?.value || '').trim();
        const messageIsTemplate = !msgBefore || msgBefore === templateOf().trim();
        const filled = [];
        if (el?.motivation) { el.motivation.value = parts.WARUM_IHR; filled.push('„Warum ihr“'); }
        // Ansprechpartner aus der Anzeige übernehmen — nur, wenn das Feld noch leer ist.
        let contactNote = '';
        const found = contactFromAnalysis(parts.ANALYSE);
        if (found && el?.contact && !el.contact.value.trim() && !el.contact_gender?.value) {
            el.contact.value = found.name;
            if (el.contact_gender) el.contact_gender.value = found.gender;
            contactNote = found.gender === 'team' ? ' Anrede auf „An das Team“ gesetzt (Tab „Stelle & Firma“).'
                : ` Ansprechpartner übernommen (Tab „Stelle & Firma“): ${found.gender === 'frau' ? 'Frau ' : found.gender === 'herr' ? 'Herr ' : ''}${found.name}.`;
        }
        // Keyfacts: nur leere Felder füllen.
        if (parts.SKILLS && el?.skills && !el.skills.value.trim()) {
            el.skills.value = parts.SKILLS.split(/[\n,;]+/).map((s) => s.replace(/^[-•*\s]+/, '').trim()).filter(Boolean).slice(0, 10).join('\n');
            filled.push('Kern-Skills');
        }
        if (parts.HIGHLIGHTS && el?.highlights && !el.highlights.value.trim()) {
            el.highlights.value = parts.HIGHLIGHTS.split('\n').map((s) => s.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean).slice(0, 5).join('\n');
            filled.push('Besonderheiten');
        }
        let messageNote = '';
        if (el?.message) {
            if (messageIsTemplate) { el.message.value = templateOf(); filled.push('Seitentext'); }
            else messageNote = ' Den Seitentext hast du selbst angepasst — er bleibt unverändert („Text aus Firmendaten erzeugen“ baut ihn bei Bedarf neu).';
        }
        setSubject(parts.BETREFF.split('\n')[0].trim());
        setLetter(parts.ANSCHREIBEN);
        setAnalysis([parts.ANALYSE, parts.HINWEISE && `Hinweise:\n${parts.HINWEISE}`].filter(Boolean).join('\n\n'));
        setCoverAt(today());
        setAnswer('');
        onFilled?.(['stelle', 'anschreiben', 'seite']);
        setAnswerMsg({ ok: true, goto: true, warnings: checkCoverLetter(parts), text: `Übernommen: ${filled.join(', ')} (Tab „Seiteninhalt“), Betreff und Anschreiben (unten).${contactNote}${messageNote} Bitte prüfen und die Freigabe speichern.` });
    };

    const copyLetter = async () => {
        const ok = await copyText(letter, letterRef.current);
        setCopied(ok ? 'letter' : '');
        if (ok) setTimeout(() => setCopied(''), 2500);
    };

    return (
        <>
            <input type="hidden" name="cover_at" value={coverAt} />

            <ShareFormCard title="1. Prompt erzeugen" kind="intern"
                           note="Stellentext + Eckdaten dieser Freigabe + dein Profil (Vita, Skills, Showcase, Referenzen) → Prompt. Entweder kopieren und in eine KI deiner Wahl einfügen – oder direkt per KI-Anbindung erzeugen lassen.">

            <div className="an-field-row">
                <label className="an-field"><span>Länge</span>
                    <select value={laenge} onChange={(e) => setLaenge(e.target.value)}>
                        <option value="standard">Standard (250–350 Wörter)</option>
                        <option value="kurz">Kurz (150–220 Wörter)</option>
                    </select></label>
                <label className="an-field"><span>Ansprache</span>
                    <select value={ton} onChange={(e) => setTon(e.target.value)}>
                        <option value="auto">Wie in der Anzeige</option>
                        <option value="sie">Sie</option>
                        <option value="du">Du</option>
                    </select></label>
            </div>
            <label className="an-field"><span>Schwerpunkt <span className="an-muted">(optional, z. B. „Plugin-Entwicklung betonen“, „Calculator Builder als Beispiel“)</span></span>
                <input value={fokus} onChange={(e) => setFokus(e.target.value)} placeholder="Was soll besonders herausgestellt werden?" /></label>

            <div className="an-form-actions" style={{ justifyContent: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="an-btn-primary" onClick={makePrompt} disabled={pending}>
                    <FiClipboard aria-hidden="true" /> {pending ? 'Erzeuge …' : 'Prompt erzeugen & kopieren'}
                </button>
                <a className="an-btn-secondary" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">
                    <FiExternalLink aria-hidden="true" /> Claude.ai öffnen
                </a>
            </div>
            {promptMsg && (
                <p className={promptMsg.ok ? 'an-card-note' : 'an-form-error'} role="status" style={{ margin: '8px 0' }}>{promptMsg.text}</p>
            )}
            {prompt && (
                <details style={{ margin: '0 0 12px' }}>
                    <summary className="an-muted" style={{ cursor: 'pointer' }}>Prompt ansehen</summary>
                    <textarea ref={promptRef} readOnly rows={12} value={prompt} style={{ width: '100%', marginTop: 8, fontFamily: 'ui-monospace, monospace', fontSize: 12 }} />
                </details>
            )}

            <div className="an-cl-ai">
                {ai?.ready ? (
                    <div className="an-form-actions" style={{ justifyContent: 'flex-start', gap: 8, flexWrap: 'wrap', marginTop: 0 }}>
                        <button type="button" className="an-btn-primary" onClick={() => generate('primary')} disabled={aiPending || pending}>
                            <FiCpu aria-hidden="true" /> {aiPending ? 'KI schreibt …' : 'Direkt mit KI erzeugen & übernehmen'}
                        </button>
                        {ai.settings.fallback.model && (
                            <button type="button" className="an-btn-secondary" onClick={() => generate('fallback')} disabled={aiPending || pending}
                                    title="Zum Vergleich mit dem Ersatzmodell schreiben lassen">
                                Mit Ersatzmodell
                            </button>
                        )}
                        <span className="an-muted">{ai.settings.primary.model} · heute {ai.usedToday}/{ai.settings.dailyLimit}</span>
                    </div>
                ) : (
                    <p className="an-muted" style={{ margin: 0 }}>
                        {ai?.providers?.length ? 'KI-Direktanbindung: Modell in den KI-Einstellungen wählen.' : 'KI-Direktanbindung: Schlüssel in der Server-Konfiguration eintragen (z. B. AI_GEMINI_API_KEY), dann hier das Modell wählen.'}
                    </p>
                )}
                {aiPending && <p className="an-card-note" role="status" style={{ margin: '8px 0 0' }}>KI schreibt seit {aiSeconds} s – meist 20–70 s; ist das Hauptmodell überlastet, springt nach spätestens 75 s das Ersatzmodell ein.</p>}
                {aiMsg && <p className={aiMsg.ok ? 'an-card-note' : 'an-form-error'} role="status" style={{ margin: '8px 0 0' }}>{aiMsg.text}</p>}
                {ai && <ShareAiSettings status={ai} onSaved={(settings) => setAi((a) => ({ ...a, settings, ready: !!settings.primary.model }))} />}
            </div>
            </ShareFormCard>

            <ShareFormCard title="2. Antwort übernehmen" kind="intern"
                           note="Komplette Antwort der KI einfügen (bei der Direktanbindung passiert das automatisch). Ersetzt „Warum ihr“, Betreff und Anschreiben; Ansprechpartner, Skills und Besonderheiten nur, wenn leer; den Seitentext nur, wenn er unverändert ist.">
            <label className="an-field"><span>Antwort der KI einfügen</span>
                <textarea rows={answer ? 10 : 3} value={answer} onChange={(e) => setAnswer(e.target.value)}
                          placeholder="Komplette Antwort hier einfügen (mit den Abschnitten === ANALYSE ===, === WARUM_IHR === …)" /></label>
            <div className="an-form-actions" style={{ justifyContent: 'flex-start' }}>
                <button type="button" className="an-btn-secondary" onClick={() => applyAnswer()} disabled={!answer.trim()}>
                    <FiCheck aria-hidden="true" /> Antwort übernehmen
                </button>
            </div>
            {answerMsg && (
                <p className={answerMsg.ok ? 'an-card-note' : 'an-form-error'} role="status" style={{ margin: '8px 0' }}>
                    {answerMsg.text}
                    {answerMsg.goto && onGoto && (
                        <> <button type="button" className="an-linkbtn" onClick={() => onGoto('seite')}>Seiteninhalt ansehen →</button></>
                    )}
                </p>
            )}
            {answerMsg?.warnings?.length > 0 && (
                <div className="an-form-error an-cl-warnings" role="status">
                    <strong><FiAlertTriangle aria-hidden="true" /> Bitte nachbessern:</strong>
                    <ul>{answerMsg.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                </div>
            )}
            </ShareFormCard>

            <ShareFormCard title="3. Anschreiben" kind="pdf" note="Betreff und Text für das PDF in Adobe. Erscheint nicht auf der Freigabe-Seite.">
            {!(letter || subject || analysis) && (
                <p className="an-muted" style={{ margin: 0 }}>Noch kein Anschreiben – erscheint hier nach „Antwort übernehmen“.</p>
            )}
            {(letter || subject || analysis) && (
                <>
                    <label className="an-field"><span>Betreff {coverAt && <span className="an-muted">— Entwurf vom {fmtDate(coverAt)}</span>}</span>
                        <input name="cover_subject" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
                    <label className="an-field"><span>Anschreiben <span className="an-muted">(für das PDF in Adobe · {letter.trim() ? letter.trim().split(/\s+/).length : 0} Wörter)</span></span>
                        <textarea ref={letterRef} name="cover_letter" rows={16} value={letter} onChange={(e) => setLetter(e.target.value)} /></label>
                    <div className="an-form-actions" style={{ justifyContent: 'flex-start' }}>
                        <button type="button" className="an-btn-secondary" onClick={copyLetter} disabled={!letter.trim()}>
                            <FiCopy aria-hidden="true" /> {copied === 'letter' ? 'Kopiert ✓' : 'Anschreiben kopieren'}
                        </button>
                    </div>
                    <details style={{ marginTop: 8 }} open={!letter}>
                        <summary className="an-muted" style={{ cursor: 'pointer' }}>Analyse &amp; Hinweise (Treffer, Lücken, Gesprächsvorbereitung)</summary>
                        <textarea name="cover_analysis" rows={12} value={analysis} onChange={(e) => setAnalysis(e.target.value)} style={{ width: '100%', marginTop: 8 }} />
                    </details>
                </>
            )}
            {!(letter || subject || analysis) && (
                <>
                    <input type="hidden" name="cover_subject" value="" />
                    <input type="hidden" name="cover_letter" value="" />
                    <input type="hidden" name="cover_analysis" value="" />
                </>
            )}
            </ShareFormCard>
        </>
    );
}
