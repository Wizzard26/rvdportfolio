// HTML → lesbarer Klartext (für Stellentexte). Erhält Absätze, Überschriften und
// Aufzählungen als Zeilenumbrüche bzw. „• ", entfernt Skripte/Styles und löst
// Entities auf. Ergebnis ist reiner Text — es wird nie HTML gespeichert.

export function decodeEntities(s) {
    return (s || '')
        .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
        .replace(/&shy;/gi, '').replace(/&ndash;/gi, '–').replace(/&mdash;/gi, '—')
        .replace(/&bdquo;/gi, '„').replace(/&ldquo;/gi, '“').replace(/&rdquo;/gi, '”')
        .replace(/&auml;/g, 'ä').replace(/&ouml;/g, 'ö').replace(/&uuml;/g, 'ü')
        .replace(/&Auml;/g, 'Ä').replace(/&Ouml;/g, 'Ö').replace(/&Uuml;/g, 'Ü').replace(/&szlig;/g, 'ß')
        .replace(/&euro;/gi, '€').replace(/&bull;/gi, '•').replace(/&hellip;/gi, '…')
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => safeCodePoint(Number(d)))
        .replace(/&amp;/gi, '&');
}

function safeCodePoint(n) {
    try { return String.fromCodePoint(n); } catch { return ''; }
}

export function htmlToText(html, { max = 20000 } = {}) {
    let s = String(html || '');
    s = s
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(script|style|noscript|svg|template|iframe|button|select)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '\n• ')
        .replace(/<(h[1-6])\b[^>]*>/gi, '\n\n')
        .replace(/<\/(p|div|section|article|li|ul|ol|h[1-6]|tr|table|header|footer|blockquote|dd|dt)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');
    s = decodeEntities(s)
        .replace(/\u00a0/g, ' ')
        .replace(/\r\n?/g, '\n')
        .split('\n').map((l) => l.replace(/[ \t\f\v]+/g, ' ').trim()).join('\n')
        .replace(/^•\s*\n+(?=\S)/gm, '• ') // „•" allein in einer Zeile mit dem Folgetext verbinden
        .replace(/^•\s*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/\n{2,}(?=• )/g, '\n') // Aufzählungspunkte ohne Leerzeile dazwischen
        .trim();
    return s.slice(0, max);
}

// Leichtes Markdown (so liefert es z. B. die Bundesagentur) in Klartext: Listen-
// zeichen → „• ", Fett-Sterne und Überschriften-Rauten weg. Gender-Sterne mitten
// im Wort („Entwickler*in") bleiben unangetastet.
export function tidyMarkdown(text) {
    return (text || '')
        .replace(/^[ \t]*[*\-+][ \t]+/gm, '• ')
        .replace(/\*\*([^*\n]+?)\s*\*\*/g, '$1')
        .replace(/^#{1,6}[ \t]+/gm, '')
        .replace(/^[ \t]*\*\*[ \t]*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
