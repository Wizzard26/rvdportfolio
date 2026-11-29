'use server';

import { requireAdmin } from '@/lib/adminAuth';
import { getSetting, setSetting } from '@/lib/content/settingsStore';
import { buildCoverLetterPrompt } from '@/lib/coverLetterPrompt';
import { configuredProviders, listModels, chatComplete, AiError } from '@/lib/ai/llm';

// KI-Anschluss des Anschreiben-Assistenten. Welche Modelle genutzt werden, steht
// in settings (ai_settings); die Schlüssel nur in der Umgebung (AI_*_API_KEY).

const SETTINGS_KEY = 'ai_settings';
const USAGE_KEY = 'ai_usage';
const DEFAULT_DAILY_LIMIT = 30;
// Der geheime Freigabe-Link geht nie an den KI-Anbieter: Im Prompt steht ein
// Platzhalter, der in der Antwort wieder durch den echten Link ersetzt wird.
const LINK_PLACEHOLDER = 'https://rene-van-dinter.de/freigabe/LINK';

function readJson(key) {
    try { return JSON.parse(getSetting(key) || 'null') || null; } catch { return null; }
}

function getAiSettings() {
    const s = readJson(SETTINGS_KEY) || {};
    return {
        primary: { provider: s.primary?.provider || '', model: s.primary?.model || '' },
        fallback: { provider: s.fallback?.provider || '', model: s.fallback?.model || '' },
        dailyLimit: Math.max(1, parseInt(s.dailyLimit, 10) || DEFAULT_DAILY_LIMIT),
    };
}

const today = () => new Date().toISOString().slice(0, 10);

function usageToday() {
    const u = readJson(USAGE_KEY);
    return u?.date === today() ? Number(u.count) || 0 : 0;
}

function countUsage() {
    setSetting(USAGE_KEY, JSON.stringify({ date: today(), count: usageToday() + 1 }));
}

// Status für das Formular: konfigurierte Anbieter, gewählte Modelle, Verbrauch heute.
export async function getAiStatusAction() {
    await requireAdmin();
    const providers = configuredProviders();
    const settings = getAiSettings();
    const known = new Set(providers.map((p) => p.id));
    return {
        providers,
        settings,
        usedToday: usageToday(),
        ready: known.has(settings.primary.provider) && !!settings.primary.model,
    };
}

export async function listAiModelsAction(provider) {
    await requireAdmin();
    try {
        return { ok: true, models: await listModels(String(provider || '')) };
    } catch (e) {
        return { ok: false, error: e instanceof AiError ? e.message : 'Modelle konnten nicht geladen werden.' };
    }
}

export async function saveAiSettingsAction(input = {}) {
    await requireAdmin();
    const known = new Set(configuredProviders().map((p) => p.id));
    const pick = (x) => ({
        provider: known.has(x?.provider) ? x.provider : '',
        model: known.has(x?.provider) ? String(x?.model || '').trim().slice(0, 200) : '',
    });
    const s = {
        primary: pick(input.primary),
        fallback: pick(input.fallback),
        dailyLimit: Math.min(500, Math.max(1, parseInt(input.dailyLimit, 10) || DEFAULT_DAILY_LIMIT)),
    };
    setSetting(SETTINGS_KEY, JSON.stringify(s));
    return { ok: true, settings: s };
}

// Anschreiben direkt per KI erzeugen: gleicher Prompt wie beim Kopieren, Antwort
// im selben Format (=== ANALYSE === …). which: 'primary' | 'fallback'.
export async function generateCoverLetterAction(values = {}, options = {}, which = 'primary') {
    await requireAdmin();
    const v = values && typeof values === 'object' ? values : {};
    if (!String(v.job_text || '').trim() && v.purpose !== 'initiativ') {
        return { ok: false, error: 'Bitte zuerst den Stellentext einlesen oder einfügen (oder Anlass „Initiativbewerbung“ wählen).' };
    }
    const settings = getAiSettings();
    const used = usageToday();
    if (used >= settings.dailyLimit) {
        return { ok: false, error: `Tageslimit von ${settings.dailyLimit} KI-Erzeugungen erreicht (einstellbar unter „KI-Einstellungen“).` };
    }
    const known = new Set(configuredProviders().map((p) => p.id));
    const order = (which === 'fallback' ? [settings.fallback] : [settings.primary, settings.fallback])
        .filter((t) => known.has(t.provider) && t.model);
    if (!order.length) return { ok: false, error: 'Noch kein KI-Modell eingestellt – siehe „KI-Einstellungen“.' };

    const shareUrl = String(options.shareUrl || '');
    const prompt = buildCoverLetterPrompt(v, { ...options, shareUrl: shareUrl ? LINK_PLACEHOLDER : '' });
    const errors = [];
    // Zeitbudget insgesamt ~2,5 Min.: Das Hauptmodell bekommt höchstens 75 s, damit
    // für das Ersatzmodell genug Zeit bleibt.
    const deadline = Date.now() + 150000;
    for (const [i, target] of order.entries()) {
        const left = deadline - Date.now();
        if (left < 20000) { errors.push(`${target.model}: kein Zeitbudget mehr übrig.`); break; }
        const timeoutMs = i === 0 && order.length > 1 ? Math.min(75000, left) : left;
        try {
            countUsage();
            const res = await chatComplete({ provider: target.provider, model: target.model, prompt, timeoutMs });
            const text = shareUrl ? res.text.split(LINK_PLACEHOLDER).join(shareUrl) : res.text;
            return { ok: true, text, provider: res.provider, model: res.model, ms: res.ms, fallbackUsed: target !== order[0], errors };
        } catch (e) {
            const msg = e instanceof AiError ? e.message : 'Unbekannter Fehler.';
            errors.push(`${target.model}: ${msg}`); // nächster Versuch mit dem Ersatzmodell
        }
    }
    return { ok: false, error: errors.join(' · ') };
}
