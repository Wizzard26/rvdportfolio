// Baut aus den Retrieval-Treffern eine grounded Antwort: mehrere KURZE
// Ausschnitte aus VERSCHIEDENEN Chunks (max. 2 je Art → Vielfalt), jeweils mit
// Quelle/Link. Erfindet nichts; bei zu schwachem Treffer ehrlicher Fallback.

// Untergrenze: `retrieve` gated bereits auf echte Themen-Treffer (Gate +
// Themen-Filter). Hier nur noch Null-/Rausch-Treffer aussortieren; ein einzelner
// Fließtext-Treffer (Gewicht 1 → Score ~1.35) soll durchkommen.
import { detectConcepts } from './concepts';

const MIN_SCORE = 1.0;
const MAX_ITEMS = 4; // so viele Ausschnitte maximal zeigen
const MAX_PER_KIND = 2; // je Art (vita/projekt/blog/profil) höchstens so viele

const KIND_LABEL = {
    profil: 'Profil',
    vita: 'Vita',
    projekt: 'Showcase',
    blog: 'Blog',
    branche: 'Branchenwissen',
    persoenlich: 'Persönlich',
};

// Kürzt auf ~n Zeichen an einer Satz-/Wortgrenze.
function snippet(text, n = 170) {
    const t = String(text || '').trim();
    if (t.length <= n) return t;
    const cut = t.slice(0, n);
    const punct = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (punct > n * 0.5) return cut.slice(0, punct + 1).trim();
    const space = cut.lastIndexOf(' ');
    return `${(space > n * 0.5 ? cut.slice(0, space) : cut).trim()} …`;
}

export function buildAnswer(results, { soft = false, question = '' } = {}) {
    const good = results.filter((r) => r.score >= MIN_SCORE);

    if (!good.length) {
        return {
            grounded: false,
            lead: 'Dazu finde ich in Renés Unterlagen nichts – das gehört (noch) nicht zu seinem Profil. Sein Schwerpunkt liegt auf Shopware 6, JavaScript/React/Next.js und PHP/Symfony. Frag gern danach – oder nimm direkt Kontakt auf.',
            items: [{ text: '', label: 'Zum Kontakt', url: '/contact' }],
        };
    }

    // Soft-Topic: kuratierter Überblick (nicht direkt aus den Unterlagen). Der
    // Text steht als Lead, dazu ein deutlicher Kontakt-Hinweis für die Details.
    if (soft) {
        return {
            grounded: true,
            lead: good[0].chunk.detail || good[0].chunk.text,
            items: [{ text: '', label: 'Für Details: Kontakt aufnehmen', url: '/contact' }],
        };
    }

    // Eigenschafts-Fragen („Verantwortung?“, „teamfähig?“): berufliche Belege etwas
    // höher gewichten, reine Profil-Hinweise (Kontakt o. ä.) weglassen.
    const concept = detectConcepts(questionTokens(question)).length > 0;
    const ranked = concept
        ? good.filter((r) => r.chunk.kind !== 'profil' || r.chunk.facts?.entries)
            .map((r) => ({ ...r, score: r.score * (KIND_WEIGHT[r.chunk.kind] ?? 1) }))
            .sort((a, b) => b.score - a.score)
        : good;

    const perKind = {};
    const picked = [];
    for (const r of ranked) {
        const kind = r.chunk.kind;
        if ((perKind[kind] || 0) >= MAX_PER_KIND) continue;
        perKind[kind] = (perKind[kind] || 0) + 1;
        picked.push(r.chunk);
        if (picked.length >= MAX_ITEMS) break;
    }
    if (!picked.length) return buildAnswer([], { question });

    // Quellen bleiben als Links unter der Antwort; der Inhalt steht im Satz.
    const items = picked.map((c) => ({
        text: '',
        label: `${KIND_LABEL[c.kind] || ''}: ${c.title}`.replace(/^: /, ''),
        url: c.url,
    }));

    // Eindeutige Profil-Antwort (Verfügbarkeit, Kontakt …): Text steht schon als Satz.
    if (picked.length === 1 && picked[0].kind === 'profil' && !picked[0].facts?.entries) {
        return { grounded: true, lead: picked[0].detail || picked[0].text, items };
    }

    return { grounded: true, lead: composeLead(picked, question), items };
}

