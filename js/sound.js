// RailShift v2 — Minimal, Subtle UI Sound Effects (HTML5 <audio> PCM WAV + iOS ambient AudioSession)
// Avoids iOS Standalone PWA Web Audio API background-suspend bug; zero global touch listeners.
const SOUND_PREF_KEY = 'railshift_ui_sounds';

const SAMPLE_RATE = 22050;
const wavUriCache = {};
const audioPool = {};

export function isSoundEnabled() {
    try {
        const raw = localStorage.getItem(SOUND_PREF_KEY);
        return raw === null ? true : raw === 'true';
    } catch (_) {
        return true;
    }
}

export function setSoundEnabled(enabled) {
    try {
        localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
    } catch (_) {}
}

function configureAmbientAudioSession() {
    try {
        if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'ambient') {
            navigator.audioSession.type = 'ambient';
        }
    } catch (_) {}
}

/**
 * Synthesize a tiny 16-bit mono PCM WAV Data URI from an array of soft sine notes.
 */
function buildWavDataUri(notes, totalDurationSec) {
    const numSamples = Math.ceil(SAMPLE_RATE * totalDurationSec);
    const dataByteLength = numSamples * 2;
    const buffer = new ArrayBuffer(44 + dataByteLength);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    // Standard RIFF/WAVE header (PCM, 1 channel, 16-bit)
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataByteLength, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataByteLength, true);

    for (let i = 0; i < numSamples; i++) {
        const t = i / SAMPLE_RATE;
        let sample = 0;
        for (let n = 0; n < notes.length; n++) {
            const { freq, endFreq, start, duration, volume } = notes[n];
            const localT = t - start;
            if (localT >= 0 && localT <= duration) {
                const attack = Math.min(1, localT / 0.010);
                const decay = Math.pow(1 - localT / duration, 2.0);
                const phase = (endFreq && endFreq !== freq)
                    ? 2 * Math.PI * (freq * localT + ((endFreq - freq) / (2 * duration)) * localT * localT)
                    : 2 * Math.PI * freq * localT;
                sample += Math.sin(phase) * volume * attack * decay;
            }
        }
        const clamped = Math.max(-1, Math.min(1, sample));
        view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }

    const bytes = new Uint8Array(buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return 'data:audio/wav;base64,' + btoa(bin);
}

function getWavUri(kind) {
    if (wavUriCache[kind]) return wavUriCache[kind];
    if (kind === 'checkIn') {
        // Soft ascending C5 -> E5 chime
        wavUriCache[kind] = buildWavDataUri([
            { freq: 523.25, start: 0, duration: 0.11, volume: 0.16 },
            { freq: 659.25, start: 0.075, duration: 0.15, volume: 0.19 }
        ], 0.24);
    } else if (kind === 'checkOut') {
        // Gentle warm D5 -> G5 shift checkout confirmation
        wavUriCache[kind] = buildWavDataUri([
            { freq: 587.33, start: 0, duration: 0.10, volume: 0.15 },
            { freq: 783.99, start: 0.065, duration: 0.145, volume: 0.18 }
        ], 0.23);
    } else if (kind === 'success') {
        // Soft organic ascending Bubble Pop (~68ms) for save / edit / confirmation
        wavUriCache[kind] = buildWavDataUri([
            { freq: 320, endFreq: 680, start: 0, duration: 0.068, volume: 0.15 }
        ], 0.085);
    }
    return wavUriCache[kind] || '';
}

function getAudioElement(kind) {
    const uri = getWavUri(kind);
    if (!uri) return null;
    if (!audioPool[kind]) {
        const el = new Audio(uri);
        el.preload = 'auto';
        el.playsInline = true;
        try { el.load(); } catch (_) {}
        audioPool[kind] = el;
    }
    return audioPool[kind];
}

// Pre-build & pre-decode all tiny WAVs at module load so first playback has zero latency
if (typeof Audio !== 'undefined') {
    try {
        getAudioElement('checkIn');
        getAudioElement('checkOut');
        getAudioElement('success');
    } catch (_) {}
}

/**
 * Play a subtle UI feedback sound:
 * - 'checkIn': soft ascending two-note chime for shift start
 * - 'success': gentle warm confirmation for shift checkout / shift save
 */
export function playSound(kind) {
    if (!isSoundEnabled()) return;
    try {
        configureAmbientAudioSession();
        const el = getAudioElement(kind);
        if (!el) return;
        el.currentTime = 0;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
            p.catch(() => {});
        }
    } catch (_) {}
}
