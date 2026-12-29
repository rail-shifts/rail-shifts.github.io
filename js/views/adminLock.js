// RailShift v2 — Owner Admin Lock (WebAuthn Face ID / Biometrics + 4-Digit PIN Fallback)
import { ICONS } from '../icons.js';

const LOCK_ENABLED_KEY = 'railshift_admin_lock_enabled';
const SETTINGS_LOCK_ENABLED_KEY = 'railshift_admin_settings_lock_enabled';
const PIN_HASH_KEY = 'railshift_admin_pin_hash';
const BIOMETRIC_CRED_KEY = 'railshift_admin_bio_cred_id';

let unlockInFlight = false;

const FACE_ID_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2"/><path d="M4 16v2a2 2 0 0 0 2 2h2"/><path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M16 20h2a2 2 0 0 0 2-2v-2"/><path d="M9 10v1"/><path d="M15 10v1"/><path d="M12 10v3h-1"/><path d="M9 15.5c.8.8 1.9 1.2 3 1.2s2.2-.4 3-1.2"/></svg>`;
const BACKSPACE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>`;

function bufToBase64Url(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuf(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
}

async function hashPin(pin) {
    const data = new TextEncoder().encode(`railshift_pin_v2:${pin}`);
    if (window.crypto && crypto.subtle) {
        const digest = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback for non-secure context (e.g. plain HTTP localhost)
    let h = 2166136261;
    for (let i = 0; i < data.length; i++) {
        h ^= data[i];
        h = Math.imul(h, 16777619);
    }
    return String(h >>> 0);
}

export function hasPinConfigured() {
    return Boolean(localStorage.getItem(PIN_HASH_KEY));
}

export function isAdminLockEnabled() {
    return localStorage.getItem(LOCK_ENABLED_KEY) === 'true' && hasPinConfigured();
}

export function isAdminSettingsLockEnabled() {
    return localStorage.getItem(SETTINGS_LOCK_ENABLED_KEY) === 'true' && hasPinConfigured();
}

export function hasBiometricEnrolled() {
    return Boolean(localStorage.getItem(BIOMETRIC_CRED_KEY));
}

export function enableAdminLockStorage() {
    localStorage.setItem(LOCK_ENABLED_KEY, 'true');
}

export function disableAdminLockStorage() {
    localStorage.setItem(LOCK_ENABLED_KEY, 'false');
}

export function enableAdminSettingsLockStorage() {
    localStorage.setItem(SETTINGS_LOCK_ENABLED_KEY, 'true');
}

export function disableAdminSettingsLockStorage() {
    localStorage.setItem(SETTINGS_LOCK_ENABLED_KEY, 'false');
}

export async function isPlatformBiometricAvailable() {
    try {
        if (!window.PublicKeyCredential || !navigator.credentials) return false;
        if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
        return false;
    }
}

export async function enrollBiometricCredential(userId = 'owner') {
    if (!window.PublicKeyCredential || !navigator.credentials) return false;
    try {
        const challenge = new Uint8Array(32);
        crypto.getRandomValues(challenge);
        const userBytes = new TextEncoder().encode(`railshift-admin-${userId}`);

        const cred = await navigator.credentials.create({
            publicKey: {
                challenge,
                rp: {
                    name: 'RailShift',
                    id: window.location.hostname
                },
                user: {
                    id: userBytes,
                    name: 'RailShift Owner',
                    displayName: 'RailShift Owner'
                },
                pubKeyCredParams: [
                    { type: 'public-key', alg: -7 },
                    { type: 'public-key', alg: -257 }
                ],
                authenticatorSelection: {
                    authenticatorAttachment: 'platform',
                    userVerification: 'required',
                    residentKey: 'preferred'
                },
                timeout: 60000,
                attestation: 'none'
            }
        });

        if (cred && cred.rawId) {
            localStorage.setItem(BIOMETRIC_CRED_KEY, bufToBase64Url(cred.rawId));
            return true;
        }
        return false;
    } catch (err) {
        console.warn('[AdminLock] Biometric enroll cancelled/failed:', err);
        return false;
    }
}

export async function verifyBiometricCredential() {
    const storedId = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!storedId || !window.PublicKeyCredential || !navigator.credentials) return false;
    try {
        const challenge = new Uint8Array(32);
        crypto.getRandomValues(challenge);
        const assertion = await navigator.credentials.get({
            publicKey: {
                challenge,
                rpId: window.location.hostname,
                allowCredentials: [{
                    id: base64UrlToBuf(storedId),
                    type: 'public-key',
                    transports: ['internal']
                }],
                userVerification: 'required',
                timeout: 60000
            }
        });
        return Boolean(assertion && assertion.id);
    } catch (err) {
        console.warn('[AdminLock] Biometric verify cancelled/failed:', err);
        return false;
    }
}

function buildPinDotsHtml() {
    return `
        <div class="pin-dots" id="pinDots" aria-hidden="true">
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
        </div>
    `;
}

function buildKeypadHtml(showBioBtn) {
    return `
        <div class="pin-keypad" dir="ltr">
            <button type="button" class="pin-key" data-digit="1">1</button>
            <button type="button" class="pin-key" data-digit="2">2</button>
            <button type="button" class="pin-key" data-digit="3">3</button>
            <button type="button" class="pin-key" data-digit="4">4</button>
            <button type="button" class="pin-key" data-digit="5">5</button>
            <button type="button" class="pin-key" data-digit="6">6</button>
            <button type="button" class="pin-key" data-digit="7">7</button>
            <button type="button" class="pin-key" data-digit="8">8</button>
            <button type="button" class="pin-key" data-digit="9">9</button>
            ${showBioBtn
                ? `<button type="button" class="pin-key pin-key-action is-bio" id="btnPinTryBio" aria-label="זיהוי ביומטרי" title="Face ID"><span class="icon icon-md">${FACE_ID_ICON}</span></button>`
                : `<span class="pin-key-spacer" aria-hidden="true"></span>`
            }
            <button type="button" class="pin-key" data-digit="0">0</button>
            <button type="button" class="pin-key pin-key-action" id="btnPinBackspace" aria-label="מחיקה"><span class="icon icon-md">${BACKSPACE_ICON}</span></button>
        </div>
    `;
}

/**
 * Interactive setup modal: creates a 4-digit PIN (with confirmation) + optional Face ID enrollment.
 * targetLock: 'permissions' | 'settings'
 * Resolves to true if lock was enabled, false if cancelled.
 */
export function openAdminLockSetupModal({ userId = 'owner', targetLock = 'permissions', onNotify } = {}) {
    return new Promise((resolve) => {
        const lockKey = targetLock === 'settings' ? SETTINGS_LOCK_ENABLED_KEY : LOCK_ENABLED_KEY;
        const lockLabel = targetLock === 'settings' ? 'הגדרות מנהל' : 'ניהול הרשאות';
        const existing = document.getElementById('adminLockModal');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'adminLockModal';
        overlay.className = 'modal-backdrop center-modal';

        let closed = false;
        const finish = (result) => {
            if (closed) return;
            closed = true;
            overlay.classList.remove('open');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.remove(), 200);
            resolve(result);
        };

        let step = 'create'; // 'create' | 'confirm' | 'bio'
        let firstPin = '';
        let currentPin = '';

        const renderStep = async () => {
            if (step === 'bio') {
                overlay.innerHTML = `
                    <div class="dialog-card pin-dialog-card" role="dialog" aria-modal="true" aria-labelledby="pinModalTitle">
                        <div class="modal-head">
                            <h3 class="modal-head-title" id="pinModalTitle">הפעלת זיהוי פנים</h3>
                            <button type="button" class="icon-btn" id="btnClosePinModal" aria-label="סגירה">
                                <span class="icon icon-md">${ICONS.x}</span>
                            </button>
                        </div>
                        <div class="pin-bio-step-body">
                            <div class="pin-bio-hero-ico">${FACE_ID_ICON}</div>
                            <div class="pin-bio-step-title">פתיחה מהירה עם Face ID</div>
                            <div class="pin-bio-step-sub">הפעל זיהוי ביומטרי של המכשיר לפתיחה מיידית. קוד ה-PIN שהגדרת ישמש כגיבוי בלבד אם הזיהוי נכשל.</div>
                            <div class="pin-bio-step-actions">
                                <button type="button" class="btn btn-primary" id="btnEnrollBio">הפעלת Face ID</button>
                                <button type="button" class="btn btn-secondary" id="btnSkipBio">השתמש ב-PIN בלבד</button>
                            </div>
                        </div>
                    </div>
                `;
                overlay.querySelector('#btnClosePinModal').addEventListener('click', () => finish(true));
                overlay.querySelector('#btnSkipBio').addEventListener('click', () => {
                    if (typeof onNotify === 'function') onNotify(`נעילת PIN הופעלה ל${lockLabel}`);
                    finish(true);
                });
                overlay.querySelector('#btnEnrollBio').addEventListener('click', async (e) => {
                    const btn = e.currentTarget;
                    btn.disabled = true;
                    const ok = await enrollBiometricCredential(userId);
                    if (ok) {
                        if (typeof onNotify === 'function') onNotify('נעילת Face ID + PIN הופעלה');
                        finish(true);
                    } else {
                        btn.disabled = false;
                        if (typeof onNotify === 'function') onNotify('זיהוי ביומטרי לא הופעל — ניתן לנסות שוב או להשתמש ב-PIN');
                    }
                });
                return;
            }

            const title = step === 'create' ? 'הגדרת קוד PIN' : 'אימות קוד PIN';
            const subtitle = step === 'create' ? `בחר קוד בן 4 ספרות לגיבוי נעילת ${lockLabel}` : 'הזן שוב את אותו הקוד לאימות';

            overlay.innerHTML = `
                <div class="dialog-card pin-dialog-card" role="dialog" aria-modal="true" aria-labelledby="pinModalTitle">
                    <div class="modal-head">
                        <h3 class="modal-head-title" id="pinModalTitle">${title}</h3>
                        <button type="button" class="icon-btn" id="btnClosePinModal" aria-label="סגירה">
                            <span class="icon icon-md">${ICONS.x}</span>
                        </button>
                    </div>
                    <div class="pin-modal-body">
                        <div class="pin-subtitle" id="pinSubtitle">${subtitle}</div>
                        ${buildPinDotsHtml()}
                        <div class="pin-error-msg" id="pinErrorMsg"></div>
                        ${buildKeypadHtml(false)}
                    </div>
                </div>
            `;

            overlay.querySelector('#btnClosePinModal').addEventListener('click', () => finish(false));
            wireKeypad();
        };

        const syncDots = () => {
            overlay.querySelectorAll('#pinDots .pin-dot').forEach((dot, idx) => {
                dot.classList.toggle('is-filled', idx < currentPin.length);
            });
        };

        const triggerError = (msg) => {
            const dotsEl = overlay.querySelector('#pinDots');
            const errEl = overlay.querySelector('#pinErrorMsg');
            if (errEl) errEl.textContent = msg;
            if (dotsEl) {
                dotsEl.classList.remove('is-shake');
                void dotsEl.offsetWidth;
                dotsEl.classList.add('is-shake');
            }
            currentPin = '';
            setTimeout(syncDots, 240);
        };

        const wireKeypad = () => {
            overlay.querySelectorAll('.pin-key[data-digit]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (currentPin.length >= 4) return;
                    const errEl = overlay.querySelector('#pinErrorMsg');
                    if (errEl) errEl.textContent = '';
                    currentPin += btn.dataset.digit;
                    syncDots();

                    if (currentPin.length === 4) {
                        if (step === 'create') {
                            firstPin = currentPin;
                            currentPin = '';
                            step = 'confirm';
                            setTimeout(() => renderStep(), 140);
                        } else if (step === 'confirm') {
                            if (currentPin !== firstPin) {
                                triggerError('הקודים אינם תואמים — נסה שוב');
                                return;
                            }
                            const hashed = await hashPin(currentPin);
                            localStorage.setItem(PIN_HASH_KEY, hashed);
                            localStorage.setItem(lockKey, 'true');

                            const bioAvailable = await isPlatformBiometricAvailable();
                            if (bioAvailable && !hasBiometricEnrolled()) {
                                step = 'bio';
                                renderStep();
                            } else {
                                if (typeof onNotify === 'function') onNotify(`נעילת ${lockLabel} הופעלה`);
                                finish(true);
                            }
                        }
                    }
                });
            });

            const backBtn = overlay.querySelector('#btnPinBackspace');
            if (backBtn) {
                backBtn.addEventListener('click', () => {
                    if (!currentPin.length) return;
                    currentPin = currentPin.slice(0, -1);
                    syncDots();
                });
            }
        };

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) finish(step === 'bio');
        });

        document.body.appendChild(overlay);
        document.body.classList.add('no-scroll');
        renderStep();
        requestAnimationFrame(() => overlay.classList.add('open'));
    });
}

