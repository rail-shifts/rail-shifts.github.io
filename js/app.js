// RailShift v2 — Main Application Entrypoint (Stage 1: Splash, Auth, Theme, App Shell & Profile/Settings)
import { APP_VERSION_LABEL, APP_COPYRIGHT } from './version.js';
import { initThemeListener, getSavedThemePreference, setThemePreference } from './theme.js';
import { ICONS, getRailShiftLogoSvg } from './icons.js';
import { openTermsModal } from './terms.js';
import {
    autoSortShiftsArray,
    mergeCloudAndLocalShifts,
    analyzeSyncConflicts,
    escapeReportHtml
} from './logic.js';
import {
    OWNER_UID,
    isTestEnvironment,
    observeAuth,
    signOutUser,
    checkInstructorPermission,
    recordAppUser,
    fetchCloudShifts,
    replaceCloudShifts,
    saveShiftToCloud
} from './firebase.js';
import { renderAuthScreen } from './views/auth.js';
import { resolveSyncConflictsUI } from './views/conflictModal.js';

const GUEST_MODE_KEY = 'railshift_guest_mode';
const SHIFTS_STORAGE_KEY = 'railway_shifts';
const LAST_USER_KEY = 'railway_last_user';

const state = {
    initialized: false,
    user: null,
    isGuest: localStorage.getItem(GUEST_MODE_KEY) === 'true',
    isInstructor: false,
    shifts: [],
    currentView: 'home', // 'home' | 'calendar' | 'profile'
    previousTab: 'home',
    accountTab: 'profile' // 'profile' | 'settings' | 'admin'
};

window.shifts = state.shifts;
window.currentUser = null;
window.isUserInstructor = false;

let toastTimer = null;
export function showToast(msg) {
    const el = document.getElementById('toastBanner');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.classList.remove('show');
        toastTimer = null;
    }, 2400);
}
window.showStatusBubbleToast = showToast;