// ─── Antwort als Text ────────────────────────────────────────────────────────
// Kein Modell: Sätze aus Bausteinen je Treffer-Art, Einstieg je Frage bzw.
// erkanntem Konzept. Varianten wählt ein Hash der Frage — dieselbe Frage bekommt
// dieselbe Antwort, verschiedene Fragen klingen nicht alle gleich.

const MAX_SENTENCES = 3;
const KIND_WEIGHT = { vita: 1.2, projekt: 1.05, branche: 1, blog: 0.9, persoenlich: 0.9 };
const questionTokens = (q) => norm(q).replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean);

function hash(str) {
    let h = 0;
    for (const ch of String(str || '')) h = (h * 31 + ch.charCodeAt(0)) | 0;
    return Math.abs(h);
}
const pick = (list, seed, offset = 0) => list[(seed + offset) % list.length];

const YES_NO = /^(kann|kannst|koennte|hat|hast|hatte|ist|bist|war|kennt|kennst|weiss|weisst|beherrscht|beherrschst|arbeitet|arbeitest|macht|machst|spricht|gibt|bringt|bringst|nutzt|nutzt|hast|darf|wuerde)\b/;

const OPENERS_YES = ['Ja, dazu gibt es einiges.', 'Ja – und zwar ganz konkret.', 'Kurz gesagt: ja.'];
const OPENERS = ['Gern, hier ist, was ich dazu weiß.', 'Dazu kann ich dir etwas erzählen.', 'Da habe ich etwas für dich.'];
const CLOSERS = [
    'Wenn du mehr wissen willst, frag gern nach – oder schreib René direkt.',
    'Die Details findest du über die Links unten.',
    'Unter „Mehr dazu“ findest du die Quellen, falls du tiefer einsteigen willst.',
];

const norm = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const quote = (s) => `„${String(s).trim().replace(/[.!]+$/, '')}“`;
const sentence = (s) => { const t = String(s || '').trim(); return t && !/[.!?…“]$/.test(t) ? `${t}.` : t; };

function period(f) {
    if (f.current && f.start) return `seit ${f.start}`;
    if (f.start && f.end) return `von ${f.start} bis ${f.end}`;
    return f.start ? `ab ${f.start}` : '';
}

// Erster Satz bzw. ersten ~n Zeichen eines Beschreibungstexts.
function gist(text, n = 150) {
    const t = String(text || '').trim();
    if (!t) return '';
    const first = t.split(/(?<=[.!?])\s/)[0];
    return snippet(first.length <= n ? first : t, n).replace(/[.\s]+$/, '').replace(/ …$/, ' …');
}

const EDU_ARTICLE = { praktikum: 'das' };

// ctx: { first, concept, taskDone, quoteDone, vita, project } — damit Details/Zitate nur einmal
// kommen und Überleitungen („auch“, „dazu kommt“) nicht im ersten Satz stehen.
function vitaSentence(f, seed, ctx) {
    const when = period(f);
    const When = when ? `${when[0].toUpperCase()}${when.slice(1)}` : '';
    const edu = f.title.match(/^(Weiterbildung|Ausbildung|Umschulung|Praktikum)\s*[-–:]?\s*(.*)$/i);
    let s;
    if (edu) {
        const art = EDU_ARTICLE[edu[1].toLowerCase()] || 'die';
        const what = edu[2] ? `${edu[1]} ${quote(edu[2])}` : edu[1];
        s = `${When ? `${When} hat` : 'Außerdem hat'} er bei ${f.company} ${art} ${what} gemacht.`;
    } else if (f.current) {
        s = `Aktuell ist er bei ${f.company} als ${quote(f.title)} tätig${when ? ` (${when})` : ''}.`;
    } else {
        s = pick([
            `Bei ${f.company} war er ${when ? `${when} ` : ''}als ${quote(f.title)} tätig.`,
            `${When ? `${When} war` : 'Außerdem war'} er bei ${f.company} als ${quote(f.title)} unterwegs.`,
        ], seed, ctx.vita++);
    }
    if (ctx.taskDone) return s;
    const task = gist(f.description, 130);
    if (!task) return s;
    ctx.taskDone = true;
    const lead = edu ? 'Inhalte' : (f.current ? 'Zu seinen Aufgaben gehören' : 'Zu seinen Aufgaben gehörten');
    return `${s} ${lead}: ${sentence(task)}`;
}