/**
 * Unlock gate: attempts Face ID first with NO background PIN modal; only opens the 4-digit PIN modal on cancel/failure.
 * lockType: 'permissions' | 'settings'
 * Resolves to true if unlocked, false if cancelled.
 */
export async function requestAdminUnlock({ title = 'נעילת ניהול הרשאות', subtitle = 'הזן קוד PIN להמשך', lockType = 'permissions' } = {}) {
    const enabled = lockType === 'settings' ? isAdminSettingsLockEnabled() : isAdminLockEnabled();
    if (!enabled) {
        return true;
    }

    if (unlockInFlight) {
        return false;
    }
    unlockInFlight = true;

    try {
        const bioEnrolled = hasBiometricEnrolled();
        if (bioEnrolled) {
            const bioOk = await verifyBiometricCredential();
            if (bioOk) return true;
        }

        return await new Promise((resolve) => {
            const existing = document.getElementById('adminLockModal');
            if (existing) existing.remove();

            const overlay = document.createElement('div');
            overlay.id = 'adminLockModal';
            overlay.className = 'modal-backdrop center-modal';

            let closed = false;
            const finish = (ok) => {
                if (closed) return;
                closed = true;
                overlay.classList.remove('open');
                document.body.classList.remove('no-scroll');
                setTimeout(() => overlay.remove(), 200);
                resolve(ok);
            };

            overlay.innerHTML = `
                <div class="dialog-card pin-dialog-card" role="dialog" aria-modal="true" aria-labelledby="pinModalTitle">
                    <div class="modal-head">
                        <h3 class="modal-head-title" id="pinModalTitle">${title}</h3>
                        <button type="button" class="icon-btn" id="btnClosePinModal" aria-label="סגירה">
                            <span class="icon icon-md">${ICONS.x}</span>
                        </button>
                    </div>
                    <div class="pin-modal-body">
                        <div class="pin-subtitle" id="pinSubtitle">${subtitle}</div>
                        ${buildPinDotsHtml()}
                        <div class="pin-error-msg" id="pinErrorMsg"></div>
                        ${buildKeypadHtml(bioEnrolled)}
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);
            document.body.classList.add('no-scroll');

            let currentPin = '';
            let bioBusy = false;

            const syncDots = () => {
                overlay.querySelectorAll('#pinDots .pin-dot').forEach((dot, idx) => {
                    dot.classList.toggle('is-filled', idx < currentPin.length);
                });
            };

            const runBiometric = async () => {
                if (!bioEnrolled || bioBusy || closed) return;
                bioBusy = true;
                // Hide PIN overlay while Face ID sheet is active so the keypad never shows behind it
                overlay.classList.remove('open');
                overlay.style.visibility = 'hidden';
                const ok = await verifyBiometricCredential();
                bioBusy = false;
                if (ok && !closed) {
                    finish(true);
                } else if (!closed) {
                    overlay.style.visibility = '';
                    requestAnimationFrame(() => overlay.classList.add('open'));
                }
            };

            overlay.querySelector('#btnClosePinModal').addEventListener('click', () => finish(false));
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) finish(false);
            });

            const bioBtn = overlay.querySelector('#btnPinTryBio');
            if (bioBtn) {
                bioBtn.addEventListener('click', runBiometric);
            }

            overlay.querySelectorAll('.pin-key[data-digit]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (currentPin.length >= 4) return;
                    const errEl = overlay.querySelector('#pinErrorMsg');
                    if (errEl) errEl.textContent = '';
                    currentPin += btn.dataset.digit;
                    syncDots();

                    if (currentPin.length === 4) {
                        const storedHash = localStorage.getItem(PIN_HASH_KEY) || '';
                        const enteredHash = await hashPin(currentPin);
                        if (enteredHash === storedHash) {
                            setTimeout(() => finish(true), 100);
                        } else {
                            const dotsEl = overlay.querySelector('#pinDots');
                            if (errEl) errEl.textContent = 'קוד שגוי — נסה שוב';
                            if (dotsEl) {
                                dotsEl.classList.remove('is-shake');
                                void dotsEl.offsetWidth;
                                dotsEl.classList.add('is-shake');
                            }
                            currentPin = '';
                            setTimeout(syncDots, 240);
                        }
                    }
                });
            });

            const backBtn = overlay.querySelector('#btnPinBackspace');
            if (backBtn) {
                backBtn.addEventListener('click', () => {
                    if (!currentPin.length) return;
                    currentPin = currentPin.slice(0, -1);
                    syncDots();
                });
            }

            requestAnimationFrame(() => overlay.classList.add('open'));
        });
    } finally {
        unlockInFlight = false;
    }
}
