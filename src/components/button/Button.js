'use client';
import Link from "next/link";
import {roboto_condensed} from "@/app/fonts";
import { track } from "@/lib/analytics/track";

// 'use client' nur wegen des CTA-Trackings beim Klick — Darstellung und Props
// bleiben unverändert. Das Label für die Auswertung kommt aus `text`/`title`.
export default function Button({href = '/', title = '', classname = '', style = '', text = '', isDownload = false} ) {
    const btnStyle = `btn--${style}`;
    const label = text || title || href;
    // title nur, wenn er mehr sagt als der sichtbare Text (sonst doppelt vorgelesen).
    const extraTitle = title && title.trim().toLowerCase() !== String(text).trim().toLowerCase() ? title : undefined;

    const handleClick = () => {
        track('cta', { name: label, meta: { href, download: isDownload } });
    };

    return (
        <>
            {isDownload
                ? <a
                    href={href}
                    className={`${roboto_condensed.className} btn ${btnStyle ? btnStyle : ''} ${classname}`}
                    title={extraTitle}
                    download={title}
                    onClick={handleClick}
                >
                    {text}
                </a>
                : <Link
                    href={href}
                    className={`${roboto_condensed.className} btn ${btnStyle ? btnStyle : ''} ${classname}`}
                    title={extraTitle}
                    onClick={handleClick}>
                    {text}
                </Link>
            }
        </>
    )
}
