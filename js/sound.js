// RailShift v2 — Minimal, Subtle UI Sound Effects (Web Audio API, zero external files)
const SOUND_PREF_KEY = 'railshift_ui_sounds';

let audioCtx = null;
let gestureArmed = false;
let listenersInitialized = false;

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

function createAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    ctx.onstatechange = () => {
        if (ctx.state === 'interrupted' || ctx.state === 'suspended') {
            armGestureUnlock();
        }
    };
    audioCtx = ctx;
    return ctx;
}

function getAudioContext() {
    if (audioCtx && audioCtx.state !== 'closed') return audioCtx;
    return createAudioContext();
}

function unlockSilentBuffer(ctx) {
    try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
    } catch (_) {}
}

function onUserGestureUnlock() {
    if (!isSoundEnabled()) return;
    try {
        // On iOS Safari, an 'interrupted' context after silent-mode/background often stays stuck
        // unless recreated on a fresh user gesture.
        if (audioCtx && audioCtx.state === 'interrupted') {
            resetAudioContext();
        }
        const ctx = getAudioContext();
        if (!ctx) return;

        if (ctx.state !== 'running') {
            ctx.resume().then(() => {
                if (ctx.state === 'running') {
                    unlockSilentBuffer(ctx);
                    disarmGestureUnlock();
                }
            }).catch(() => {
                resetAudioContext();
            });
        } else {
            unlockSilentBuffer(ctx);
            disarmGestureUnlock();
        }
    } catch (_) {}
}

function armGestureUnlock() {
    if (gestureArmed || typeof document === 'undefined') return;
    gestureArmed = true;
    document.addEventListener('touchstart', onUserGestureUnlock, { capture: true, passive: true });
    document.addEventListener('pointerdown', onUserGestureUnlock, { capture: true, passive: true });
    document.addEventListener('keydown', onUserGestureUnlock, { capture: true, passive: true });
}

function disarmGestureUnlock() {
    if (!gestureArmed || typeof document === 'undefined') return;
    gestureArmed = false;
    document.removeEventListener('touchstart', onUserGestureUnlock, true);
    document.removeEventListener('pointerdown', onUserGestureUnlock, true);
    document.removeEventListener('keydown', onUserGestureUnlock, true);
}

function initAudioLifecycle() {
    if (listenersInitialized || typeof document === 'undefined') return;
    listenersInitialized = true;
    armGestureUnlock();

    // Always re-arm on returning from background or app switcher (iOS PWA silent/interrupt recovery)
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            if (audioCtx && audioCtx.state !== 'running') {
                resetAudioContext();
            }
            armGestureUnlock();
        }
    });

    window.addEventListener('pageshow', () => {
        if (audioCtx && audioCtx.state !== 'running') {
            resetAudioContext();
        }
        armGestureUnlock();
    });
}

initAudioLifecycle();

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
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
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
 * - 'subtleError': soft muted double-tap for wrong PIN
 */
export function playSound(kind) {
    if (!isSoundEnabled()) return;
    try {
        if (audioCtx && audioCtx.state === 'interrupted') {
            resetAudioContext();
        }
        const ctx = getAudioContext();
        if (!ctx) return;

        const trigger = (activeCtx) => {
            if (kind === 'checkIn') {
                playTone(activeCtx, { freq: 523.25, startOffset: 0, duration: 0.095, volume: 0.055, type: 'sine' });
                playTone(activeCtx, { freq: 659.25, startOffset: 0.075, duration: 0.13, volume: 0.065, type: 'sine' });
            } else if (kind === 'success') {
                playTone(activeCtx, { freq: 587.33, startOffset: 0, duration: 0.085, volume: 0.05, type: 'sine' });
                playTone(activeCtx, { freq: 783.99, startOffset: 0.065, duration: 0.125, volume: 0.06, type: 'sine' });
            } else if (kind === 'subtleError') {
                playTone(activeCtx, { freq: 220, endFreq: 165, startOffset: 0, duration: 0.085, volume: 0.075, type: 'triangle' });
                playTone(activeCtx, { freq: 175, endFreq: 130, startOffset: 0.095, duration: 0.105, volume: 0.07, type: 'triangle' });
            }
        };

        if (ctx.state !== 'running') {
            const requestedAt = Date.now();
            ctx.resume().then(() => {
                if (ctx.state === 'running' && Date.now() - requestedAt < 220) {
                    trigger(ctx);
                } else if (ctx.state !== 'running') {
                    resetAudioContext();
                    armGestureUnlock();
                }
            }).catch(() => {
                resetAudioContext();
                armGestureUnlock();
            });
        } else {
            trigger(ctx);
        }
    } catch (_) {}
}
