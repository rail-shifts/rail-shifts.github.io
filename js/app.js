// RailShift v2 — Main Application Entrypoint (Stage 1: Splash, Auth, Theme, App Shell & Profile/Settings)
import { APP_VERSION_LABEL, APP_COPYRIGHT } from './version.js';
import { initThemeListener, getSavedThemePreference, setThemePreference } from './theme.js';
import { isSoundEnabled, setSoundEnabled, playSound } from './sound.js';
import { ICONS } from './icons.js';
import { openTermsModal } from './terms.js';
import { showDialog, attachSheetSwipeToClose } from './dialog.js';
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
    flushPendingCloudWrites,
    sendVerificationEmail,
    reloadAuthUser,
    checkInstructorPermission,
    recordAppUser,
    fetchUserProfile,
    saveUserProfile,
    fetchCloudShifts,
    replaceCloudShifts,
    saveShiftToCloud,
    deleteShiftFromCloud,
    registerPushToken,
    saveUserNotificationSettings
} from './firebase.js';
import { renderAuthScreen } from './views/auth.js';
import { resolveSyncConflictsUI } from './views/conflictModal.js';
import { renderHomeView as mountHomeDashboard, stopHomeClock } from './views/home.js';
import { renderCalendarView as mountCalendarView } from './views/calendar.js';
import { openShiftModal } from './views/shiftModal.js';
import { renderAdminView } from './views/admin.js';
import { isAdminLockEnabled, isAdminSettingsLockEnabled, requestAdminUnlock } from './views/adminLock.js';
import { openAvatarPickerModal, openAvatarLightbox, resolveAvatarSrc } from './views/avatarModal.js';

const GUEST_MODE_KEY = 'railshift_guest_mode';
const SHIFTS_STORAGE_KEY = 'railway_shifts';
const LAST_USER_KEY = 'railway_last_user';
const CACHED_USER_KEY = 'railshift_cached_user_v1';
const NOTIF_PREFS_KEY = 'railshift_notif_prefs';
const VERIFY_BANNER_DISMISSED_KEY = 'railshift_verify_banner_dismissed_until';
const HOME_STATIONS = ['אשדוד', 'דימונה', 'חיפה'];

function loadCachedUser() {
    try {
        const raw = localStorage.getItem(CACHED_USER_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.uid) return null;
        return {
            uid: String(parsed.uid),
            email: typeof parsed.email === 'string' ? parsed.email : '',
            displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
            photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : '',
            emailVerified: Boolean(parsed.emailVerified),
            isCachedSession: true
        };
    } catch (_) {
        return null;
    }
}

function saveCachedUser(user) {
    if (!user || !user.uid) return;
    try {
        localStorage.setItem(CACHED_USER_KEY, JSON.stringify({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || '',
            photoURL: user.photoURL || '',
            emailVerified: Boolean(user.emailVerified)
        }));
    } catch (_) {}
}

function clearCachedUser() {
    try {
        localStorage.removeItem(CACHED_USER_KEY);
    } catch (_) {}
}

function isVerifyBannerDismissed() {
    try {
        return Number(localStorage.getItem(VERIFY_BANNER_DISMISSED_KEY) || 0) > Date.now();
    } catch (_) {
        return false;
    }
}

function dismissVerifyBanner24h() {
    try {
        localStorage.setItem(VERIFY_BANNER_DISMISSED_KEY, String(Date.now() + 24 * 60 * 60 * 1000));
    } catch (_) {}
}

function clearVerifyBannerDismiss() {
    try {
        localStorage.removeItem(VERIFY_BANNER_DISMISSED_KEY);
    } catch (_) {}
}

function getProfileStorageKey(uid) {
    return `railshift_profile_${uid}`;
}

function loadLocalProfile(uid) {
    if (!uid) return { customName: '', role: '', homeStation: '', avatarType: 'google', avatarValue: '' };
    try {
        const parsed = JSON.parse(localStorage.getItem(getProfileStorageKey(uid)) || '{}');
        return {
            customName: typeof parsed.customName === 'string' ? parsed.customName : '',
            role: typeof parsed.role === 'string' ? parsed.role : '',
            homeStation: typeof parsed.homeStation === 'string' ? parsed.homeStation : '',
            avatarType: typeof parsed.avatarType === 'string' ? parsed.avatarType : 'google',
            avatarValue: typeof parsed.avatarValue === 'string' ? parsed.avatarValue : ''
        };
    } catch {
        return { customName: '', role: '', homeStation: '', avatarType: 'google', avatarValue: '' };
    }
}

function saveLocalProfile(uid, profile) {
    if (!uid) return;
    localStorage.setItem(getProfileStorageKey(uid), JSON.stringify({
        customName: (profile.customName || '').trim(),
        role: (profile.role || '').trim(),
        homeStation: (profile.homeStation || '').trim(),
        avatarType: typeof profile.avatarType === 'string' ? profile.avatarType : 'google',
        avatarValue: typeof profile.avatarValue === 'string' ? profile.avatarValue : ''
    }));
}

