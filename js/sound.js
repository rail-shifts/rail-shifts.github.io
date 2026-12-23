// RailShift v2 — Minimal, Subtle UI Sound Effects (Web Audio API, zero external files)
const SOUND_PREF_KEY = 'railshift_ui_sounds';

let audioCtx = null;
let noiseTapBuffer = null;
let unlockBound = false;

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

/**
 * Unlock iOS Safari Web Audio on the very first user gesture so sounds triggered after async awaits
 * (like PIN hashing or Firebase saves) play immediately instead of queueing until the next tap.
 */
function unlockAudioOnce() {
    if (!isSoundEnabled()) return;
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        // Play a 1-sample silent buffer to fully unlock iOS WebKit audio hardware
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
    } catch (_) {}
}

function bindGlobalAudioUnlock() {
    if (unlockBound || typeof document === 'undefined') return;
    unlockBound = true;
    const onGesture = () => {
        unlockAudioOnce();
        if (audioCtx && audioCtx.state === 'running') {
            document.removeEventListener('touchstart', onGesture, true);
            document.removeEventListener('pointerdown', onGesture, true);
            document.removeEventListener('keydown', onGesture, true);
        }
    };
    document.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    document.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    document.addEventListener('keydown', onGesture, { capture: true, passive: true });

    // Re-arm unlock after returning from background on iOS PWA
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && audioCtx && audioCtx.state === 'suspended') {
            document.addEventListener('touchstart', onGesture, { capture: true, passive: true });
            document.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
        }
    });
}

bindGlobalAudioUnlock();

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

function playIosTock(ctx) {
    const now = ctx.currentTime;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * 0.012)); // ~12ms crisp transient

    if (!noiseTapBuffer || noiseTapBuffer.sampleRate !== sampleRate) {
        noiseTapBuffer = ctx.createBuffer(1, length, sampleRate);
        const data = noiseTapBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            const env = Math.pow(1 - i / length, 3.2);
            data[i] = (Math.random() * 2 - 1) * env;
        }
    }

    // Layer 1: Bandpass-filtered dry transient (crisp iOS keyboard "tock")
    const src = ctx.createBufferSource();
    src.buffer = noiseTapBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.Q.setValueAtTime(1.6, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.24, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.013);

    src.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    src.start(now);

    // Layer 2: Tiny muted woody thud (10ms) so it feels tactile, not hissy
    playTone(ctx, { freq: 310, endFreq: 135, startOffset: 0, duration: 0.011, volume: 0.045, type: 'sine' });
}

/**
 * Play a subtle UI feedback sound:
 * - 'checkIn': soft ascending two-note chime for shift start
 * - 'success': gentle warm confirmation for shift checkout / shift save
 * - 'subtleError': soft muted double-tap for wrong PIN
 * - 'keyTap': dry iOS-like keyboard "Tock" click for custom PIN keypad
 */
export function playSound(kind) {
    if (!isSoundEnabled()) return;
    try {
        const ctx = getAudioContext();
        if (!ctx) return;

        const trigger = () => {
            if (kind === 'checkIn') {
                playTone(ctx, { freq: 523.25, startOffset: 0, duration: 0.095, volume: 0.055, type: 'sine' });
                playTone(ctx, { freq: 659.25, startOffset: 0.075, duration: 0.13, volume: 0.065, type: 'sine' });
            } else if (kind === 'success') {
                playTone(ctx, { freq: 587.33, startOffset: 0, duration: 0.085, volume: 0.05, type: 'sine' });
                playTone(ctx, { freq: 783.99, startOffset: 0.065, duration: 0.125, volume: 0.06, type: 'sine' });
            } else if (kind === 'subtleError') {
                // Distinct yet gentle muted low double-tap (never a harsh buzzer)
                playTone(ctx, { freq: 220, endFreq: 165, startOffset: 0, duration: 0.085, volume: 0.075, type: 'triangle' });
                playTone(ctx, { freq: 175, endFreq: 130, startOffset: 0.095, duration: 0.105, volume: 0.07, type: 'triangle' });
            } else if (kind === 'keyTap') {
                playIosTock(ctx);
            }
        };

        if (ctx.state === 'suspended') {
            const requestedAt = Date.now();
            ctx.resume().then(() => {
                // Never play stale queued sounds if iOS resumed minutes later
                if (Date.now() - requestedAt < 180) {
                    trigger();
                }
            }).catch(() => {});
        } else {
            trigger();
        }
    } catch (_) {}
}
