// Exclusive Auth Screens — Dedicated Sign-In and Sign-Up views with password reveal, Google/Guest, and Terms consent
import { ICONS, getRailShiftLogoSvg } from '../icons.js';
import { APP_COPYRIGHT, APP_VERSION_LABEL } from '../version.js';
import { openTermsModal } from '../terms.js';
import {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendResetEmail,
    translateAuthError
} from '../firebase.js';

export function renderAuthScreen(container, { onGuestContinue, initialAlert = '', onManualAuthStart = null }) {
    let mode = 'signin'; // 'signin' | 'signup'
    let busy = false;
    let pendingInitialAlert = initialAlert;

    function render() {
        const isSignUp = mode === 'signup';
        container.scrollTop = 0;

        if (!isSignUp) {
            container.innerHTML = `
                <div class="auth-screen">
                    <div class="auth-hero">
                        <div class="auth-logo">${getRailShiftLogoSvg('auth')}</div>
                        <h1 class="auth-brand-title">התחברות ל-<span class="brand-wordmark" dir="ltr"><span class="brand-word-rail">Rail</span><span class="brand-word-shift">Shift</span></span></h1>
                        <p class="auth-brand-sub">יומן משמרות חכם, נקי ונוח למעקב אחר שעות, פרמיה ונל״ת</p>
                    </div>

                    <div class="card auth-card">
                        <div id="authAlertBox" class="auth-alert hidden" role="alert"></div>

                        <form id="authEmailForm" class="auth-form" novalidate>
                            <div class="field">
                                <label class="field-label" for="authEmailInput">אימייל</label>
                                <input type="email" id="authEmailInput" class="input input-ltr" autocomplete="email" required>
                            </div>

                            <div class="field">
                                <div class="auth-label-row">
                                    <label class="field-label" for="authPassInput">סיסמה</label>
                                    <button type="button" class="auth-link-btn auth-forgot-inline" id="btnForgotPass">שכחתי סיסמה</button>
                                </div>
                                <div class="auth-pass-wrap">
                                    <input type="password" id="authPassInput" class="input auth-pass-input" autocomplete="current-password" required>
                                    <button type="button" class="auth-pass-toggle" id="btnTogglePass" aria-label="הצגת סיסמה" aria-pressed="false">
                                        <span class="icon icon-md">${ICONS.eye}</span>
                                    </button>
                                </div>
                            </div>

                            <button type="submit" class="btn btn-primary" id="btnEmailSubmit">התחברות</button>
                        </form>

                        <div class="auth-divider">או</div>

                        <div class="auth-alt-actions">
                            <button type="button" class="btn btn-google" id="btnGoogleLogin">
                                <span class="icon icon-md">${ICONS.google}</span>
                                <span>המשך עם Google</span>
                            </button>

                            <button type="button" class="btn btn-secondary" id="btnGuestLogin">
                                <span class="icon icon-md">${ICONS.user}</span>
                                <span>המשך כאורח</span>
                            </button>
                        </div>

                        <div class="auth-security-note">
                            <span class="icon icon-sm">${ICONS.lock}</span>
                            <span>הכניסה והסיסמאות מאובטחות ומוצפנות ע״י Google Firebase</span>
                        </div>

                        <div class="auth-switch-row">
                            <span>חדש ב-RailShift?</span>
                            <button type="button" class="auth-link-btn" id="btnSwitchToSignUp">יצירת חשבון</button>
                        </div>
                    </div>

                    <footer class="auth-footer">
                        <div class="auth-footer-links">
                            <button type="button" class="auth-link-btn" id="btnAuthTerms">תקנון ופרטיות</button>
                            <span>•</span>
                            <span class="num">RailShift ${APP_VERSION_LABEL}</span>
                        </div>
                        <div>${APP_COPYRIGHT}</div>
                    </footer>
                </div>
            `;
        } else {
            container.innerHTML = `
                <div class="auth-screen auth-screen-signup">
                    <div class="auth-signup-topbar">
                        <button type="button" class="icon-btn" id="btnBackToSignIn" aria-label="חזרה להתחברות">
                            <span class="icon icon-md">${ICONS.arrowRight}</span>
                        </button>
                        <div class="auth-signup-brand" dir="ltr">
                            <div class="auth-logo-sm">${getRailShiftLogoSvg('authSignup')}</div>
                            <span class="auth-signup-brand-name" dir="ltr"><span class="brand-word-rail">Rail</span><span class="brand-word-shift">Shift</span></span>
                        </div>
                        <div class="auth-topbar-spacer" aria-hidden="true"></div>
                    </div>

                    <div class="auth-signup-head">
                        <h1 class="auth-signup-title">יצירת חשבון</h1>
                        <p class="auth-brand-sub">צור חשבון אישי לסנכרון וגיבוי המשמרות שלך</p>
                    </div>

                    <div class="card auth-card">
                        <button type="button" class="btn btn-google" id="btnGoogleLogin">
                            <span class="icon icon-md">${ICONS.google}</span>
                            <span>המשך עם Google</span>
                        </button>

                        <div class="auth-divider">או</div>

                        <div id="authAlertBox" class="auth-alert hidden" role="alert"></div>

                        <form id="authEmailForm" class="auth-form" novalidate>
                            <div class="auth-name-row">
                                <div class="field">
                                    <label class="field-label" for="authFirstNameInput">שם פרטי</label>
                                    <input type="text" id="authFirstNameInput" class="input" autocomplete="given-name" required>
                                </div>
                                <div class="field">
                                    <label class="field-label" for="authLastNameInput">שם משפחה</label>
                                    <input type="text" id="authLastNameInput" class="input" autocomplete="family-name" required>
                                </div>
                            </div>

                            <div class="field">
                                <label class="field-label" for="authEmailInput">אימייל</label>
                                <input type="email" id="authEmailInput" class="input input-ltr" autocomplete="email" required>
                            </div>

                            <div class="field">
                                <label class="field-label" for="authPassInput">סיסמה</label>
                                <div class="auth-pass-wrap">
                                    <input type="password" id="authPassInput" class="input auth-pass-input" autocomplete="new-password" required>
                                    <button type="button" class="auth-pass-toggle" id="btnTogglePass" aria-label="הצגת סיסמה" aria-pressed="false">
                                        <span class="icon icon-md">${ICONS.eye}</span>
                                    </button>
                                </div>
                                <div class="auth-field-hint">הסיסמה חייבת להכיל לפחות 6 תווים.</div>
                            </div>

                            <button type="submit" class="btn btn-primary" id="btnEmailSubmit">יצירת חשבון</button>
                        </form>

                        <p class="auth-terms-consent">
                            ביצירת חשבון הינך מאשר את
                            <button type="button" class="auth-inline-link" id="btnAuthTerms">תקנון השימוש ומדיניות הפרטיות</button>
                            של RailShift.
                        </p>

                        <div class="auth-security-note">
                            <span class="icon icon-sm">${ICONS.lock}</span>
                            <span>הכניסה והסיסמאות מאובטחות ומוצפנות ע״י Google Firebase</span>
                        </div>

                        <div class="auth-switch-row">
                            <span>כבר יש לך חשבון?</span>
                            <button type="button" class="auth-link-btn" id="btnSwitchToSignIn">התחברות</button>
                        </div>
                    </div>

                    <footer class="auth-footer">
                        <div class="auth-footer-links">
                            <span class="num">RailShift ${APP_VERSION_LABEL}</span>
                        </div>
                        <div>${APP_COPYRIGHT}</div>
                    </footer>
                </div>
            `;
        }

        bindEvents();
    }

    function bindEvents() {
        const isSignUp = mode === 'signup';
        const firstNameInput = container.querySelector('#authFirstNameInput');
        const lastNameInput = container.querySelector('#authLastNameInput');
        const emailInput = container.querySelector('#authEmailInput');
        const passInput = container.querySelector('#authPassInput');
        const togglePassBtn = container.querySelector('#btnTogglePass');
        const submitBtn = container.querySelector('#btnEmailSubmit');
        const googleBtn = container.querySelector('#btnGoogleLogin');
        const guestBtn = container.querySelector('#btnGuestLogin');
        const alertBox = container.querySelector('#authAlertBox');

        function showAlert(msg, type = 'error') {
            if (!msg) {
                alertBox.classList.add('hidden');
                alertBox.textContent = '';
                return;
            }
            alertBox.textContent = msg;
            alertBox.className = 'auth-alert ' + type;
        }

        function setBusy(state, activeBtn = null) {
            busy = state;
            [googleBtn, submitBtn, guestBtn].filter(Boolean).forEach(b => { b.disabled = state; });
            if (state && activeBtn) {
                activeBtn.dataset.origHtml = activeBtn.innerHTML;
                activeBtn.innerHTML = `<span class="spinner"></span><span>${isSignUp && activeBtn === submitBtn ? 'יוצר חשבון...' : 'מתחבר...'}</span>`;
            } else if (!state) {
                [googleBtn, submitBtn].filter(Boolean).forEach(b => {
                    if (b.dataset.origHtml) {
                        b.innerHTML = b.dataset.origHtml;
                        delete b.dataset.origHtml;
                    }
                });
                if (submitBtn) submitBtn.textContent = isSignUp ? 'יצירת חשבון' : 'התחברות';
            }
        }

        if (pendingInitialAlert && !isSignUp) {
            showAlert(pendingInitialAlert, 'error');
            pendingInitialAlert = '';
        }

        if (togglePassBtn && passInput) {
            togglePassBtn.addEventListener('click', () => {
                const show = passInput.type === 'password';
                passInput.type = show ? 'text' : 'password';
                togglePassBtn.setAttribute('aria-pressed', String(show));
                togglePassBtn.setAttribute('aria-label', show ? 'הסתרת סיסמה' : 'הצגת סיסמה');
                togglePassBtn.innerHTML = `<span class="icon icon-md">${show ? ICONS.eyeOff : ICONS.eye}</span>`;
            });
        }

        const toSignUpBtn = container.querySelector('#btnSwitchToSignUp');
        if (toSignUpBtn) {
            toSignUpBtn.addEventListener('click', () => {
                if (busy) return;
                mode = 'signup';
                render();
            });
        }

        const backToSignIn = () => {
            if (busy) return;
            mode = 'signin';
            render();
        };
        const backBtn = container.querySelector('#btnBackToSignIn');
        if (backBtn) backBtn.addEventListener('click', backToSignIn);
        const toSignInBtn = container.querySelector('#btnSwitchToSignIn');
        if (toSignInBtn) toSignInBtn.addEventListener('click', backToSignIn);

        if (googleBtn) {
            googleBtn.addEventListener('click', async () => {
                if (busy) return;
                if (typeof onManualAuthStart === 'function') onManualAuthStart();
                showAlert('');
                setBusy(true, googleBtn);
                try {
                    await signInWithGoogle();
                } catch (err) {
                    setBusy(false);
                    const msg = translateAuthError(err);
                    if (msg) showAlert(msg, 'error');
                }
            });
        }

        container.querySelector('#authEmailForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (busy) return;
            const email = emailInput.value.trim();
            const password = passInput.value;

            if (isSignUp) {
                const firstName = firstNameInput ? firstNameInput.value.trim() : '';
                const lastName = lastNameInput ? lastNameInput.value.trim() : '';
                if (!firstName) {
                    showAlert('יש להזין שם פרטי.');
                    if (firstNameInput) firstNameInput.focus();
                    return;
                }
                if (!lastName) {
                    showAlert('יש להזין שם משפחה.');
                    if (lastNameInput) lastNameInput.focus();
                    return;
                }
                if (!email || !email.includes('@')) {
                    showAlert('יש להזין כתובת אימייל תקינה.');
                    emailInput.focus();
                    return;
                }
                if (password.length < 6) {
                    showAlert('הסיסמה חייבת להכיל לפחות 6 תווים.');
                    passInput.focus();
                    return;
                }

                const fullName = `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim();
                if (typeof onManualAuthStart === 'function') onManualAuthStart();
                showAlert('');
                setBusy(true, submitBtn);
                try {
                    await signUpWithEmail(fullName, email, password);
                } catch (err) {
                    setBusy(false);
                    showAlert(translateAuthError(err), 'error');
                }
                return;
            }

            if (!email || !email.includes('@')) {
                showAlert('יש להזין כתובת אימייל תקינה.');
                emailInput.focus();
                return;
            }
            if (password.length < 6) {
                showAlert('הסיסמה חייבת להכיל לפחות 6 תווים.');
                passInput.focus();
                return;
            }

            if (typeof onManualAuthStart === 'function') onManualAuthStart();
            showAlert('');
            setBusy(true, submitBtn);
            try {
                await signInWithEmail(email, password);
            } catch (err) {
                setBusy(false);
                showAlert(translateAuthError(err), 'error');
            }
        });

        const forgotBtn = container.querySelector('#btnForgotPass');
        if (forgotBtn) {
            forgotBtn.addEventListener('click', async () => {
                const email = emailInput.value.trim();
                if (!email || !email.includes('@')) {
                    showAlert('הזן קודם את כתובת האימייל שלך למעלה, ואז לחץ שוב על "שכחתי סיסמה".');
                    emailInput.focus();
                    return;
                }
                showAlert('');
                try {
                    await sendResetEmail(email);
                    showAlert('נשלח קישור לאיפוס סיסמה לכתובת ' + email + '. בדוק את תיבת המייל (כולל ספאם).', 'success');
                } catch (err) {
                    showAlert(translateAuthError(err), 'error');
                }
            });
        }

        if (guestBtn) {
            guestBtn.addEventListener('click', () => {
                if (busy) return;
                if (typeof onGuestContinue === 'function') onGuestContinue();
            });
        }

        const termsBtn = container.querySelector('#btnAuthTerms');
        if (termsBtn) termsBtn.addEventListener('click', () => openTermsModal());
    }

    render();
}
