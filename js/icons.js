// Uniform SVG icon set (24x24 viewBox, 2px stroke) + preserved RailShift brand emblem

export function getRailShiftLogoSvg(prefix = 'logo') {
    return `
<svg viewBox="0 0 512 512" aria-hidden="true">
    <defs>
        <linearGradient id="${prefix}Bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#132247"/>
            <stop offset="100%" stop-color="#060b16"/>
        </linearGradient>
        <linearGradient id="${prefix}Rail" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#00e5ff"/>
            <stop offset="100%" stop-color="#0077ff"/>
        </linearGradient>
        <linearGradient id="${prefix}TieTop" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#3a558a"/>
            <stop offset="100%" stop-color="#2c426f"/>
        </linearGradient>
        <linearGradient id="${prefix}TieFront" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#1e2e4e"/>
            <stop offset="100%" stop-color="#141f36"/>
        </linearGradient>
    </defs>
    <rect width="512" height="512" rx="115" fill="url(#${prefix}Bg)"/>
    <rect x="16" y="16" width="480" height="480" rx="100" fill="none" stroke="rgba(0, 229, 255, 0.18)" stroke-width="4"/>
    <polygon points="186,306 326,306 332,314 180,314" fill="url(#${prefix}TieTop)" stroke="rgba(0,229,255,0.4)" stroke-width="1.5"/>
    <polygon points="180,314 332,314 332,320 180,320" fill="url(#${prefix}TieFront)"/>
    <polygon points="164,338 348,338 356,348 156,348" fill="url(#${prefix}TieTop)" stroke="rgba(0,229,255,0.45)" stroke-width="1.8"/>
    <polygon points="156,348 356,348 356,356 156,356" fill="url(#${prefix}TieFront)"/>
    <polygon points="136,378 376,378 388,392 124,392" fill="url(#${prefix}TieTop)" stroke="rgba(0,229,255,0.55)" stroke-width="2.2"/>
    <polygon points="124,392 388,392 388,402 124,402" fill="url(#${prefix}TieFront)"/>
    <polygon points="98,428 414,428 430,446 82,446" fill="url(#${prefix}TieTop)" stroke="rgba(0,229,255,0.7)" stroke-width="2.6"/>
    <polygon points="82,446 430,446 430,460 82,460" fill="url(#${prefix}TieFront)"/>
    <polygon points="194,290 206,290 120,465 102,465" fill="url(#${prefix}Rail)"/>
    <line x1="194" y1="290" x2="102" y2="465" stroke="#ffffff" stroke-width="2" opacity="0.65"/>
    <polygon points="306,290 318,290 410,465 392,465" fill="url(#${prefix}Rail)"/>
    <line x1="318" y1="290" x2="410" y2="465" stroke="#ffffff" stroke-width="2" opacity="0.65"/>
    <path d="M165 110 C165 65 200 50 256 50 C312 50 347 65 347 110 L360 250 C360 278 335 292 256 292 C177 292 152 278 152 250 Z" fill="#132247" stroke="#00d2ff" stroke-width="12" stroke-linejoin="round"/>
    <path d="M188 115 C188 95 210 82 256 82 C302 82 324 95 324 115 L332 172 L180 172 Z" fill="#080e1d" stroke="#00d2ff" stroke-width="5" stroke-linejoin="round"/>
    <circle cx="202" cy="242" r="14" fill="#00d2ff"/>
    <circle cx="310" cy="242" r="14" fill="#00d2ff"/>
    <rect x="230" y="233" width="52" height="18" rx="6" fill="#10b981"/>
    <circle cx="365" cy="365" r="76" fill="#080e1d" stroke="#00d2ff" stroke-width="9"/>
    <circle cx="365" cy="365" r="66" fill="rgba(0, 210, 255, 0.08)"/>
    <polyline points="365,315 365,365 408,365" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="365" cy="365" r="6.5" fill="#00d2ff"/>
</svg>`;
}

