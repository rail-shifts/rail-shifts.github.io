// Exclusive Auth Screen (Email/Password Sign-In/Sign-Up on top, Google + Guest grouped cleanly below, Terms)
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

export function renderAuthScreen(container, { onGuestContinue }) {
    let mode = 'signin'; // 'signin' | 'signup'
    let busy = false;

    container.scrollTop = 0;
    container.innerHTML = `
        <div class="auth-screen">
            <div class="auth-hero">
                <div class="auth-logo">${getRailShiftLogoSvg('auth')}</div>
                <h1 class="auth-brand-title">RailShift</h1>
                <p class="auth-brand-sub">יומן משמרות חכם, נקי ונוח למעקב אחר שעות, פרמיה ונל״ת</p>
            </div>

            <div class="card auth-card">
                <div class="segmented" role="tablist" aria-label="מצב כניסה">
                    <button type="button" class="segmented-btn active" id="tabAuthSignIn" role="tab" aria-selected="true">התחברות</button>
                    <button type="button" class="segmented-btn" id="tabAuthSignUp" role="tab" aria-selected="false">יצירת חשבון</button>
                </div>

                <div id="authAlertBox" class="auth-alert hidden" role="alert"></div>

                <form id="authEmailForm" class="auth-form" novalidate>
                    <div class="field hidden" id="authNameField">
                        <label class="field-label" for="authNameInput">שם משתמש</label>
                        <input type="text" id="authNameInput" class="input" placeholder="השם שיוצג באפליקציה" autocomplete="name">
                    </div>

                    <div class="field">
                        <label class="field-label" for="authEmailInput">אימייל</label>
                        <input type="email" id="authEmailInput" class="input input-ltr" placeholder="name@example.com" autocomplete="email" required>
                    </div>

                    <div class="field">
                        <label class="field-label" for="authPassInput">סיסמה</label>
                        <input type="password" id="authPassInput" class="input" placeholder="לפחות 6 תווים" autocomplete="current-password" required>
                    </div>

                    <div class="auth-forgot-row" id="authForgotRow">
                        <button type="button" class="auth-link-btn" id="btnForgotPass">שכחתי סיסמה</button>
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
            </div>

            <footer class="auth-footer">
                <div class="auth-footer-links">
                    <button type="button" class="auth-link-btn" id="btnAuthTerms">תקנון ופרטיות</button>
                    <span>•</span>
                    <span class="num">${APP_VERSION_LABEL}</span>
                </div>
                <div>${APP_COPYRIGHT}</div>
            </footer>
        </div>
    `;

    const tabSignIn = container.querySelector('#tabAuthSignIn');
    const tabSignUp = container.querySelector('#tabAuthSignUp');
    const nameField = container.querySelector('#authNameField');
    const nameInput = container.querySelector('#authNameInput');
    const emailInput = container.querySelector('#authEmailInput');
    const passInput = container.querySelector('#authPassInput');
    const forgotRow = container.querySelector('#authForgotRow');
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
        [googleBtn, submitBtn, guestBtn].forEach(b => { b.disabled = state; });
        if (state && activeBtn) {
            activeBtn.dataset.origHtml = activeBtn.innerHTML;
            activeBtn.innerHTML = '<span class="spinner"></span><span>מתחבר...</span>';
        } else if (!state) {
            [googleBtn, submitBtn].forEach(b => {
                if (b.dataset.origHtml) {
                    b.innerHTML = b.dataset.origHtml;
                    delete b.dataset.origHtml;
                }
            });
            submitBtn.textContent = mode === 'signin' ? 'התחברות' : 'יצירת חשבון';
        }
    }

    function switchMode(nextMode) {
        mode = nextMode;
        showAlert('');
        const isSignUp = mode === 'signup';
        tabSignIn.classList.toggle('active', !isSignUp);
        tabSignUp.classList.toggle('active', isSignUp);
        tabSignIn.setAttribute('aria-selected', String(!isSignUp));
        tabSignUp.setAttribute('aria-selected', String(isSignUp));
        nameField.classList.toggle('hidden', !isSignUp);
        forgotRow.classList.toggle('hidden', isSignUp);
        passInput.setAttribute('autocomplete', isSignUp ? 'new-password' : 'current-password');
        submitBtn.textContent = isSignUp ? 'יצירת חשבון' : 'התחברות';
    }

    tabSignIn.addEventListener('click', () => switchMode('signin'));
    tabSignUp.addEventListener('click', () => switchMode('signup'));

    googleBtn.addEventListener('click', async () => {
        if (busy) return;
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

    container.querySelector('#authEmailForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        const email = emailInput.value.trim();
        const password = passInput.value;
        const name = nameInput.value.trim();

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
        if (mode === 'signup' && !name) {
            showAlert('יש להזין שם משתמש.');
            nameInput.focus();
            return;
        }

        showAlert('');
        setBusy(true, submitBtn);
        try {
            if (mode === 'signup') {
                await signUpWithEmail(name, email, password);
            } else {
                await signInWithEmail(email, password);
            }
        } catch (err) {
            setBusy(false);
            showAlert(translateAuthError(err), 'error');
        }
    });

    container.querySelector('#btnForgotPass').addEventListener('click', async () => {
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

    guestBtn.addEventListener('click', () => {
        if (busy) return;
        if (typeof onGuestContinue === 'function') onGuestContinue();
    });

    container.querySelector('#btnAuthTerms').addEventListener('click', () => openTermsModal());
}