function personalSentence(c, seed, ctx) {
    const f = c.facts;
    const meta = [f.role, f.period].filter(Boolean).join(', ');
    let own = '';
    if (!ctx.quoteDone && f.takeaway) { own = ` Er sagt selbst: ${quote(f.takeaway)}.`; ctx.quoteDone = true; }
    const what = `${f.title}${meta ? ` (${meta})` : ''}.${own}`;
    if (c.kind === 'branche') {
        return `${ctx.first ? 'Branchenwissen bringt er mit' : 'Dazu kommt Branchenwissen'}: ${what}`;
    }
    if (ctx.first) return `${pick(['Abseits der Arbeit', 'In seiner Freizeit'], seed)}: ${what}`;
    return `${ctx.concept ? pick(['Auch privat passt das', 'Privat zeigt sich das ebenfalls'], seed) : 'Außerdem'}: ${what}`;
}

// „Auf einen Blick“-Bereiche (Zertifikate, Sprachen …): Liste als Satz.
function areaSentence(c) {
    const list = (c.facts.entries || []).slice(0, 5);
    if (!list.length) return sentence(snippet(c.detail, 200));
    const joined = list.length > 1 ? `${list.slice(0, -1).join(', ')} und ${list[list.length - 1]}` : list[0];
    return `Unter ${quote(c.facts.title)} stehen bei ihm: ${joined}.`;
}

function chunkSentence(c, seed, ctx) {
    const f = c.facts;
    if (c.kind === 'vita' && f) return vitaSentence(f, seed, ctx);
    if ((c.kind === 'branche' || c.kind === 'persoenlich') && f) return personalSentence(c, seed, ctx);
    if (c.kind === 'profil' && f?.entries) return areaSentence(c);
    if (c.kind === 'projekt' && f) {
        return `${pick(['Ein passendes Beispiel aus seinem Showcase ist', 'Zeigen lässt sich das auch am Projekt'], seed, ctx.project++)} ${quote(f.name)}${f.headline ? ` – ${f.headline.replace(/[.\s]+$/, '')}` : ''}.`;
    }
    if (c.kind === 'blog' && f) return `Darüber hat er auch geschrieben: ${quote(f.title)}.`;
    return sentence(snippet(c.detail || c.text, 200));
}

function composeLead(chunks, question) {
    const seed = hash(question);
    const q = norm(question).trim();
    const concepts = detectConcepts(questionTokens(question));
    const intro = concepts.length
        ? pick(concepts[0].concept.intro, seed)
        : pick(YES_NO.test(q) ? OPENERS_YES : OPENERS, seed);
    const ctx = { first: true, concept: concepts.length > 0, taskDone: false, quoteDone: false, vita: 0, project: 0 };
    const body = chunks.slice(0, MAX_SENTENCES).map((c, i) => {
        const out = chunkSentence(c, seed + i, ctx);
        ctx.first = false;
        return out;
    }).join('\n\n'); // je Beleg ein Absatz — im schmalen Chatfenster gut lesbar
    const closer = pick(CLOSERS, seed, 1);
    return `${intro} ${body}\n\n${closer}`;
}