const STROKE_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = {
    home: `<svg ${STROKE_ATTRS}><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5"/></svg>`,
    calendar: `<svg ${STROKE_ATTRS}><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    plus: `<svg ${STROKE_ATTRS} stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    user: `<svg ${STROKE_ATTRS}><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="8" r="4"/></svg>`,
    arrowRight: `<svg ${STROKE_ATTRS}><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`,
    chevronLeft: `<svg ${STROKE_ATTRS}><polyline points="15 18 9 12 15 6"/></svg>`,
    check: `<svg ${STROKE_ATTRS} stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg>`,
    chevronRight: `<svg ${STROKE_ATTRS}><polyline points="9 18 15 12 9 6"/></svg>`,
    chevronDown: `<svg ${STROKE_ATTRS}><polyline points="6 9 12 15 18 9"/></svg>`,
    filter: `<svg ${STROKE_ATTRS}><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
    barChart: `<svg ${STROKE_ATTRS}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    share: `<svg ${STROKE_ATTRS}><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>`,
    edit: `<svg ${STROKE_ATTRS}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
    trash: `<svg ${STROKE_ATTRS}><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
    search: `<svg ${STROKE_ATTRS}><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
    messageSquare: `<svg ${STROKE_ATTRS}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    x: `<svg ${STROKE_ATTRS}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    sun: `<svg ${STROKE_ATTRS}><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg ${STROKE_ATTRS}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
    monitor: `<svg ${STROKE_ATTRS}><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
    shield: `<svg ${STROKE_ATTRS}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    bell: `<svg ${STROKE_ATTRS}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
    mail: `<svg ${STROKE_ATTRS}><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22,6 12,13 2,6"/></svg>`,
    volume: `<svg ${STROKE_ATTRS}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
    camera: `<svg ${STROKE_ATTRS}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    lock: `<svg ${STROKE_ATTRS}><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    eye: `<svg ${STROKE_ATTRS}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    eyeOff: `<svg ${STROKE_ATTRS}><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
    settings: `<svg ${STROKE_ATTRS}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    userCog: `<svg ${STROKE_ATTRS}><circle cx="18" cy="15" r="3"/><circle cx="9" cy="7" r="4"/><path d="M10 15H6a4 4 0 0 0-4 4v2"/><path d="m21.7 16.4-.9-.3"/><path d="m15.2 13.9-.9-.3"/><path d="m16.6 18.7.3-.9"/><path d="m19.1 12.2.3-.9"/><path d="m19.6 18.7-.4-1"/><path d="m16.8 12.3-.4-1"/><path d="m14.3 16.6 1-.4"/><path d="m20.7 13.8 1-.4"/></svg>`,
    archive: `<svg ${STROKE_ATTRS}><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5" rx="1"/><line x1="10" y1="12" x2="14" y2="12"/></svg>`,
    fileText: `<svg ${STROKE_ATTRS}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
    logout: `<svg ${STROKE_ATTRS}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
    login: `<svg ${STROKE_ATTRS}><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>`,
    graduationCap: `<svg ${STROKE_ATTRS}><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
    users: `<svg ${STROKE_ATTRS}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    play: `<svg ${STROKE_ATTRS}><polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/></svg>`,
    stop: `<svg ${STROKE_ATTRS}><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" stroke="none"/></svg>`,
    clock: `<svg ${STROKE_ATTRS}><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
    sunrise: `<svg ${STROKE_ATTRS}><path d="M12 7.5v2.2M17.2 9.1l-1.3 1.8M6.8 9.1l1.3 1.8M20.5 13.4l-2.1.8M3.5 13.4l2.1.8M3 16.5h18M8 16.5a4 4 0 0 1 8 0"/></svg>`,
    star: `<svg ${STROKE_ATTRS}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    car: `<svg ${STROKE_ATTRS}><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M9 17h6"/></svg>`,
    alertTriangle: `<svg ${STROKE_ATTRS}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    google: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.615 24 12.255 24z"/><path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"/><path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.64 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`
};