function loadLocalShifts() {
    try {
        const parsed = JSON.parse(localStorage.getItem(SHIFTS_STORAGE_KEY) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveLocalShifts(list) {
    state.shifts = autoSortShiftsArray([...list]);
    window.shifts = state.shifts;
    localStorage.setItem(SHIFTS_STORAGE_KEY, JSON.stringify(state.shifts));
}

function getTimeGreeting() {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'בוקר טוב';
    if (h >= 12 && h < 18) return 'צהריים טובים';
    if (h >= 18 && h < 22) return 'ערב טוב';
    return 'לילה טוב';
}

function getDisplayName() {
    if (state.user) {
        if (state.user.displayName) return state.user.displayName.split(' ')[0];
        if (state.user.email) return state.user.email.split('@')[0];
        return 'משתמש';
    }
    return 'אורח';
}

function getFullDisplayName() {
    if (state.user) return state.user.displayName || state.user.email || 'משתמש מחובר';
    return 'מצב אורח';
}

function getAvatarHtml(sizeClass = '') {
    if (state.user && state.user.photoURL) {
        return `<img src="${escapeReportHtml(state.user.photoURL)}" alt="" referrerpolicy="no-referrer">`;
    }
    const name = getDisplayName();
    const initial = name ? name.charAt(0).toUpperCase() : '';
    if (state.user && initial) {
        return `<span>${escapeReportHtml(initial)}</span>`;
    }
    return `<span class="icon ${sizeClass || 'icon-md'}">${ICONS.user}</span>`;
}

function hideSplash() {
    const splash = document.getElementById('splashScreen');
    if (splash && !splash.classList.contains('fade-out')) {
        splash.classList.add('fade-out');
    }
}

async function syncUserData(user) {
    const localShifts = loadLocalShifts();

    if (isTestEnvironment) {
        saveLocalShifts(localShifts);
        return;
    }

    try {
        const cloudShifts = await fetchCloudShifts(user.uid);
        const lastUser = localStorage.getItem(LAST_USER_KEY);
        const isSameUser = lastUser === user.uid;

        if (isSameUser) {
            const { mergedShifts, extraLocalShifts } = mergeCloudAndLocalShifts(cloudShifts, localShifts);
            for (const s of extraLocalShifts) {
                try { await saveShiftToCloud(user.uid, s); } catch { /* noop */ }
            }
            saveLocalShifts(mergedShifts.length > 0 ? mergedShifts : localShifts);
            localStorage.setItem(LAST_USER_KEY, user.uid);
            return;
        }

        const analysis = analyzeSyncConflicts(cloudShifts, localShifts);
        if (analysis.type === 'identical' || analysis.type === 'cloud_only') {
            saveLocalShifts(cloudShifts);
            localStorage.setItem(LAST_USER_KEY, user.uid);
            return;
        }

        // Hide splash before showing interactive conflict modal
        hideSplash();
        const { finalShifts, shouldUpdateCloud } = await resolveSyncConflictsUI(analysis, cloudShifts, localShifts);
        saveLocalShifts(finalShifts);
        localStorage.setItem(LAST_USER_KEY, user.uid);
        if (shouldUpdateCloud) {
            await replaceCloudShifts(user.uid, finalShifts, cloudShifts.map(s => s.id));
        }
    } catch (e) {
        console.warn('[Sync] Falling back to local shifts:', e);
        saveLocalShifts(localShifts);
    }
}

function navigateTo(view, accountTab = null) {
    if (view === 'home' || view === 'calendar') {
        state.previousTab = view;
    }
    if (view === 'profile' && accountTab) {
        state.accountTab = accountTab;
    }
    state.currentView = view;
    renderAppShell();
    const scroller = document.getElementById('appScrollArea');
    if (scroller) scroller.scrollTop = 0;
}

function renderHomeView(root) {
    const todayStr = new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
    const count = state.shifts.length;

    root.innerHTML = `
        <section class="view-section">
            <div class="home-topbar">
                <div class="home-greeting-wrap">
                    <div class="home-mini-logo">${getRailShiftLogoSvg('top')}</div>
                    <div>
                        <div class="home-greeting-title">${getTimeGreeting()}, ${escapeReportHtml(getDisplayName())}</div>
                        <div class="home-greeting-sub">${escapeReportHtml(todayStr)}</div>
                    </div>
                </div>
                <button type="button" class="avatar-btn" id="btnOpenProfile" aria-label="פרופיל והגדרות" title="פרופיל והגדרות">
                    ${getAvatarHtml()}
                </button>
            </div>

            <div class="card stage-placeholder">
                <div class="stage-placeholder-icon">
                    <span class="icon icon-lg">${ICONS.home}</span>
                </div>
                <h3>שלב 1 פעיל — תשתית RailShift ${APP_VERSION_LABEL}</h3>
                <p>מסך הטעינה, ההתחברות (${state.user ? 'מחובר לחשבון' : 'מצב אורח'}), ערכת הנושא (בהיר/כהה) והפרופיל מוכנים. טעונות כרגע <strong>${count}</strong> משמרות.</p>
                <p>בשלב 2 נבנה כאן את דף הבית החדש: כרטיס כניסה/יציאה ממשמרת, טיימר חי, מבט מהיר על החודש והמשמרת האחרונה.</p>
                <button type="button" class="btn btn-secondary btn-sm" id="btnGoSettingsFromHome">פתח פרופיל והגדרות (בהיר / כהה)</button>
            </div>
        </section>
    `;

    root.querySelector('#btnOpenProfile').addEventListener('click', () => navigateTo('profile', 'profile'));
    root.querySelector('#btnGoSettingsFromHome').addEventListener('click', () => navigateTo('profile', 'settings'));
}

function renderCalendarView(root) {
    const monthLabel = new Date().toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    root.innerHTML = `
        <section class="view-section">
            <div class="home-topbar">
                <div>
                    <div class="home-greeting-title">${escapeReportHtml(monthLabel)}</div>
                    <div class="home-greeting-sub">לוח משמרות חודשי</div>
                </div>
                <button type="button" class="avatar-btn" id="btnOpenProfileCal" aria-label="פרופיל והגדרות">
                    ${getAvatarHtml()}
                </button>
            </div>

            <div class="card stage-placeholder">
                <div class="stage-placeholder-icon">
                    <span class="icon icon-lg">${ICONS.calendar}</span>
                </div>
                <h3>לוח השנה החודשי — יגיע בשלב 3</h3>
                <p>כאן יהיה לוח השנה החודשי המרווח, מגירת פרטי יום (Bottom Sheet), סינון Spotlight לפרמיה/נל״ת והפקת דוח ה-PDF.</p>
            </div>
        </section>
    `;

    root.querySelector('#btnOpenProfileCal').addEventListener('click', () => navigateTo('profile', 'profile'));
}

function renderProfileSettingsView(root) {
    const themePref = getSavedThemePreference();
    const isOwner = Boolean(state.user && state.user.uid === OWNER_UID);
    const isLoggedIn = Boolean(state.user);

    if (state.accountTab === 'admin' && !isOwner) {
        state.accountTab = 'profile';
    }
    const activeTab = state.accountTab || 'profile';

    const statusBadge = isLoggedIn
        ? `<span class="badge badge-success"><span class="badge-dot"></span>${isTestEnvironment ? 'מחובר (סביבת טסט)' : 'מסונכרן לענן'}</span>`
        : `<span class="badge badge-muted"><span class="badge-dot"></span>מצב אורח — מקומי בלבד</span>`;

    const roleBadge = state.isInstructor
        ? `<span class="badge badge-brand">מדריך</span>`
        : '';

    let tabBodyHtml = '';

    if (activeTab === 'profile') {
        tabBodyHtml = `
            <div class="card profile-hero-card">
                <div class="profile-avatar-lg">${getAvatarHtml('icon-lg')}</div>
                <div class="profile-meta">
                    <div class="profile-name">${escapeReportHtml(getFullDisplayName())}</div>
                    ${isLoggedIn && state.user.email ? `<div class="profile-email">${escapeReportHtml(state.user.email)}</div>` : ''}
                    <div class="profile-badges">${statusBadge}${roleBadge}</div>
                </div>
            </div>

            <div class="card card-tight" style="display:flex; flex-direction:column; gap:6px;">
                <div style="font-weight:700; font-size:0.94rem;">פרטים אישיים</div>
                <div style="font-size:0.86rem; color:var(--text-muted); line-height:1.5;">
                    כאן נוסיף בהמשך פרטי תפקיד, בסיס אם (דיפו) ומידע אישי נוסף על החשבון.
                </div>
            </div>

            <div>
                ${isLoggedIn
                    ? `<button type="button" class="btn btn-danger-soft" id="btnAccountAction"><span class="icon icon-md">${ICONS.logout}</span><span>התנתקות</span></button>`
                    : `<button type="button" class="btn btn-primary" id="btnAccountAction"><span class="icon icon-md">${ICONS.login}</span><span>התחברות</span></button>`
                }
            </div>
        `;
    } else if (activeTab === 'settings') {
        tabBodyHtml = `
            <div>
                <div class="section-label">תצוגה</div>
                <div class="card">
                    <div style="margin-bottom: 10px; font-weight: 700; font-size: 0.94rem;">ערכת צבעים</div>
                    <div class="segmented" id="themeSegmented" role="radiogroup" aria-label="בחירת מצב תצוגה">
                        <button type="button" class="segmented-btn ${themePref === 'light' ? 'active' : ''}" data-theme-val="light">
                            <span class="icon icon-sm">${ICONS.sun}</span>
                            <span>בהיר</span>
                        </button>
                        <button type="button" class="segmented-btn ${themePref === 'dark' ? 'active' : ''}" data-theme-val="dark">
                            <span class="icon icon-sm">${ICONS.moon}</span>
                            <span>כהה</span>
                        </button>
                        <button type="button" class="segmented-btn ${themePref === 'system' ? 'active' : ''}" data-theme-val="system">
                            <span class="icon icon-sm">${ICONS.monitor}</span>
                            <span>אוטומטי</span>
                        </button>
                    </div>
                </div>
            </div>

            <div id="testSyncMount"></div>

            <div>
                <div class="section-label">מידע ומשפטי</div>
                <div class="card">
                    <button type="button" class="list-row" id="btnSettingsTerms">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.fileText}</span></span>
                            <div>
                                <div class="list-row-title">תקנון ופרטיות</div>
                                <div class="list-row-sub">זכויות יוצרים, אחריות ואבטחת מידע (עברית / EN)</div>
                            </div>
                        </div>
                        <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.chevronLeft}</span>
                    </button>
                </div>
            </div>

            <div class="settings-footer-meta">
                <span class="num">RailShift ${APP_VERSION_LABEL}</span>
                <span>${APP_COPYRIGHT}</span>
            </div>
        `;
    } else if (activeTab === 'admin' && isOwner) {
        tabBodyHtml = `
            <div>
                <div class="section-label">ניהול והרשאות</div>
                <div class="card">
                    <div class="toggle-row">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.graduationCap}</span></span>
                            <div>
                                <div class="list-row-title">פרמיית הדרכה</div>
                                <div class="list-row-sub">הצגת שדות הדרכה בטופס המשמרת</div>
                            </div>
                        </div>
                        <label class="toggle-switch">
                            <input type="checkbox" id="toggleOwnerInstructor" ${state.isInstructor ? 'checked' : ''}>
                            <span class="toggle-track"></span>
                        </label>
                    </div>
                    <button type="button" class="list-row" id="btnOpenAdminPanel">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.users}</span></span>
                            <div>
                                <div class="list-row-title">ניהול מערכת הרשאות</div>
                                <div class="list-row-sub">שליטה בהרשאות מדריכים (שלב 4)</div>
                            </div>
                        </div>
                        <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.chevronLeft}</span>
                    </button>
                </div>
            </div>
        `;
    }

    const headerTitles = { profile: 'פרופיל', settings: 'הגדרות', admin: 'הגדרות מנהל' };

    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header">
                <button type="button" class="icon-btn" id="btnProfileBack" aria-label="חזרה">
                    <span class="icon icon-md">${ICONS.arrowRight}</span>
                </button>
                <h1 class="subpage-title">${headerTitles[activeTab] || 'פרופיל'}</h1>
            </div>

            <div class="segmented" id="accountTopTabs" role="tablist" aria-label="אזור אישי">
                <button type="button" class="segmented-btn ${activeTab === 'profile' ? 'active' : ''}" data-acc-tab="profile" role="tab" aria-selected="${activeTab === 'profile'}">פרופיל</button>
                <button type="button" class="segmented-btn ${activeTab === 'settings' ? 'active' : ''}" data-acc-tab="settings" role="tab" aria-selected="${activeTab === 'settings'}">הגדרות</button>
                ${isOwner ? `<button type="button" class="segmented-btn ${activeTab === 'admin' ? 'active' : ''}" data-acc-tab="admin" role="tab" aria-selected="${activeTab === 'admin'}">מנהל</button>` : ''}
            </div>

            ${tabBodyHtml}
        </section>
    `;

    root.querySelector('#btnProfileBack').addEventListener('click', () => navigateTo(state.previousTab));

    root.querySelectorAll('#accountTopTabs .segmented-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.accountTab = btn.dataset.accTab;
            renderProfileSettingsView(root);
        });
    });

    const termsBtn = root.querySelector('#btnSettingsTerms');
    if (termsBtn) termsBtn.addEventListener('click', () => openTermsModal());

    root.querySelectorAll('#themeSegmented .segmented-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.themeVal;
            setThemePreference(val);
            root.querySelectorAll('#themeSegmented .segmented-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.themeVal === val);
            });
        });
    });

    const ownerToggle = root.querySelector('#toggleOwnerInstructor');
    if (ownerToggle) {
        ownerToggle.addEventListener('change', (e) => {
            state.isInstructor = e.target.checked;
            window.isUserInstructor = state.isInstructor;
            localStorage.setItem('owner_instructor_override', state.isInstructor ? 'true' : 'false');
            showToast(state.isInstructor ? 'מצב פרמיית הדרכה הופעל' : 'מצב פרמיית הדרכה כובה');
        });
    }

    const adminBtn = root.querySelector('#btnOpenAdminPanel');
    if (adminBtn) {
        adminBtn.addEventListener('click', () => showToast('פאנל ניהול ההרשאות ייבנה בשלב 4'));
    }

    const accActionBtn = root.querySelector('#btnAccountAction');
    if (accActionBtn) {
        accActionBtn.addEventListener('click', async () => {
            if (isLoggedIn) {
                try {
                    localStorage.removeItem(GUEST_MODE_KEY);
                    state.isGuest = false;
                    await signOutUser();
                    showToast('התנתקת מהחשבון');
                } catch (e) {
                    console.error(e);
                    showToast('שגיאה בהתנתקות');
                }
            } else {
                localStorage.removeItem(GUEST_MODE_KEY);
                state.isGuest = false;
                showAuthOnly();
            }
        });
    }

    if (activeTab === 'settings' && typeof window.mountTestSyncCard === 'function') {
        window.mountTestSyncCard();
    }
}

function renderAppShell() {
    const authContainer = document.getElementById('authRoot');
    const shell = document.getElementById('appShell');
    const main = document.getElementById('appMain');
    const tabBar = document.getElementById('bottomTabBar');

    authContainer.classList.add('hidden');
    authContainer.innerHTML = '';
    shell.classList.remove('hidden');

    const isSubpage = state.currentView === 'profile';
    shell.classList.toggle('subpage-mode', isSubpage);
    tabBar.classList.toggle('hidden', isSubpage);

    if (state.currentView === 'home') renderHomeView(main);
    else if (state.currentView === 'calendar') renderCalendarView(main);
    else if (state.currentView === 'profile') renderProfileSettingsView(main);

    document.querySelectorAll('.tab-item').forEach(item => {
        item.classList.toggle('active', item.dataset.tab === state.currentView);
    });
}

function showAuthOnly() {
    const authContainer = document.getElementById('authRoot');
    const shell = document.getElementById('appShell');

    shell.classList.add('hidden');
    authContainer.classList.remove('hidden');
    authContainer.scrollTop = 0;
    window.scrollTo(0, 0);

    renderAuthScreen(authContainer, {
        onGuestContinue: () => {
            state.isGuest = true;
            localStorage.setItem(GUEST_MODE_KEY, 'true');
            saveLocalShifts(loadLocalShifts());
            state.currentView = 'home';
            renderAppShell();
            showToast('נכנסת במצב אורח — המשמרות נשמרות במכשיר');
        }
    });
}

function initTabBar() {
    document.querySelectorAll('.tab-item').forEach(btn => {
        btn.addEventListener('click', () => navigateTo(btn.dataset.tab));
    });
    const addBtn = document.getElementById('btnTabAdd');
    if (addBtn) {
        addBtn.addEventListener('click', () => showToast('טופס הוספת משמרת החדש ייבנה בשלב 4'));
    }
}

function initDynamicFavicon() {
    try {
        const svgStr = getRailShiftLogoSvg('ico');
        const blob = new Blob([svgStr], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = 512;
            canvas.getContext('2d').drawImage(img, 0, 0, 512, 512);
            const pngUrl = canvas.toDataURL('image/png');
            const touchIcon = document.getElementById('dynamic-touch-icon');
            const favIcon = document.getElementById('dynamic-favicon');
            if (touchIcon) touchIcon.href = pngUrl;
            if (favIcon) favIcon.href = pngUrl;
            URL.revokeObjectURL(url);
        };
        img.src = url;
    } catch { /* noop */ }
}

function bootstrap() {
    initThemeListener();
    initDynamicFavicon();
    initTabBar();

    // Inject brand logo inside splash screen immediately
    const splashLogo = document.getElementById('splashLogo');
    if (splashLogo) splashLogo.innerHTML = getRailShiftLogoSvg('splash');

    // Register Service Worker
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // Safety timeout in case offline Firebase Auth check takes too long
    const splashFallbackTimer = setTimeout(() => {
        if (!state.initialized) {
            state.initialized = true;
            if (state.isGuest) {
                saveLocalShifts(loadLocalShifts());
                renderAppShell();
            } else {
                showAuthOnly();
            }
            hideSplash();
        }
    }, 3500);

    observeAuth(async (user) => {
        clearTimeout(splashFallbackTimer);
        state.user = user;
        window.currentUser = user;

        if (user) {
            state.isGuest = false;
            localStorage.removeItem(GUEST_MODE_KEY);
            state.isInstructor = await checkInstructorPermission(user.uid);
            window.isUserInstructor = state.isInstructor;
            await syncUserData(user);
            recordAppUser(user);
            state.initialized = true;
            if (state.currentView !== 'profile') state.currentView = 'home';
            renderAppShell();
            hideSplash();
        } else {
            state.isInstructor = false;
            window.isUserInstructor = false;
            state.initialized = true;
            if (state.isGuest) {
                saveLocalShifts(loadLocalShifts());
                renderAppShell();
            } else {
                showAuthOnly();
            }
            hideSplash();
        }
    });
}

bootstrap();