const DAY_LABELS_HE = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function normalizeHilanReminder(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const days = Array.isArray(src.days)
        ? [...new Set(src.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b)
        : [5];
    const validTime = typeof src.time === 'string' && /^\d{2}:(00|30)$/.test(src.time) ? src.time : '11:00';
    return {
        enabled: src.enabled !== false,
        days: days.length > 0 ? days : [5],
        time: validTime
    };
}

function formatHilanSummary(hilan) {
    if (!hilan || !hilan.enabled) return 'כבוי';
    const days = hilan.days && hilan.days.length ? hilan.days : [5];
    if (days.length === 7) return `כל יום · ${hilan.time}`;
    if (days.length === 1) return `יום ${DAY_LABELS_HE[days[0]]} · ${hilan.time}`;
    return `ימי ${days.map(d => DAY_LABELS_HE[d]).join(', ')} · ${hilan.time}`;
}

function loadNotifPrefs() {
    try {
        const parsed = JSON.parse(localStorage.getItem(NOTIF_PREFS_KEY) || '{}');
        return {
            enabled: Boolean(parsed.enabled),
            fcmToken: typeof parsed.fcmToken === 'string' ? parsed.fcmToken : '',
            hilanReminder: normalizeHilanReminder(parsed.hilanReminder),
            openShiftReminder: parsed.openShiftReminder !== false,
            naltReminder: parsed.naltReminder !== false
        };
    } catch {
        return {
            enabled: false,
            fcmToken: '',
            hilanReminder: { enabled: true, days: [5], time: '11:00' },
            openShiftReminder: true,
            naltReminder: true
        };
    }
}

function saveNotifPrefs(prefs) {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
}

async function syncNotifPrefsToCloud(prefs) {
    if (!state.user || !state.user.uid) return;
    try {
        await saveUserNotificationSettings(state.user.uid, {
            enabled: Boolean(prefs.enabled),
            fcmToken: prefs.fcmToken || '',
            hilanReminder: prefs.hilanReminder
        });
    } catch (e) {
        console.warn('[Notifications] Cloud sync failed:', e);
    }
}

const state = {
    initialized: false,
    connectionStatus: (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'offline' : 'connecting',
    user: null,
    isGuest: localStorage.getItem(GUEST_MODE_KEY) === 'true',
    isInstructor: false,
    ownerVerifyPreview: localStorage.getItem('owner_verify_preview') === 'true',
    profile: { customName: '', role: '', homeStation: '', avatarType: 'google', avatarValue: '' },
    shifts: [],
    currentView: 'home', // 'home' | 'calendar' | 'profile'
    previousTab: 'home',
    accountTab: 'profile', // 'profile' | 'settings' | 'admin'
    profileEditMode: false,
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
window.showAppDialog = showDialog;
window.onTestSyncCompleted = (syncedShifts) => {
    saveLocalShifts(Array.isArray(syncedShifts) ? syncedShifts : loadLocalShifts());
    if (state.currentView === 'home' || state.currentView === 'calendar') renderAppShell();
};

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

function clearLocalUserSessionData() {
    saveLocalShifts([]);
    try {
        localStorage.removeItem(LAST_USER_KEY);
    } catch (_) {}
    state.calendar.pendingOpenDate = null;
    state.calendar.filterKey = 'all';
    state.calendar.query = '';
}

async function upsertShift(shiftObj, isNew = false) {
    const stampedShift = { ...shiftObj, updatedAt: Date.now() };
    const next = [...state.shifts];
    const idx = next.findIndex(s => String(s.id) === String(stampedShift.id));
    if (idx !== -1 && !isNew) {
        next[idx] = stampedShift;
    } else {
        next.unshift(stampedShift);
    }
    saveLocalShifts(next);
    if (stampedShift.date) {
        state.calendar.monthKey = stampedShift.date.substring(0, 7);
    }
    if (state.user) {
        try { await saveShiftToCloud(state.user.uid, stampedShift); } catch (e) { console.warn('[Sync] save error:', e); }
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

function getDefaultAccountName(user) {
    if (!user) return 'אורח';
    if (user.displayName && user.displayName.trim()) return user.displayName.trim();
    if (user.email) return user.email.split('@')[0];
    return 'משתמש';
}

function getFullDisplayName() {
    if (!state.user) return 'אורח';
    const custom = (state.profile && state.profile.customName || '').trim();
    return custom || getDefaultAccountName(state.user);
}

function getDisplayName() {
    if (!state.user) return 'אורח';
    const full = getFullDisplayName();
    return full.split(/\s+/)[0] || full;
}

function getAccountTypeLabel() {
    if (!state.user) return 'אורח';
    if (state.user.uid === OWNER_UID) return 'בעלים';
    if (state.isInstructor) return 'מדריך';
    return 'משתמש רגיל';
}

function getAvatarHtml(sizeClass = '') {
    const src = resolveAvatarSrc(state.user, state.profile);
    if (src) {
        return `<img src="${escapeReportHtml(src)}" alt="" decoding="sync" referrerpolicy="no-referrer">`;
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
    const initialLocal = loadLocalShifts();

    if (isTestEnvironment) {
        saveLocalShifts(initialLocal);
        return false;
    }

    try {
        const cloudShifts = await fetchCloudShifts(user.uid);
        // Re-read local shifts AFTER cloud fetch so offline check-in/out actions made during startup are never overwritten
        const freshLocal = loadLocalShifts();
        const beforeSig = JSON.stringify(freshLocal);
        const lastUser = localStorage.getItem(LAST_USER_KEY);
        const isSameUser = lastUser === user.uid;

        if (isSameUser) {
            const { mergedShifts, extraLocalShifts } = mergeCloudAndLocalShifts(cloudShifts, freshLocal);
            for (const s of extraLocalShifts) {
                try { await saveShiftToCloud(user.uid, s); } catch { /* noop */ }
            }
            const nextShifts = mergedShifts.length > 0 ? mergedShifts : freshLocal;
            saveLocalShifts(nextShifts);
            localStorage.setItem(LAST_USER_KEY, user.uid);
            return JSON.stringify(state.shifts) !== beforeSig;
        }

        const analysis = analyzeSyncConflicts(cloudShifts, freshLocal);
        if (analysis.type === 'identical' || analysis.type === 'cloud_only') {
            saveLocalShifts(cloudShifts);
            localStorage.setItem(LAST_USER_KEY, user.uid);
            return JSON.stringify(state.shifts) !== beforeSig;
        }

        // Hide splash before showing interactive conflict modal
        hideSplash();
        const { finalShifts, shouldUpdateCloud } = await resolveSyncConflictsUI(analysis, cloudShifts, freshLocal);
        saveLocalShifts(finalShifts);
        localStorage.setItem(LAST_USER_KEY, user.uid);
        if (shouldUpdateCloud) {
            await replaceCloudShifts(user.uid, finalShifts, cloudShifts.map(s => s.id));
        }
        return JSON.stringify(state.shifts) !== beforeSig;
    } catch (e) {
        console.warn('[Sync] Falling back to local shifts:', e);
        return false;
    }
}

function navigateTo(view, accountTab = null) {
    if (view === 'home' || view === 'calendar') {
        state.previousTab = view;
    }
    if (view !== 'profile' || (accountTab && accountTab !== 'profile')) {
        state.profileEditMode = false;
    }
    if (view === 'profile' && accountTab) {
        state.accountTab = accountTab;
    }
    state.currentView = view;
    renderAppShell();
    const scroller = document.getElementById('appScrollArea');
    if (scroller) scroller.scrollTop = 0;
}

function getConnectionBadgeMeta(status) {
    if (status === 'offline') {
        return { cls: 'badge-muted', pulsing: false, text: 'אופליין' };
    }
    if (status === 'connecting') {
        return { cls: 'badge-warning', pulsing: true, text: 'מתחבר...' };
    }
    return {
        cls: 'badge-success',
        pulsing: false,
        text: isTestEnvironment ? 'מחובר (סביבת טסט)' : 'מחובר'
    };
}

function updateConnectionIndicators() {
    const status = state.connectionStatus;
    const homeDot = document.getElementById('homeConnDot');
    if (homeDot) {
        homeDot.className = `avatar-status-dot is-${status}`;
    }
    const profileBadge = document.getElementById('profileConnBadge');
    if (profileBadge && state.user) {
        const meta = getConnectionBadgeMeta(status);
        profileBadge.className = `badge ${meta.cls}`;
        profileBadge.innerHTML = `<span class="badge-dot ${meta.pulsing ? 'is-pulsing' : ''}"></span>${meta.text}`;
    }
}

function setConnectionStatus(nextStatus) {
    const resolved = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'offline' : nextStatus;
    if (state.connectionStatus === resolved) return;
    state.connectionStatus = resolved;
    updateConnectionIndicators();
}

function renderHomeView(root) {
    mountHomeDashboard(root, {
        shifts: state.shifts,
        getShifts: () => state.shifts,
        greeting: getTimeGreeting(),
        displayName: getDisplayName(),
        avatarHtml: getAvatarHtml(),
        isLoggedIn: Boolean(state.user),
        connectionStatus: state.connectionStatus,
        onOpenProfile: () => navigateTo('profile', 'profile'),
        onOpenCalendar: () => navigateTo('calendar'),
        onOpenDate: (ymd) => {
            state.calendar.monthKey = ymd.substring(0, 7);
            state.calendar.pendingOpenDate = ymd;
            navigateTo('calendar');
        },
        onSaveShift: upsertShift,
        onEditShift: (id) => openShiftForm(id, ''),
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
        isInstructor: state.isInstructor,
        getShifts: () => state.shifts,
        onOpenAddShift: (ymd) => openShiftForm(null, ymd),
        onEditShift: (id) => openShiftForm(id, ''),
        onDeleteShift: removeShiftById,
        onNotify: showToast
    });
}

let verifyCooldownUntil = 0;
let verifyCountdownInterval = null;

function clearVerifyCountdown() {
    if (verifyCountdownInterval) {
        clearInterval(verifyCountdownInterval);
        verifyCountdownInterval = null;
    }
}

function openAvatarPickerForCurrentUser(root) {
    openAvatarPickerModal({
        user: state.user,
        profile: state.profile,
        displayName: getFullDisplayName(),
        onNotify: showToast,
        onRequestLogin: () => {
            localStorage.removeItem(GUEST_MODE_KEY);
            state.isGuest = false;
            showAuthOnly();
        },
        onSave: async ({ avatarType, avatarValue }) => {
            if (!state.user) return;
            const nextProfile = {
                ...state.profile,
                avatarType,
                avatarValue
            };
            state.profile = nextProfile;
            saveLocalProfile(state.user.uid, nextProfile);
            renderProfileSettingsView(root);
            showToast('תמונת הפרופיל עודכנה');
            try {
                await saveUserProfile(state.user.uid, nextProfile);
            } catch (err) {
                console.warn('[Profile] Cloud avatar save error:', err);
            }
        }
    });
}

function renderProfileSettingsView(root) {
    const themePref = getSavedThemePreference();
    const isOwner = Boolean(state.user && state.user.uid === OWNER_UID);
    const isLoggedIn = Boolean(state.user);

    if (state.accountTab !== 'settings') {
        state.accountTab = 'profile';
    }
    const activeTab = state.accountTab;
    if (activeTab !== 'profile' || !isLoggedIn) {
        state.profileEditMode = false;
    }
    const isEditing = Boolean(state.profileEditMode && isLoggedIn && activeTab === 'profile');

    const connMeta = getConnectionBadgeMeta(state.connectionStatus);
    const statusBadge = isLoggedIn
        ? `<span class="badge ${connMeta.cls}" id="profileConnBadge"><span class="badge-dot ${connMeta.pulsing ? 'is-pulsing' : ''}"></span>${connMeta.text}</span>`
        : `<span class="badge badge-muted"><span class="badge-dot"></span>אורח — ללא גיבוי ענן</span>`;

    const accountTypeLabel = getAccountTypeLabel();
    const roleBadge = (isLoggedIn && (isOwner || state.isInstructor))
        ? `<span class="badge badge-brand">${escapeReportHtml(accountTypeLabel)}</span>`
        : '';

    let tabBodyHtml = '';
    let buildProfileFormRowsHtml = null;
    let buildProfileActionBtnHtml = null;
    const isVerifyDemo = Boolean(isOwner && state.ownerVerifyPreview && isLoggedIn && state.user.emailVerified);
    const needsEmailVerify = Boolean(isLoggedIn && (!state.user.emailVerified || isVerifyDemo));
    const showFloatingVerifyBanner = Boolean(needsEmailVerify && !isVerifyBannerDismissed());

    if (activeTab === 'profile') {
        const displayFullName = getFullDisplayName();
        const displayEmail = isLoggedIn && state.user.email ? state.user.email : '';
        const displayRole = isLoggedIn ? (state.profile.role || '').trim() : '';
        const displayStation = isLoggedIn ? (state.profile.homeStation || '').trim() : '';
        const defaultName = getDefaultAccountName(state.user);

        const stationOptions = [
            `<option value="" ${!displayStation ? 'selected' : ''}></option>`,
            ...HOME_STATIONS.map(st => `<option value="${st}" ${displayStation === st ? 'selected' : ''}>${st}</option>`)
        ].join('');

        const verifyBannerHtml = showFloatingVerifyBanner ? `
            <div class="verify-floating-banner" id="profileVerifyBanner" role="button" tabindex="0" aria-label="לחץ לאימות המייל">
                <span class="verify-floating-icon"><span class="icon icon-sm">${ICONS.mail}</span></span>
                <div class="verify-floating-text">
                    <div class="verify-floating-title">לחץ לאימות המייל</div>
                    <div class="verify-floating-sub">נדרש לשחזור סיסמה בעתיד</div>
                </div>
                <button type="button" class="verify-floating-close" id="btnDismissVerifyBanner" aria-label="סגירה">
                    <span class="icon icon-sm">${ICONS.x}</span>
                </button>
            </div>
        ` : '';

        buildProfileFormRowsHtml = (editing) => `
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">שם מלא</span>
                            ${editing
                                ? `<input type="text" id="epFullName" class="profile-inline-input" placeholder="${escapeReportHtml(defaultName)}" value="${escapeReportHtml(displayFullName)}">`
                                : `<span class="profile-detail-value">${escapeReportHtml(displayFullName)}</span>`
                            }
                        </div>
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">אימייל</span>
                            ${needsEmailVerify ? `<button type="button" class="verify-status-pill" id="btnVerifyEmailPill">טרם אומת</button>` : ''}
                            <span class="profile-detail-value ${displayEmail ? 'is-ltr' : 'is-muted'} ${editing ? 'is-locked' : ''}">
                                <span>${escapeReportHtml(displayEmail || 'לא מחובר')}</span>
                            </span>
                        </div>
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">תפקיד</span>
                            ${editing
                                ? `<input type="text" id="epRole" class="profile-inline-input" value="${escapeReportHtml(displayRole)}">`
                                : `<span class="profile-detail-value ${displayRole ? '' : 'is-muted'}">${escapeReportHtml(displayRole || '—')}</span>`
                            }
                        </div>
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">תחנת אם</span>
                            ${editing
                                ? `<select id="epStation" class="profile-inline-select">${stationOptions}</select>`
                                : `<span class="profile-detail-value ${displayStation ? '' : 'is-muted'}">${escapeReportHtml(displayStation || '—')}</span>`
                            }
                        </div>
        `;

        buildProfileActionBtnHtml = (editing) => (
            editing
                ? `<button type="submit" form="inlineProfileForm" class="btn btn-primary" id="btnSaveInlineProfile" disabled>שמור פרטים</button>`
                : (isLoggedIn
                    ? `<button type="button" class="btn btn-danger-soft" id="btnAccountAction"><span class="icon icon-md">${ICONS.logout}</span><span>התנתקות</span></button>`
                    : `<button type="button" class="btn btn-primary" id="btnAccountAction"><span class="icon icon-md">${ICONS.login}</span><span>התחברות</span></button>`
                )
        );

        const profileDetailsHtml = isLoggedIn ? `
                <div class="profile-details-section">
                    <div class="profile-card-head">
                        <div class="profile-card-title">פרטים אישיים</div>
                    </div>

                    <form id="inlineProfileForm" class="profile-detail-list" novalidate>
                        ${buildProfileFormRowsHtml(isEditing)}
                    </form>
                </div>
        ` : `
                <div class="profile-details-section">
                    <div class="profile-card-head">
                        <div class="profile-card-title">יתרונות התחברות לחשבון</div>
                    </div>
                    <div class="guest-benefits-list">
                        <div class="guest-benefit-item">
                            <span class="guest-benefit-ico"><span class="icon icon-sm">${ICONS.shield}</span></span>
                            <div class="guest-benefit-text">
                                <div class="guest-benefit-title">גיבוי וסנכרון ענן</div>
                                <div class="guest-benefit-sub">כל הנתונים שלך נשמרים אוטומטית ומגובים בבטחה</div>
                            </div>
                        </div>
                        <div class="guest-benefit-item">
                            <span class="guest-benefit-ico"><span class="icon icon-sm">${ICONS.user}</span></span>
                            <div class="guest-benefit-text">
                                <div class="guest-benefit-title">פרופיל אישי</div>
                                <div class="guest-benefit-sub">התאמה אישית של פרטי החשבון וההגדרות שלך</div>
                            </div>
                        </div>
                        <div class="guest-benefit-item">
                            <span class="guest-benefit-ico"><span class="icon icon-sm">${ICONS.monitor}</span></span>
                            <div class="guest-benefit-text">
                                <div class="guest-benefit-title">גישה מכל מכשיר</div>
                                <div class="guest-benefit-sub">המידע שלך זמין ומעודכן בכל זמן, בטלפון ובמחשב</div>
                            </div>
                        </div>
                    </div>
                </div>
        `;

        tabBodyHtml = `
            ${verifyBannerHtml}

            <div class="card profile-unified-card">
                ${isLoggedIn ? `
                <button type="button" class="profile-edit-icon-btn profile-card-corner-edit ${isEditing ? 'is-cancel' : ''}" id="btnEditProfile" aria-label="${isEditing ? 'ביטול עריכה' : 'עריכת פרופיל'}">
                    <span class="icon icon-md">${isEditing ? ICONS.x : ICONS.edit}</span>
                </button>
                ` : ''}

                <div class="profile-center-hero">
                    <button type="button" class="profile-avatar-btn" id="btnProfileAvatar" aria-label="${isEditing ? 'שינוי תמונת פרופיל' : 'צפייה בתמונת פרופיל'}">
                        <span class="profile-avatar-xl">${getAvatarHtml('icon-lg')}</span>
                        ${isLoggedIn ? `<span class="profile-avatar-badge ${isEditing ? '' : 'is-hidden'}" id="profileAvatarCamBadge" aria-hidden="true"><span class="icon icon-sm">${ICONS.camera}</span></span>` : ''}
                    </button>
                    <div class="profile-badges-center">${statusBadge}${roleBadge}</div>
                </div>

                ${profileDetailsHtml}
            </div>

            <div id="profileActionWrap">
                ${buildProfileActionBtnHtml(isEditing)}
            </div>
        `;
    } else if (activeTab === 'settings') {
        const notifPrefs = loadNotifPrefs();
        const soundEnabled = isSoundEnabled();
        tabBodyHtml = `
            <div>
                <div class="section-label">תצוגה ותפעול</div>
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
                    <div class="toggle-row admin-divider-row" style="margin-top: 14px; padding-bottom: 2px;">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.volume}</span></span>
                            <div>
                                <div class="list-row-title">צלילי ממשק</div>
                                <div class="list-row-sub">צלילים עדינים בכניסה, יציאה ושמירת משמרת</div>
                            </div>
                        </div>
                        <label class="toggle-switch">
                            <input type="checkbox" id="toggleUiSounds" ${soundEnabled ? 'checked' : ''}>
                            <span class="toggle-track"></span>
                        </label>
                    </div>
                </div>
            </div>

            <div>
                <div class="section-label-row">
                    <div class="section-label">התראות</div>
                </div>
                <div class="card">
                    <div class="toggle-row" style="padding-top: 2px;">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.bell}</span></span>
                            <div>
                                <div class="list-row-title">הפעלת התראות</div>
                                <div class="list-row-sub">קבלת תזכורות לטלפון גם כשהאפליקציה סגורה</div>
                            </div>
                        </div>
                        <label class="toggle-switch">
                            <input type="checkbox" id="toggleNotifMaster" ${notifPrefs.enabled ? 'checked' : ''}>
                            <span class="toggle-track"></span>
                        </label>
                    </div>
                    <div class="notif-sub-rows ${notifPrefs.enabled ? '' : 'is-disabled'}" id="notifSubRows">
                        <div class="toggle-row notif-nav-row" id="rowHilanReminder" role="button" tabindex="0">
                            <div class="list-row-main">
                                <div>
                                    <div class="list-row-title">תזכורת למילוי חילן</div>
                                    <div class="list-row-sub notif-nav-sub ${notifPrefs.hilanReminder.enabled ? 'is-active' : ''}" id="hilanSummarySub">${escapeReportHtml(formatHilanSummary(notifPrefs.hilanReminder))}</div>
                                </div>
                            </div>
                            <label class="toggle-switch" data-stop-nav="true">
                                <input type="checkbox" id="toggleNotifHilan" ${notifPrefs.hilanReminder.enabled ? 'checked' : ''} ${notifPrefs.enabled ? '' : 'disabled'}>
                                <span class="toggle-track"></span>
                            </label>
                        </div>
                        <div class="toggle-row">
                            <div class="list-row-main">
                                <div>
                                    <div class="list-row-title">משמרת שנשכחה פתוחה <span class="mini-chip">בקרוב</span></div>
                                    <div class="list-row-sub">תזכורת כשעבר זמן המשמרת ועדיין לא יצאת</div>
                                </div>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="toggleNotifOpenShift" ${notifPrefs.openShiftReminder ? 'checked' : ''} ${notifPrefs.enabled ? '' : 'disabled'}>
                                <span class="toggle-track"></span>
                            </label>
                        </div>
                        <div class="toggle-row" style="padding-bottom: 4px;">
                            <div class="list-row-main">
                                <div>
                                    <div class="list-row-title">זיהוי ותזכורת נל״ת <span class="mini-chip">בקרוב</span></div>
                                    <div class="list-row-sub">התראה למילוי נל״ת בסיום משמרת לפי מסלול</div>
                                </div>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="toggleNotifNalt" ${notifPrefs.naltReminder ? 'checked' : ''} ${notifPrefs.enabled ? '' : 'disabled'}>
                                <span class="toggle-track"></span>
                            </label>
                        </div>
                    </div>
                </div>
            </div>

            <div class="settings-footer-meta">
                <div class="settings-footer-links">
                    <button type="button" class="settings-footer-link" id="btnSettingsTerms">תקנון ופרטיות</button>
                    <span class="settings-footer-dot" aria-hidden="true">•</span>
                    <span class="num">RailShift ${APP_VERSION_LABEL}</span>
                </div>
                <span>${APP_COPYRIGHT}</span>
            </div>
        `;
    }

    const headerTitles = { profile: 'פרופיל', settings: 'הגדרות' };

    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header">
                <button type="button" class="icon-btn" id="btnProfileBack" aria-label="חזרה">
                    <span class="icon icon-md">${ICONS.arrowRight}</span>
                </button>
                <h1 class="subpage-title">${headerTitles[activeTab] || 'פרופיל'}</h1>
                ${isOwner && activeTab === 'settings' ? `
                <button type="button" class="icon-btn subpage-header-action" id="btnOpenAdminSettings" aria-label="הגדרות מנהל" title="הגדרות מנהל">
                    <span class="icon icon-md">${ICONS.userCog}</span>
                </button>
                ` : ''}
            </div>

            <div class="segmented" id="accountTopTabs" role="tablist" aria-label="אזור אישי">
                <button type="button" class="segmented-btn ${activeTab === 'profile' ? 'active' : ''}" data-acc-tab="profile" role="tab" aria-selected="${activeTab === 'profile'}">פרופיל</button>
                <button type="button" class="segmented-btn ${activeTab === 'settings' ? 'active' : ''}" data-acc-tab="settings" role="tab" aria-selected="${activeTab === 'settings'}">הגדרות</button>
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

    const profileAvatarBtn = root.querySelector('#btnProfileAvatar');
    if (profileAvatarBtn) {
        profileAvatarBtn.addEventListener('click', () => {
            if (isLoggedIn && state.profileEditMode) {
                openAvatarPickerForCurrentUser(root);
                return;
            }
            const currentSrc = resolveAvatarSrc(state.user, state.profile);
            const initial = isLoggedIn ? (getDisplayName().charAt(0).toUpperCase() || '') : '';
            openAvatarLightbox({
                src: currentSrc,
                fallbackInitial: initial,
                onChangePhoto: () => openAvatarPickerForCurrentUser(root)
            });
        });
    }

    clearVerifyCountdown();
    const openVerifyEmailModal = () => {
        const existing = document.getElementById('verifyEmailModal');
        if (existing) existing.remove();

        const userEmail = isLoggedIn && state.user.email ? state.user.email : '';
        const overlay = document.createElement('div');
        overlay.id = 'verifyEmailModal';
        overlay.className = 'modal-backdrop center-modal';
        overlay.innerHTML = `
            <div class="dialog-card verify-email-dialog" role="dialog" aria-modal="true" aria-labelledby="verifyModalTitle">
                <div class="modal-head">
                    <h3 class="modal-head-title" id="verifyModalTitle">אימות כתובת מייל</h3>
                    <button type="button" class="icon-btn" id="btnCloseVerifyModal" aria-label="סגירה">
                        <span class="icon icon-md">${ICONS.x}</span>
                    </button>
                </div>
                <div class="verify-modal-body">
                    <div class="verify-modal-icon-circle"><span class="icon icon-lg">${ICONS.mail}</span></div>
                    <p class="verify-modal-desc">נשלח קישור אימות לכתובת שלך כדי לאפשר שחזור סיסמה בעתיד:</p>
                    <div class="verify-modal-email">${escapeReportHtml(userEmail)}</div>
                    <button type="button" class="btn btn-primary" id="btnSendVerifyEmail">שלח קישור אימות</button>
                    <div class="verify-modal-hint">לאחר הלחיצה על הקישור במייל, חזור לכאן והחלון ייסגר אוטומטית.</div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        document.body.classList.add('no-scroll');

        let closed = false;
        const onReturnCheck = async () => {
            if (closed || isVerifyDemo || !state.user || document.visibilityState !== 'visible') return;
            await reloadAuthUser(state.user);
            if (!closed && state.user && state.user.emailVerified) {
                closeModal();
                playSound('success');
                showToast('המייל אומת בהצלחה');
                if (state.currentView === 'profile' && state.accountTab === 'profile') {
                    renderProfileSettingsView(root);
                }
            }
        };

        const closeModal = () => {
            if (closed) return;
            closed = true;
            clearVerifyCountdown();
            document.removeEventListener('visibilitychange', onReturnCheck);
            overlay.classList.remove('open');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.remove(), 200);
        };

        document.addEventListener('visibilitychange', onReturnCheck);
        overlay.querySelector('#btnCloseVerifyModal').addEventListener('click', closeModal);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });

        const verifyBtn = overlay.querySelector('#btnSendVerifyEmail');
        const formatCountdown = (sec) => `0:${String(sec).padStart(2, '0')}`;
        const syncVerifyBtn = () => {
            const left = Math.ceil((verifyCooldownUntil - Date.now()) / 1000);
            if (left > 0) {
                verifyBtn.disabled = true;
                verifyBtn.textContent = formatCountdown(left);
            } else {
                verifyBtn.disabled = false;
                verifyBtn.textContent = verifyCooldownUntil > 0 ? 'שלח שוב' : 'שלח קישור אימות';
                clearVerifyCountdown();
            }
        };

        if (verifyCooldownUntil > Date.now()) {
            syncVerifyBtn();
            verifyCountdownInterval = setInterval(syncVerifyBtn, 500);
        }

        verifyBtn.addEventListener('click', async () => {
            if (verifyCooldownUntil > Date.now()) return;
            verifyBtn.disabled = true;
            if (isVerifyDemo) {
                verifyCooldownUntil = Date.now() + 30000;
                syncVerifyBtn();
                clearVerifyCountdown();
                verifyCountdownInterval = setInterval(syncVerifyBtn, 500);
                showToast('קישור אימות נשלח (מצב תצוגה)');
                return;
            }
            try {
                await sendVerificationEmail(state.user);
                verifyCooldownUntil = Date.now() + 30000;
                syncVerifyBtn();
                clearVerifyCountdown();
                verifyCountdownInterval = setInterval(syncVerifyBtn, 500);
                showToast('קישור אימות נשלח למייל שלך');
            } catch (err) {
                console.warn('[Auth] Send verification error:', err);
                const code = (err && err.code) || '';
                if (code === 'auth/too-many-requests') {
                    verifyCooldownUntil = Date.now() + 30000;
                    syncVerifyBtn();
                    clearVerifyCountdown();
                    verifyCountdownInterval = setInterval(syncVerifyBtn, 500);
                    showToast('נשלח כבר מייל לאחרונה — המתן רגע ונסה שוב');
                } else {
                    verifyBtn.disabled = false;
                    showToast('שגיאה בשליחת מייל האימות');
                }
            }
        });

        requestAnimationFrame(() => overlay.classList.add('open'));
    };

    const bindVerifyEmailPill = () => {
        const pill = root.querySelector('#btnVerifyEmailPill');
        if (pill && needsEmailVerify) {
            pill.addEventListener('click', (e) => {
                e.stopPropagation();
                openVerifyEmailModal();
            });
        }
    };

    if (needsEmailVerify) {
        const bannerEl = root.querySelector('#profileVerifyBanner');
        if (bannerEl) {
            bannerEl.addEventListener('click', () => openVerifyEmailModal());
            bannerEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openVerifyEmailModal();
                }
            });
            const dismissBtn = bannerEl.querySelector('#btnDismissVerifyBanner');
            if (dismissBtn) {
                dismissBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    dismissVerifyBanner24h();
                    bannerEl.classList.add('is-dismissing');
                    setTimeout(() => bannerEl.remove(), 180);
                });
            }
        }
        bindVerifyEmailPill();

        // Silently check if user already clicked the verification link
        if (!isVerifyDemo) {
            reloadAuthUser(state.user).then(() => {
                if (state.user && state.user.emailVerified && state.currentView === 'profile' && state.accountTab === 'profile') {
                    renderProfileSettingsView(root);
                }
            });
        }
    }

    const bindAccountActionBtn = () => {
        const accActionBtn = root.querySelector('#btnAccountAction');
        if (!accActionBtn) return;
        accActionBtn.addEventListener('click', async () => {
            if (accActionBtn.disabled) return;
            if (isLoggedIn) {
                if (navigator.onLine === false || state.connectionStatus === 'offline') {
                    await showDialog({
                        title: 'אין חיבור לאינטרנט',
                        message: 'לא ניתן להתנתק במצב אופליין. התחבר לאינטרנט כדי לוודא שכל המשמרות שלך מגובות בענן לפני ההתנתקות.',
                        confirmText: 'הבנתי'
                    });
                    return;
                }
                if (state.user && state.user.isCachedSession) {
                    showToast('ממתין להשלמת החיבור לענן — נסה שוב בעוד רגע');
                    return;
                }

                const confirmed = await showDialog({
                    title: 'התנתקות מהחשבון',
                    message: 'המשמרות שלך מגובות בענן ויופיעו שוב בהתחברות הבאה. ההתנתקות תנקה את הנתונים המקומיים מהמכשיר.',
                    confirmText: 'התנתקות',
                    cancelText: 'ביטול',
                    danger: true
                });
                if (!confirmed) return;

                if (navigator.onLine === false || state.connectionStatus === 'offline') {
                    await showDialog({
                        title: 'אין חיבור לאינטרנט',
                        message: 'החיבור לאינטרנט נותק. הנתונים שלך נשמרו במכשיר — נסה להתנתק שוב כשיש קליטה.',
                        confirmText: 'הבנתי'
                    });
                    return;
                }

                const origHtml = accActionBtn.innerHTML;
                accActionBtn.disabled = true;
                accActionBtn.innerHTML = `<span class="spinner"></span><span>מוודא גיבוי...</span>`;

                try {
                    await flushPendingCloudWrites(8000);
                    await signOutUser();
                    localStorage.removeItem(GUEST_MODE_KEY);
                    clearCachedUser();
                    state.isGuest = false;
                    clearLocalUserSessionData();
                    showToast('התנתקת מהחשבון');
                } catch (e) {
                    console.error('[SignOut] Aborted to protect local data:', e);
                    accActionBtn.disabled = false;
                    accActionBtn.innerHTML = origHtml;
                    await showDialog({
                        title: 'ההתנתקות בוטלה',
                        message: 'לא הצלחנו לוודא שכל המשמרות גובו לענן כרגע. הנתונים שלך נשמרו במכשיר — נסה שוב כשיש קליטה יציבה.',
                        confirmText: 'הבנתי'
                    });
                }
            } else {
                localStorage.removeItem(GUEST_MODE_KEY);
                state.isGuest = false;
                showAuthOnly();
            }
        });
    };

    const bindInlineFormControls = () => {
        const inlineProfileForm = root.querySelector('#inlineProfileForm');
        const saveInlineBtn = root.querySelector('#btnSaveInlineProfile');
        if (!inlineProfileForm || !(isLoggedIn && state.profileEditMode)) return;

        const epName = root.querySelector('#epFullName');
        const epRole = root.querySelector('#epRole');
        const epStation = root.querySelector('#epStation');
        const initName = epName ? epName.value.trim() : '';
        const initRole = epRole ? epRole.value.trim() : '';
        const initStation = epStation ? epStation.value.trim() : '';

        const syncSaveDirty = () => {
            if (!saveInlineBtn) return;
            const changed =
                (epName ? epName.value.trim() : '') !== initName ||
                (epRole ? epRole.value.trim() : '') !== initRole ||
                (epStation ? epStation.value.trim() : '') !== initStation;
            saveInlineBtn.disabled = !changed;
        };

        [epName, epRole].forEach(el => { if (el) el.addEventListener('input', syncSaveDirty); });
        if (epStation) epStation.addEventListener('change', syncSaveDirty);
    };

    const inlineProfileFormEl = root.querySelector('#inlineProfileForm');
    if (inlineProfileFormEl && isLoggedIn) {
        inlineProfileFormEl.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!state.profileEditMode) return;
            const epName = root.querySelector('#epFullName');
            const epRole = root.querySelector('#epRole');
            const epStation = root.querySelector('#epStation');
            const nextName = epName ? epName.value.trim() : '';
            const nextRole = epRole ? epRole.value.trim() : '';
            const nextStation = epStation ? epStation.value.trim() : '';

            const nextProfile = {
                ...state.profile,
                customName: nextName,
                role: nextRole,
                homeStation: HOME_STATIONS.includes(nextStation) ? nextStation : ''
            };

            state.profile = nextProfile;
            state.profileEditMode = false;
            saveLocalProfile(state.user.uid, nextProfile);
            renderProfileSettingsView(root);
            showToast('פרטי הפרופיל עודכנו');

            try {
                await saveUserProfile(state.user.uid, nextProfile);
            } catch (err) {
                console.warn('[Profile] Cloud save error:', err);
            }
        });
    }

    const editProfileBtn = root.querySelector('#btnEditProfile');
    if (editProfileBtn) {
        editProfileBtn.addEventListener('click', () => {
            if (!isLoggedIn) {
                showToast('יש להתחבר לחשבון כדי לערוך פרטים');
                return;
            }
            state.profileEditMode = !state.profileEditMode;
            const editingNow = state.profileEditMode;

            // Update only the editable parts in-place so the avatar <img> never flickers on iOS PWA
            editProfileBtn.classList.toggle('is-cancel', editingNow);
            editProfileBtn.setAttribute('aria-label', editingNow ? 'ביטול עריכה' : 'עריכת פרופיל');
            editProfileBtn.innerHTML = `<span class="icon icon-md">${editingNow ? ICONS.x : ICONS.edit}</span>`;

            if (profileAvatarBtn) {
                profileAvatarBtn.setAttribute('aria-label', editingNow ? 'שינוי תמונת פרופיל' : 'צפייה בתמונת פרופיל');
            }
            const camBadge = root.querySelector('#profileAvatarCamBadge');
            if (camBadge) camBadge.classList.toggle('is-hidden', !editingNow);

            if (inlineProfileFormEl && typeof buildProfileFormRowsHtml === 'function') {
                inlineProfileFormEl.innerHTML = buildProfileFormRowsHtml(editingNow);
                bindVerifyEmailPill();
            }
            const actionWrap = root.querySelector('#profileActionWrap');
            if (actionWrap && typeof buildProfileActionBtnHtml === 'function') {
                actionWrap.innerHTML = buildProfileActionBtnHtml(editingNow);
            }

            if (editingNow) {
                bindInlineFormControls();
            } else {
                bindAccountActionBtn();
            }
        });
    }

    bindInlineFormControls();

    const termsBtn = root.querySelector('#btnSettingsTerms');
    if (termsBtn) termsBtn.addEventListener('click', () => openTermsModal());

    const notifMaster = root.querySelector('#toggleNotifMaster');
    const notifHilan = root.querySelector('#toggleNotifHilan');
    const rowHilanReminder = root.querySelector('#rowHilanReminder');
    const hilanSummarySub = root.querySelector('#hilanSummarySub');
    const notifOpenShift = root.querySelector('#toggleNotifOpenShift');
    const notifNalt = root.querySelector('#toggleNotifNalt');
    const notifSubRows = root.querySelector('#notifSubRows');
    if (notifMaster) {
        const persistNotif = () => {
            const cur = loadNotifPrefs();
            const next = {
                ...cur,
                enabled: notifMaster.checked,
                hilanReminder: {
                    ...cur.hilanReminder,
                    enabled: notifHilan ? notifHilan.checked : cur.hilanReminder.enabled
                },
                openShiftReminder: notifOpenShift ? notifOpenShift.checked : true,
                naltReminder: notifNalt ? notifNalt.checked : true
            };
            saveNotifPrefs(next);
            if (notifSubRows) notifSubRows.classList.toggle('is-disabled', !next.enabled);
            if (notifHilan) notifHilan.disabled = !next.enabled;
            if (notifOpenShift) notifOpenShift.disabled = !next.enabled;
            if (notifNalt) notifNalt.disabled = !next.enabled;
            if (hilanSummarySub) {
                hilanSummarySub.textContent = formatHilanSummary(next.hilanReminder);
                hilanSummarySub.classList.toggle('is-active', Boolean(next.hilanReminder.enabled));
            }
            return next;
        };

        notifMaster.addEventListener('change', async () => {
            const next = persistNotif();
            if (notifMaster.checked) {
                const res = await registerPushToken();
                if (!res.ok) {
                    notifMaster.checked = false;
                    const reverted = persistNotif();
                    syncNotifPrefsToCloud(reverted);
                    showToast(res.reason === 'denied'
                        ? 'הרשאת התראות חסומה בדפדפן'
                        : 'התראות Push נתמכות בהתקנה למסך הבית');
                    return;
                }
                if (res.token) {
                    next.fcmToken = res.token;
                    saveNotifPrefs(next);
                }
                syncNotifPrefsToCloud(next);
                showToast(res.needsVapidKey ? 'ההתראות הופעלו (ממתין לחיבור שרת Push)' : 'התראות הופעלו');
            } else {
                syncNotifPrefsToCloud(next);
                showToast('התראות כובו');
            }
        });

        if (notifHilan) {
            notifHilan.addEventListener('change', () => {
                const next = persistNotif();
                syncNotifPrefsToCloud(next);
            });
        }
        if (rowHilanReminder) {
            rowHilanReminder.querySelectorAll('[data-stop-nav]').forEach(el => {
                el.addEventListener('click', e => e.stopPropagation());
            });
            rowHilanReminder.addEventListener('click', () => {
                if (!notifMaster.checked) {
                    showToast('יש להפעיל קודם את ההתראות הראשיות');
                    return;
                }
                navigateTo('hilanReminder');
            });
        }
        if (notifOpenShift) notifOpenShift.addEventListener('change', persistNotif);
        if (notifNalt) notifNalt.addEventListener('change', persistNotif);
    }

    root.querySelectorAll('#themeSegmented .segmented-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.themeVal;
            setThemePreference(val);
            root.querySelectorAll('#themeSegmented .segmented-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.themeVal === val);
            });
        });
    });

    const soundToggle = root.querySelector('#toggleUiSounds');
    if (soundToggle) {
        soundToggle.addEventListener('change', () => {
            setSoundEnabled(soundToggle.checked);
            if (soundToggle.checked) {
                playSound('success');
            }
        });
    }

    const openAdminSettingsBtn = root.querySelector('#btnOpenAdminSettings');
    if (openAdminSettingsBtn) {
        openAdminSettingsBtn.addEventListener('click', async () => {
            if (isAdminSettingsLockEnabled()) {
                const ok = await requestAdminUnlock({
                    lockType: 'settings',
                    title: 'הגדרות מנהל',
                    subtitle: 'הזן קוד PIN לכניסה'
                });
                if (!ok) return;
            }
            navigateTo('adminSettings');
        });
    }

    bindAccountActionBtn();
}

function renderHilanReminderView(root) {
    const prefs = loadNotifPrefs();
    const hilan = prefs.hilanReminder;

    const timeOptions = [];
    for (let h = 0; h < 24; h++) {
        for (const m of ['00', '30']) {
            const val = `${String(h).padStart(2, '0')}:${m}`;
            timeOptions.push(`<option value="${val}" ${hilan.time === val ? 'selected' : ''}>${val}</option>`);
        }
    }

    const dayPillsHtml = DAY_LABELS_HE.map((label, idx) => {
        const active = hilan.days.includes(idx);
        return `<button type="button" class="day-pill ${active ? 'is-active' : ''}" data-day-idx="${idx}" aria-pressed="${active}">${label}</button>`;
    }).join('');

    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header">
                <button type="button" class="icon-btn" id="btnHilanBack" aria-label="חזרה">
                    <span class="icon icon-md">${ICONS.arrowRight}</span>
                </button>
                <h1 class="subpage-title">תזכורת למילוי חילן</h1>
            </div>

            <div class="card">
                <div class="toggle-row" style="padding-top: 2px; padding-bottom: 2px;">
                    <div class="list-row-main">
                        <span class="list-row-icon"><span class="icon icon-md">${ICONS.bell}</span></span>
                        <div>
                            <div class="list-row-title">הפעל תזכורת חילן</div>
                            <div class="list-row-sub" id="hilanSubpageSummary">${escapeReportHtml(formatHilanSummary(hilan))}</div>
                        </div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="hilanSubEnabled" ${hilan.enabled ? 'checked' : ''}>
                        <span class="toggle-track"></span>
                    </label>
                </div>
            </div>

            <div class="card ${hilan.enabled ? '' : 'is-disabled'}" id="hilanScheduleCard">
                <div class="hilan-field-block">
                    <div class="hilan-field-label">ימים לתזכורת</div>
                    <div class="day-pills-grid" id="hilanDaysGrid">${dayPillsHtml}</div>
                </div>
                <div class="hilan-field-block admin-divider-row" style="margin-top: 14px; padding-top: 14px;">
                    <label class="hilan-field-label" for="hilanTimeSelect">שעת ההתראה</label>
                    <select id="hilanTimeSelect" class="input num" ${hilan.enabled ? '' : 'disabled'}>
                        ${timeOptions.join('')}
                    </select>
                </div>
            </div>

            ${isTestEnvironment ? `
            <div class="card">
                <div class="section-label-row" style="margin-bottom: 8px; padding-inline: 0;">
                    <div class="hilan-field-label">תצוגה מקדימה של ההתראה</div>
                    <span class="mini-chip chip-test-only">TEST ONLY</span>
                </div>
                <div class="notif-preview-card">
                    <div class="notif-preview-title">תזכורת למילוי חילן</div>
                    <div class="notif-preview-body">כדאי לוודא שכל המשמרות והשעות הוזנו בחילן</div>
                </div>
                <button type="button" class="btn btn-secondary" id="btnHilanTestNotif" style="width:100%; margin-top: 12px;">
                    <span class="icon icon-sm">${ICONS.bell}</span>
                    <span>שלח התראת ניסיון</span>
                </button>
            </div>
            ` : ''}
        </section>
    `;

    root.querySelector('#btnHilanBack').addEventListener('click', () => navigateTo('profile', 'settings'));

    const enabledEl = root.querySelector('#hilanSubEnabled');
    const scheduleCard = root.querySelector('#hilanScheduleCard');
    const timeSelect = root.querySelector('#hilanTimeSelect');
    const summaryEl = root.querySelector('#hilanSubpageSummary');

    const saveHilanState = (updater) => {
        const cur = loadNotifPrefs();
        const updatedHilan = normalizeHilanReminder(updater(cur.hilanReminder));
        const next = { ...cur, hilanReminder: updatedHilan };
        saveNotifPrefs(next);
        if (summaryEl) summaryEl.textContent = formatHilanSummary(updatedHilan);
        if (scheduleCard) scheduleCard.classList.toggle('is-disabled', !updatedHilan.enabled);
        if (timeSelect) timeSelect.disabled = !updatedHilan.enabled;
        syncNotifPrefsToCloud(next);
    };

    enabledEl.addEventListener('change', () => {
        saveHilanState(h => ({ ...h, enabled: enabledEl.checked }));
    });

    root.querySelectorAll('#hilanDaysGrid .day-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.dayIdx);
            const cur = loadNotifPrefs().hilanReminder;
            const exists = cur.days.includes(idx);
            if (exists && cur.days.length <= 1) {
                showToast('יש לבחור לפחות יום אחד');
                return;
            }
            const nextDays = exists ? cur.days.filter(d => d !== idx) : [...cur.days, idx].sort((a, b) => a - b);
            btn.classList.toggle('is-active', !exists);
            btn.setAttribute('aria-pressed', String(!exists));
            saveHilanState(h => ({ ...h, days: nextDays }));
        });
    });

    timeSelect.addEventListener('change', () => {
        saveHilanState(h => ({ ...h, time: timeSelect.value }));
    });

    const testNotifBtn = root.querySelector('#btnHilanTestNotif');
    if (testNotifBtn) {
        testNotifBtn.addEventListener('click', async () => {
            if (!('Notification' in window) || Notification.permission !== 'granted') {
                const res = await registerPushToken();
                if (!res.ok) {
                    showToast('יש לאשר הרשאת התראות במכשיר');
                    return;
                }
            }
            try {
                const reg = await navigator.serviceWorker.ready;
                await reg.showNotification('תזכורת למילוי חילן', {
                    body: 'כדאי לוודא שכל המשמרות והשעות הוזנו בחילן',
                    dir: 'rtl',
                    lang: 'he',
                    tag: 'railshift-hilan-test'
                });
                showToast('התראת ניסיון נשלחה');
            } catch {
                showToast('לא ניתן לשלוח התראה במכשיר זה');
            }
        });
    }
}

function renderAdminSettingsView(root) {
    const isOwner = Boolean(state.user && state.user.uid === OWNER_UID);
    if (!isOwner) {
        navigateTo('profile', 'settings');
        return;
    }

    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header">
                <button type="button" class="icon-btn" id="btnAdminSettingsBack" aria-label="חזרה">
                    <span class="icon icon-md">${ICONS.arrowRight}</span>
                </button>
                <h1 class="subpage-title">הגדרות מנהל</h1>
            </div>

            <div>
                <div class="section-label">ניהול והרשאות</div>
                <div class="card admin-unified-card">
                    <button type="button" class="list-row" id="btnOpenAdminPanel" style="padding-top: 2px;">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.users}</span></span>
                            <div>
                                <div class="list-row-title">ניהול מערכת הרשאות</div>
                                <div class="list-row-sub">צפייה במשתמשים ושליטה בהרשאות מדריכים</div>
                            </div>
                        </div>
                        <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.chevronLeft}</span>
                    </button>
                    <div class="toggle-row admin-divider-row">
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
                    <div class="toggle-row admin-divider-row">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.shield}</span></span>
                            <div>
                                <div class="list-row-title">כרטיס אימות מייל</div>
                                <div class="list-row-sub">תצוגה והדמיית אימות מייל בפרופיל</div>
                            </div>
                        </div>
                        <label class="toggle-switch">
                            <input type="checkbox" id="toggleOwnerVerifyPreview" ${state.ownerVerifyPreview ? 'checked' : ''}>
                            <span class="toggle-track"></span>
                        </label>
                    </div>
                    <button type="button" class="list-row admin-divider-row" id="btnPreviewSplash">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.play}</span></span>
                            <div>
                                <div class="list-row-title">תצוגת מסך טעינה</div>
                                <div class="list-row-sub">פתיחת מסך הפתיחה והפעלת האנימציה מחדש</div>
                            </div>
                        </div>
                        <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.chevronLeft}</span>
                    </button>
                    <div id="testSyncMount"></div>
                </div>
            </div>
        </section>
    `;

    root.querySelector('#btnAdminSettingsBack').addEventListener('click', () => navigateTo('profile', 'settings'));

    const adminBtn = root.querySelector('#btnOpenAdminPanel');
    if (adminBtn) {
        adminBtn.addEventListener('click', async () => {
            if (isAdminLockEnabled()) {
                const ok = await requestAdminUnlock({
                    lockType: 'permissions',
                    title: 'ניהול מערכת הרשאות',
                    subtitle: 'הזן קוד PIN לכניסה'
                });
                if (!ok) return;
            }
            navigateTo('admin');
        });
    }

    const ownerToggle = root.querySelector('#toggleOwnerInstructor');
    if (ownerToggle) {
        ownerToggle.addEventListener('change', (e) => {
            state.isInstructor = e.target.checked;
            window.isUserInstructor = state.isInstructor;
            localStorage.setItem('owner_instructor_override', state.isInstructor ? 'true' : 'false');
            showToast(state.isInstructor ? 'מצב פרמיית הדרכה הופעל' : 'מצב פרמיית הדרכה כובה');
        });
    }

    const ownerVerifyToggle = root.querySelector('#toggleOwnerVerifyPreview');
    if (ownerVerifyToggle) {
        ownerVerifyToggle.addEventListener('change', (e) => {
            state.ownerVerifyPreview = e.target.checked;
            localStorage.setItem('owner_verify_preview', state.ownerVerifyPreview ? 'true' : 'false');
            if (state.ownerVerifyPreview) {
                clearVerifyBannerDismiss();
            }
            showToast(state.ownerVerifyPreview ? 'תצוגת התראת אימות הופעלה' : 'תצוגת התראת אימות כובתה');
        });
    }

    const previewSplashBtn = root.querySelector('#btnPreviewSplash');
    if (previewSplashBtn) {
        previewSplashBtn.addEventListener('click', () => openSplashPreview());
    }

    if (typeof window.mountTestSyncCard === 'function') {
        window.mountTestSyncCard();
    }
}

let splashPreviewCleanupTimer = null;

function syncSplashPreviewThemeBtn(theme) {
    const btn = document.getElementById('btnSplashThemeToggle');
    if (!btn) return;
    const isDark = theme === 'dark';
    btn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    btn.setAttribute('aria-label', isDark ? 'הצג תצוגה במצב בהיר' : 'הצג תצוגה במצב כהה');
    btn.setAttribute('title', isDark ? 'מצב בהיר בתצוגה' : 'מצב כהה בתצוגה');
}

function replaySplashAnimation(splash) {
    if (!splash) return;
    splash.classList.add('is-replaying');
    void splash.offsetWidth;
    splash.classList.remove('is-replaying');
}

function closeSplashPreview() {
    const splash = document.getElementById('splashScreen');
    const bar = document.getElementById('splashPreviewBar');
    if (!splash) return;
    splash.classList.add('fade-out');
    if (bar) bar.setAttribute('aria-hidden', 'true');
    if (splashPreviewCleanupTimer) clearTimeout(splashPreviewCleanupTimer);
    splashPreviewCleanupTimer = setTimeout(() => {
        if (splash.classList.contains('fade-out')) {
            splash.classList.remove('is-preview', 'is-replaying');
            delete splash.dataset.previewTheme;
        }
    }, 360);
}

function openSplashPreview() {
    const splash = document.getElementById('splashScreen');
    const bar = document.getElementById('splashPreviewBar');
    if (!splash) return;
    if (splashPreviewCleanupTimer) {
        clearTimeout(splashPreviewCleanupTimer);
        splashPreviewCleanupTimer = null;
    }
    const appTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    splash.dataset.previewTheme = appTheme;
    syncSplashPreviewThemeBtn(appTheme);
    splash.classList.add('is-preview', 'is-replaying');
    splash.classList.remove('fade-out');
    if (bar) bar.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
        replaySplashAnimation(splash);
    });
}

function initSplashPreviewControls() {
    const replayBtn = document.getElementById('btnSplashReplay');
    const themeBtn = document.getElementById('btnSplashThemeToggle');
    const closeBtn = document.getElementById('btnSplashPreviewClose');
    if (replayBtn) {
        replayBtn.addEventListener('click', () => {
            replaySplashAnimation(document.getElementById('splashScreen'));
        });
    }
    if (themeBtn) {
        themeBtn.addEventListener('click', () => {
            const splash = document.getElementById('splashScreen');
            if (!splash) return;
            const current = splash.dataset.previewTheme === 'dark' ? 'dark' : 'light';
            const next = current === 'dark' ? 'light' : 'dark';
            splash.dataset.previewTheme = next;
            syncSplashPreviewThemeBtn(next);
        });
    }
    if (closeBtn) {
        closeBtn.addEventListener('click', closeSplashPreview);
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const splash = document.getElementById('splashScreen');
            if (splash && splash.classList.contains('is-preview') && !splash.classList.contains('fade-out')) {
                closeSplashPreview();
            }
        }
    });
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

    const isSubpage = state.currentView === 'profile' || state.currentView === 'admin' || state.currentView === 'adminSettings' || state.currentView === 'hilanReminder';
    shell.classList.toggle('subpage-mode', isSubpage);
    shell.classList.toggle('calendar-mode', state.currentView === 'calendar');
    tabBar.classList.toggle('hidden', isSubpage);

    if (state.currentView === 'home') renderHomeView(main);
    else if (state.currentView === 'calendar') renderCalendarView(main);
    else if (state.currentView === 'profile') renderProfileSettingsView(main);
    else if (state.currentView === 'hilanReminder') renderHilanReminderView(main);
    else if (state.currentView === 'adminSettings') renderAdminSettingsView(main);
    else if (state.currentView === 'admin') {
        renderAdminView(main, {
            userId: state.user ? state.user.uid : 'owner',
            onBack: () => navigateTo('adminSettings'),
            onNotify: showToast
        });
    }

    document.querySelectorAll('.tab-item').forEach(item => {
        item.classList.toggle('active', item.dataset.tab === state.currentView);
    });
}

let authAutoBlocked = false;

function showAuthOnly({ initialAlert = '' } = {}) {
    stopHomeClock();
    const authContainer = document.getElementById('authRoot');
    const shell = document.getElementById('appShell');

    shell.classList.add('hidden');
    authContainer.classList.remove('hidden');
    authContainer.scrollTop = 0;
    window.scrollTo(0, 0);

    renderAuthScreen(authContainer, {
        initialAlert,
        onManualAuthStart: () => {
            authAutoBlocked = false;
        },
        onGuestContinue: () => {
            authAutoBlocked = false;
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
        btn.addEventListener('click', () => {
            const targetTab = btn.dataset.tab;
            if (targetTab === state.currentView) {
                if (targetTab === 'calendar') {
                    const now = new Date();
                    const todayMk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                    if (state.calendar.monthKey && state.calendar.monthKey !== todayMk) {
                        state.calendar.monthKey = todayMk;
                        state.calendar.filterOpen = false;
                        renderAppShell();
                        return;
                    }
                }
                const scroller = document.getElementById('appScrollArea');
                if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            navigateTo(targetTab);
        });
    });
    const addBtn = document.getElementById('btnTabAdd');
    if (addBtn) {
        addBtn.addEventListener('click', () => openShiftForm(null, ''));
    }
}

const SPLASH_BOOT_TS = typeof performance !== 'undefined' ? performance.now() : Date.now();
const MIN_SPLASH_MS = 1900;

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
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const remaining = Math.max(0, MIN_SPLASH_MS - (now - SPLASH_BOOT_TS));
    const triggerFade = () => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => hideSplash());
        });
    };
    if (remaining > 0) {
        setTimeout(triggerFade, remaining);
    } else {
        triggerFade();
    }
}

function bootstrap() {
    // Enable iOS Safari / PWA :active tap feedback across all buttons
    document.addEventListener('touchstart', () => {}, { passive: true });

    // Auto-check email verification status when user returns to the app from Gmail/mail
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && state.user && !state.user.emailVerified) {
            reloadAuthUser(state.user).then(() => {
                if (state.user && state.user.emailVerified && state.currentView === 'profile' && state.accountTab === 'profile') {
                    const main = document.getElementById('appMain');
                    if (main) renderProfileSettingsView(main);
                }
            });
        }
    });

    initThemeListener();
    initTabBar();
    initSplashPreviewControls();

    // Register Service Worker
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // Live network status listeners (online / offline) without touching auth or guest state
    window.addEventListener('offline', () => {
        setConnectionStatus('offline');
    });
    window.addEventListener('online', () => {
        if (!state.user) return;
        setConnectionStatus('connecting');
        if (!state.user.isCachedSession) {
            const activeUid = state.user.uid;
            syncUserData(state.user).then((didChange) => {
                if (!state.user || state.user.uid !== activeUid) return;
                setConnectionStatus('online');
                if (didChange && !state.profileEditMode) {
                    renderAppShell();
                }
            }).catch(() => {
                if (navigator.onLine) setConnectionStatus('online');
            });
        }
    });

    // True Offline-First boot: if user already has a cached local session (did not sign out),
    // open the app immediately from local storage without ever blocking on network or falling back to login.
    const cachedUser = loadCachedUser();
    if (cachedUser) {
        state.user = cachedUser;
        window.currentUser = cachedUser;
        state.isGuest = false;
        state.profile = loadLocalProfile(cachedUser.uid);
        state.shifts = loadLocalShifts();
        state.initialized = true;
        setConnectionStatus(navigator.onLine ? 'connecting' : 'offline');
        waitForInitialReady(resolveAvatarSrc(cachedUser, state.profile)).then(() => {
            if (state.user && state.user.uid === cachedUser.uid) {
                renderAppShell();
                hideSplashAfterPaint();
            }
        });
    }

    // Safety timeout (10s) ONLY when there is no cached session and Firebase Auth itself fails to settle.
    const splashTimeout = cachedUser ? null : setTimeout(async () => {
        if (!state.initialized) {
            state.initialized = true;
            await waitForInitialReady('');
            if (state.isGuest) {
                saveLocalShifts(loadLocalShifts());
                renderAppShell();
            } else {
                authAutoBlocked = true;
                showAuthOnly({ initialAlert: 'החיבור לחשבון לא הושלם. אנא נסו שנית.' });
            }
            hideSplashAfterPaint();
        }
    }, 10000);

    // Wait for Firebase Auth local persistence to settle before observing
    waitForAuthReady().finally(() => {
        observeAuth(async (user) => {
            if (splashTimeout) clearTimeout(splashTimeout);

            // If startup already timed out and showed the manual login screen, never hijack the user mid-typing
            if (authAutoBlocked) {
                return;
            }

            if (user) {
                const alreadyBootedSameUser = Boolean(state.initialized && state.user && state.user.uid === user.uid);
                saveCachedUser(user);
                state.user = user;
                window.currentUser = user;
                state.isGuest = false;
                localStorage.removeItem(GUEST_MODE_KEY);
                state.profile = loadLocalProfile(user.uid);
                state.shifts = loadLocalShifts();

                if (!alreadyBootedSameUser) {
                    await waitForInitialReady(resolveAvatarSrc(user, state.profile));
                    state.initialized = true;
                    if (state.currentView !== 'profile' && state.currentView !== 'admin' && state.currentView !== 'adminSettings' && state.currentView !== 'hilanReminder') {
                        state.currentView = 'home';
                    }
                    renderAppShell();
                    hideSplashAfterPaint();
                }

                // Background cloud sync (merges safely via updatedAt/endTime + conflict resolver; zero visual flicker if unchanged)
                setConnectionStatus(navigator.onLine ? 'connecting' : 'offline');
                const activeUid = user.uid;
                Promise.allSettled([
                    checkInstructorPermission(activeUid),
                    fetchUserProfile(activeUid),
                    syncUserData(user),
                    !user.emailVerified ? reloadAuthUser(user) : Promise.resolve()
                ]).then(([instRes, profRes, syncRes]) => {
                    if (!state.user || state.user.uid !== activeUid) return;

                    let needsRerender = Boolean(syncRes.status === 'fulfilled' && syncRes.value === true);
                    if (instRes.status === 'fulfilled' && instRes.value !== state.isInstructor) {
                        state.isInstructor = Boolean(instRes.value);
                        window.isUserInstructor = state.isInstructor;
                        needsRerender = true;
                    }

                    const cloudProfile = profRes.status === 'fulfilled' ? profRes.value : null;
                    if (cloudProfile) {
                        const mergedProfile = isTestEnvironment
                            ? {
                                customName: state.profile.customName || cloudProfile.customName || '',
                                role: state.profile.role || cloudProfile.role || '',
                                homeStation: state.profile.homeStation || cloudProfile.homeStation || '',
                                avatarType: state.profile.avatarType && state.profile.avatarType !== 'google' ? state.profile.avatarType : (cloudProfile.avatarType || 'google'),
                                avatarValue: state.profile.avatarValue || cloudProfile.avatarValue || ''
                            }
                            : {
                                customName: cloudProfile.customName || state.profile.customName || '',
                                role: cloudProfile.role || state.profile.role || '',
                                homeStation: cloudProfile.homeStation || state.profile.homeStation || '',
                                avatarType: cloudProfile.avatarType || state.profile.avatarType || 'google',
                                avatarValue: cloudProfile.avatarValue || state.profile.avatarValue || ''
                            };
                        if (JSON.stringify(mergedProfile) !== JSON.stringify(state.profile)) {
                            state.profile = mergedProfile;
                            saveLocalProfile(activeUid, state.profile);
                            needsRerender = true;
                        }
                    }

                    saveCachedUser(state.user);
                    recordAppUser(user);
                    setConnectionStatus(navigator.onLine ? 'online' : 'offline');

                    if (needsRerender && !state.profileEditMode) {
                        renderAppShell();
                    }
                });
            } else {
                clearCachedUser();
                state.user = null;
                window.currentUser = null;
                state.isInstructor = false;
                state.profile = { customName: '', role: '', homeStation: '', avatarType: 'google', avatarValue: '' };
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
