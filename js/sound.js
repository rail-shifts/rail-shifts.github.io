// RailShift v2 — Minimal, Subtle UI Sound Effects (Web Audio API, zero global touch listeners)
const SOUND_PREF_KEY = 'railshift_ui_sounds';

let audioCtx = null;
let visibilityBound = false;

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

function resetAudioContext() {
    if (audioCtx) {
        try { audioCtx.close(); } catch (_) {}
        audioCtx = null;
    }
}

function getFreshAudioContext() {
    if (audioCtx && (audioCtx.state === 'closed' || audioCtx.state === 'interrupted')) {
        resetAudioContext();
    }
    if (audioCtx) return audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    return audioCtx;
}

// On iOS PWA, returning from background/silent mode can leave an existing AudioContext 'interrupted'.
// Simply clearing the stale reference on visibility return lets the next real sound create a fresh context
// without attaching any global touchstart/pointerdown listeners.
function bindVisibilityCleanup() {
    if (visibilityBound || typeof document === 'undefined') return;
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && audioCtx && audioCtx.state !== 'running') {
            resetAudioContext();
        }
    });
}

bindVisibilityCleanup();

function playTone(ctx, { freq, startOffset = 0, duration = 0.11, volume = 0.06, type = 'sine' }) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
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
 */
export function playSound(kind) {
    if (!isSoundEnabled()) return;
    try {
        const ctx = getFreshAudioContext();
        if (!ctx) return;

        const trigger = (activeCtx) => {
            if (kind === 'checkIn') {
                playTone(activeCtx, { freq: 523.25, startOffset: 0, duration: 0.095, volume: 0.055, type: 'sine' });
                playTone(activeCtx, { freq: 659.25, startOffset: 0.075, duration: 0.13, volume: 0.065, type: 'sine' });
            } else if (kind === 'success') {
                playTone(activeCtx, { freq: 587.33, startOffset: 0, duration: 0.085, volume: 0.05, type: 'sine' });
                playTone(activeCtx, { freq: 783.99, startOffset: 0.065, duration: 0.125, volume: 0.06, type: 'sine' });
            }
        };

        if (ctx.state !== 'running') {
            const requestedAt = Date.now();
            ctx.resume().then(() => {
                if (ctx.state === 'running' && Date.now() - requestedAt < 250) {
                    trigger(ctx);
                } else if (ctx.state !== 'running') {
                    resetAudioContext();
                }
            }).catch(() => {
                resetAudioContext();
            });
        } else {
            trigger(ctx);
        }
    } catch (_) {}
}
