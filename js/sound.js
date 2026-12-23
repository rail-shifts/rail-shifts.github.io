// RailShift v2 — Minimal, Subtle UI Sound Effects (Web Audio API, zero external files)
const SOUND_PREF_KEY = 'railshift_ui_sounds';

let audioCtx = null;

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

function getAudioContext() {
    if (audioCtx) return audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    return audioCtx;
}

function playTone(ctx, { freq, endFreq = null, startOffset = 0, duration = 0.11, volume = 0.065, type = 'sine' }) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
}

/**
 * Play a subtle UI feedback sound:
 * - 'checkIn': soft ascending two-note chime for shift start
 * - 'success': gentle warm confirmation for shift checkout / shift save
 * - 'subtleError': muted low tap for wrong PIN
 */
export function playSound(kind) {
    if (!isSoundEnabled()) return;
    try {
        const ctx = getAudioContext();
        if (!ctx) return;

        const trigger = () => {
            if (kind === 'checkIn') {
                // Soft ascending C5 -> E5
                playTone(ctx, { freq: 523.25, startOffset: 0, duration: 0.095, volume: 0.055, type: 'sine' });
                playTone(ctx, { freq: 659.25, startOffset: 0.075, duration: 0.13, volume: 0.065, type: 'sine' });
            } else if (kind === 'success') {
                // Gentle crisp E5 -> G5 confirmation
                playTone(ctx, { freq: 587.33, startOffset: 0, duration: 0.085, volume: 0.05, type: 'sine' });
                playTone(ctx, { freq: 783.99, startOffset: 0.065, duration: 0.125, volume: 0.06, type: 'sine' });
            } else if (kind === 'subtleError') {
                // Soft muted descending tap (no harsh buzzer)
                playTone(ctx, { freq: 210, endFreq: 145, startOffset: 0, duration: 0.11, volume: 0.06, type: 'triangle' });
            }
        };

        if (ctx.state === 'suspended') {
            ctx.resume().then(trigger).catch(() => {});
        } else {
            trigger();
        }
    } catch (_) {}
}
