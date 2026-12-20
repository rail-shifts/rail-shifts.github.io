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
    waitForAuthReady,
    observeAuth,
    signOutUser,
    checkInstructorPermission,
    recordAppUser,
    fetchCloudShifts,
    replaceCloudShifts,
    saveShiftToCloud,
    deleteShiftFromCloud
} from './firebase.js';
import { renderAuthScreen } from './views/auth.js';
import { resolveSyncConflictsUI } from './views/conflictModal.js';
import { renderHomeView as mountHomeDashboard, stopHomeClock } from './views/home.js';
import { renderCalendarView as mountCalendarView } from './views/calendar.js';
import { openShiftModal } from './views/shiftModal.js';
import { renderAdminView } from './views/admin.js';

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
    accountTab: 'profile', // 'profile' | 'settings' | 'admin'
    calendar: {
        monthKey: '',
        filterOpen: false,
        filterKey: 'all',
        query: '',
        pendingOpenDate: null
    }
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

async function upsertShift(shiftObj, isNew = false) {
    const next = [...state.shifts];
    const idx = next.findIndex(s => String(s.id) === String(shiftObj.id));
    if (idx !== -1 && !isNew) {
        next[idx] = shiftObj;
    } else {
        next.unshift(shiftObj);
    }
    saveLocalShifts(next);
    if (shiftObj.date) {
        state.calendar.monthKey = shiftObj.date.substring(0, 7);
    }
    if (state.user) {
        try { await saveShiftToCloud(state.user.uid, shiftObj); } catch (e) { console.warn('[Sync] save error:', e); }
    }
    if (state.currentView === 'home' || state.currentView === 'calendar') renderAppShell();
}

async function removeShiftById(shiftId) {
    const next = state.shifts.filter(s => String(s.id) !== String(shiftId));
    saveLocalShifts(next);
    if (state.user) {
        try { await deleteShiftFromCloud(state.user.uid, shiftId); } catch (e) { console.warn('[Sync] delete error:', e); }
    }
    if (state.currentView === 'home') renderAppShell();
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
    mountHomeDashboard(root, {
        shifts: state.shifts,
        getShifts: () => state.shifts,
        greeting: getTimeGreeting(),
        displayName: getDisplayName(),
        avatarHtml: getAvatarHtml(),
        onOpenProfile: () => navigateTo('profile', 'profile'),
        onOpenCalendar: () => navigateTo('calendar'),
        onOpenDate: (ymd) => {
            state.calendar.monthKey = ymd.substring(0, 7);
            state.calendar.pendingOpenDate = ymd;
            navigateTo('calendar');
        },
        onSaveShift: upsertShift,
        onDeleteShift: removeShiftById,
        onNotify: showToast
    });
}

function openShiftForm(shiftId = null, prefillDate = '') {
    const existing = shiftId ? state.shifts.find(s => String(s.id) === String(shiftId)) : null;
    openShiftModal({
        shift: existing,
        prefillDate,
        isInstructor: state.isInstructor,
        onSave: upsertShift,
        onNotify: showToast
    });
}

function renderCalendarView(root) {
    mountCalendarView(root, {
        calState: state.calendar,
        getShifts: () => state.shifts,
        onOpenAddShift: (ymd) => openShiftForm(null, ymd),
        onEditShift: (id) => openShiftForm(id, ''),
        onDeleteShift: removeShiftById,
        onNotify: showToast
    });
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
                                <div class="list-row-sub">צפייה במשתמשים ושליטה בהרשאות מדריכים</div>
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
        adminBtn.addEventListener('click', () => navigateTo('admin'));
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
    stopHomeClock();
    const authContainer = document.getElementById('authRoot');
    const shell = document.getElementById('appShell');
    const main = document.getElementById('appMain');
    const tabBar = document.getElementById('bottomTabBar');

    authContainer.classList.add('hidden');
    authContainer.innerHTML = '';
    shell.classList.remove('hidden');

    const isSubpage = state.currentView === 'profile' || state.currentView === 'admin';
    shell.classList.toggle('subpage-mode', isSubpage);
    shell.classList.toggle('calendar-mode', state.currentView === 'calendar');
    tabBar.classList.toggle('hidden', isSubpage);

    if (state.currentView === 'home') renderHomeView(main);
    else if (state.currentView === 'calendar') renderCalendarView(main);
    else if (state.currentView === 'profile') renderProfileSettingsView(main);
    else if (state.currentView === 'admin') {
        renderAdminView(main, {
            onBack: () => navigateTo('profile', 'admin'),
            onNotify: showToast
        });
    }

    document.querySelectorAll('.tab-item').forEach(item => {
        item.classList.toggle('active', item.dataset.tab === state.currentView);
    });
}

function showAuthOnly() {
    stopHomeClock();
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
        addBtn.addEventListener('click', () => openShiftForm(null, ''));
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

function preloadImageWithTimeout(url, timeoutMs = 1500) {
    if (!url) return Promise.resolve();
    return new Promise(resolve => {
        const timer = setTimeout(resolve, timeoutMs);
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.onload = () => { clearTimeout(timer); resolve(); };
        img.onerror = () => { clearTimeout(timer); resolve(); };
        img.src = url;
    });
}

function waitForInitialReady(photoURL) {
    const fontsReady = (document.fonts && document.fonts.ready)
        ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))])
        : Promise.resolve();
    return Promise.all([fontsReady, preloadImageWithTimeout(photoURL, 1500)]);
}

function hideSplashAfterPaint() {
    requestAnimationFrame(() => {
        requestAnimationFrame(() => hideSplash());
    });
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
    const splashFallbackTimer = setTimeout(async () => {
        if (!state.initialized) {
            state.initialized = true;
            await waitForInitialReady('');
            if (state.isGuest) {
                saveLocalShifts(loadLocalShifts());
                renderAppShell();
            } else {
                showAuthOnly();
            }
            hideSplashAfterPaint();
        }
    }, 6000);

    // Wait for Firebase Auth localStorage/IndexedDB persistence to fully settle before observing
    waitForAuthReady().finally(() => {
        observeAuth(async (user) => {
            clearTimeout(splashFallbackTimer);
            state.user = user;
            window.currentUser = user;

            if (user) {
                state.isGuest = false;
                localStorage.removeItem(GUEST_MODE_KEY);
                const [isInst] = await Promise.all([
                    checkInstructorPermission(user.uid),
                    syncUserData(user),
                    waitForInitialReady(user.photoURL || '')
                ]);
                state.isInstructor = isInst;
                window.isUserInstructor = isInst;
                recordAppUser(user);
                state.initialized = true;
                if (state.currentView !== 'profile' && state.currentView !== 'admin') state.currentView = 'home';
                renderAppShell();
                hideSplashAfterPaint();
            } else {
                state.isInstructor = false;
                window.isUserInstructor = false;
                await waitForInitialReady('');
                state.initialized = true;
                if (state.isGuest) {
                    saveLocalShifts(loadLocalShifts());
                    renderAppShell();
                } else {
                    showAuthOnly();
                }
                hideSplashAfterPaint();
            }
        });
    });
}

bootstrap();
