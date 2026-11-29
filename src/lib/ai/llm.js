// Anbieterneutraler KI-Zugang über die OpenAI-kompatible Schnittstelle
// (Gemini, Groq, OpenRouter, lokal Ollama/LM Studio). Nur serverseitig nutzen:
// Die Schlüssel stehen ausschließlich in der Umgebung, nie im Browser.
//
// Kostenbremse: Schlüssel OHNE hinterlegtes Zahlungsmittel verwenden — dann
// endet ein erschöpftes Gratis-Kontingent mit HTTP 429 statt mit einer Rechnung.

export const PROVIDERS = {
    gemini: {
        label: 'Google Gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        keyEnv: 'AI_GEMINI_API_KEY',
        // Nur Text-Modelle anbieten (keine Embeddings, Bild-, Audio- oder Live-Varianten).
        modelFilter: (id) => /gemini|gemma/i.test(id) && !/embed|tts|image|aqa|audio|live|veo|imagen|robotics|computer-use|banana|omni|transcribe|decision|customtools/i.test(id),
    },
    groq: {
        label: 'Groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        keyEnv: 'AI_GROQ_API_KEY',
        modelFilter: (id) => !/whisper|tts|guard|playai|orpheus|prompt-guard/i.test(id),
    },
    openrouter: {
        label: 'OpenRouter (nur Gratis-Modelle)',
        baseUrl: 'https://openrouter.ai/api/v1',
        keyEnv: 'AI_OPENROUTER_API_KEY',
        // Nur „:free“-Modelle — bezahlte Modelle gar nicht erst anbieten.
        modelFilter: (id) => id.endsWith(':free'),
    },
    custom: {
        label: 'Eigener Server (z. B. Ollama)',
        baseUrlEnv: 'AI_CUSTOM_BASE_URL',
        keyEnv: 'AI_CUSTOM_API_KEY',
        keyOptional: true,
        modelFilter: () => true,
    },
};

const TIMEOUT_MS = 90000;

function providerConfig(id) {
    const p = PROVIDERS[id];
    if (!p) return null;
    const baseUrl = (p.baseUrl || process.env[p.baseUrlEnv] || '').replace(/\/+$/, '');
    const key = (process.env[p.keyEnv] || '').trim();
    if (!baseUrl || (!key && !p.keyOptional)) return null;
    return { ...p, id, baseUrl, key };
}

// Welche Anbieter sind konfiguriert (Schlüssel bzw. Adresse vorhanden)?
export function configuredProviders() {
    return Object.keys(PROVIDERS).filter((id) => providerConfig(id))
        .map((id) => ({ id, label: PROVIDERS[id].label }));
}

export class AiError extends Error {
    constructor(message, { status = 0, retryable = false } = {}) {
        super(message);
        this.status = status;
        this.retryable = retryable;
    }
}

// Fehlermeldung des Anbieters kurz und ohne Schlüssel/Internes wiedergeben.
function describe(status, body) {
    const raw = (body?.error?.message || body?.message || '').toString().replace(/key=[^&\s]+/gi, 'key=…').slice(0, 200);
    if (status === 401 || status === 403) return { msg: 'Schlüssel ungültig oder ohne Zugriff auf dieses Modell.', retryable: false };
    if (status === 404) return { msg: 'Modell nicht (mehr) verfügbar – bitte in den KI-Einstellungen ein anderes wählen.', retryable: true };
    if (status === 429) return { msg: 'Kontingent oder Ratenlimit erreicht – im Gratis-Tarif ist dieses Modell evtl. gar nicht freigeschaltet, sonst später erneut versuchen.', retryable: true };
    if (status === 402) return { msg: 'Der Anbieter verlangt Guthaben – bitte ein Gratis-Modell wählen.', retryable: true };
    if (status >= 500) return { msg: `Modell gerade überlastet oder gestört (HTTP ${status}) – kurz warten oder Ersatzmodell nutzen.`, retryable: true };
    return { msg: `Anfrage abgelehnt (HTTP ${status})${raw ? `: ${raw}` : ''}`, retryable: false };
}

async function request(cfg, path, init = {}, timeoutMs = TIMEOUT_MS) {
    let res;
    try {
        res = await fetch(`${cfg.baseUrl}${path}`, {
            ...init,
            headers: {
                'Content-Type': 'application/json',
                ...(cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {}),
                ...(cfg.id === 'openrouter' ? { 'X-Title': 'rvd Portfolio Admin' } : {}),
            },
            signal: AbortSignal.timeout(timeoutMs),
            cache: 'no-store',
        });
    } catch (e) {
        const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
        throw new AiError(timeout ? 'Zeitüberschreitung – der Anbieter hat nicht rechtzeitig geantwortet.' : 'Anbieter nicht erreichbar.', { retryable: true });
    }
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    if (Array.isArray(body)) body = body[0] || null; // Gemini liefert Fehler teils als Liste
    if (!res.ok) {
        const d = describe(res.status, body);
        throw new AiError(d.msg, { status: res.status, retryable: d.retryable });
    }
    return body;
}

// Verfügbare Modelle des Anbieters (gefiltert auf sinnvolle Text-Modelle).
export async function listModels(providerId) {
    const cfg = providerConfig(providerId);
    if (!cfg) throw new AiError('Anbieter nicht konfiguriert.');
    const body = await request(cfg, '/models');
    const ids = (body?.data || body?.models || [])
        .map((m) => (m.id || m.name || '').toString().replace(/^models\//, ''))
        .filter(Boolean)
        .filter(cfg.modelFilter);
    return [...new Set(ids)].sort();
}

// Einen Prompt senden, Antworttext zurückgeben.
export async function chatComplete({ provider, model, prompt, temperature = 0.7, timeoutMs = TIMEOUT_MS }) {
    const cfg = providerConfig(provider);
    if (!cfg) throw new AiError('Anbieter nicht konfiguriert.');
    if (!model) throw new AiError('Kein Modell gewählt.');
    const started = Date.now();
    const send = (ms) => request(cfg, '/chat/completions', {
        method: 'POST',
        body: JSON.stringify({ model, temperature, messages: [{ role: 'user', content: prompt }] }),
    }, ms);
    let body;
    try {
        body = await send(timeoutMs);
    } catch (e) {
        // Gratis-Modelle sind oft kurz überlastet (503) → einmal nach kurzer Pause neu
        // versuchen, sofern vom Zeitbudget noch genug übrig ist.
        const left = timeoutMs - (Date.now() - started) - 4000;
        if (!(e instanceof AiError) || e.status !== 503 || left < 30000) throw e;
        await new Promise((r) => setTimeout(r, 4000));
        body = await send(left);
    }
    const msg = body?.choices?.[0]?.message;
    const raw = Array.isArray(msg?.content) ? msg.content.map((c) => c?.text || '').join('') : (msg?.content || '');
    // „Denk-Blöcke“ mancher Modelle (Gemma, Qwen, DeepSeek) gehören nicht zur Antwort.
    const text = raw.replace(/<(think|thought|thinking)>[\s\S]*?<\/\1>/gi, '').trim();
    if (!text) throw new AiError('Leere Antwort vom Modell.', { retryable: true });
    return { text, ms: Date.now() - started, provider, model };
}
