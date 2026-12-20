// RailShift v2 — Main Application Entrypoint (Stage 1: Splash, Auth, Theme, App Shell & Profile/Settings)
import { APP_VERSION_LABEL, APP_COPYRIGHT } from './version.js';
import { initThemeListener, getSavedThemePreference, setThemePreference } from './theme.js';
import { ICONS, getRailShiftLogoSvg } from './icons.js';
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
    checkInstructorPermission,
    recordAppUser,
    fetchUserProfile,
    saveUserProfile,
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
import { openAvatarPickerModal, resolveAvatarSrc } from './views/avatarModal.js';

const GUEST_MODE_KEY = 'railshift_guest_mode';
const SHIFTS_STORAGE_KEY = 'railway_shifts';
const LAST_USER_KEY = 'railway_last_user';
const NOTIF_PREFS_KEY = 'railshift_notif_prefs';
const HOME_STATIONS = ['אשדוד', 'דימונה', 'חיפה'];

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

function loadNotifPrefs() {
    try {
        const parsed = JSON.parse(localStorage.getItem(NOTIF_PREFS_KEY) || '{}');
        return {
            enabled: Boolean(parsed.enabled),
            openShiftReminder: parsed.openShiftReminder !== false,
            naltReminder: parsed.naltReminder !== false
        };
    } catch {
        return { enabled: false, openShiftReminder: true, naltReminder: true };
    }
}

function saveNotifPrefs(prefs) {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
}

const state = {
    initialized: false,
    user: null,
    isGuest: localStorage.getItem(GUEST_MODE_KEY) === 'true',
    isInstructor: false,
    profile: { customName: '', role: '', homeStation: '', avatarType: 'google', avatarValue: '' },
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
        return `<img src="${escapeReportHtml(src)}" alt="" referrerpolicy="no-referrer">`;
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

function openEditProfileModal(onSaved) {
    if (!state.user) {
        showToast('יש להתחבר לחשבון כדי לערוך פרטים');
        return;
    }
    const existing = document.getElementById('editProfileModal');
    if (existing) existing.remove();

    const defaultName = getDefaultAccountName(state.user);
    const currentName = (state.profile.customName || '').trim() || defaultName;
    const currentRole = (state.profile.role || '').trim();
    const currentStation = (state.profile.homeStation || '').trim();
    const accountType = getAccountTypeLabel();

    const stationOptions = [
        `<option value="" ${!currentStation ? 'selected' : ''}>לא נבחרה</option>`,
        ...HOME_STATIONS.map(st => `<option value="${st}" ${currentStation === st ? 'selected' : ''}>${st}</option>`)
    ].join('');

    const overlay = document.createElement('div');
    overlay.id = 'editProfileModal';
    overlay.className = 'modal-backdrop';
    overlay.innerHTML = `
        <div class="sheet-panel shift-form-sheet" role="dialog" aria-modal="true" aria-labelledby="editProfileTitle">
            <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
            <div class="modal-head">
                <h2 class="modal-head-title" id="editProfileTitle">עריכת פרטים אישיים</h2>
                <button type="button" class="icon-btn" id="btnCloseEditProfile" aria-label="סגירה" style="width:36px; height:36px;">
                    <span class="icon icon-md">${ICONS.x}</span>
                </button>
            </div>

            <form id="editProfileForm" class="modal-body shift-form-body" novalidate>
                <div class="form-card">
                    <div class="field">
                        <label class="field-label" for="epFullName">שם מלא</label>
                        <input type="text" id="epFullName" class="input" placeholder="${escapeReportHtml(defaultName)}" value="${escapeReportHtml(currentName)}">
                    </div>

                    <div class="field">
                        <label class="field-label" for="epEmail">אימייל (קבוע)</label>
                        <div class="field-readonly-wrap">
                            <input type="email" id="epEmail" class="input input-ltr" value="${escapeReportHtml(state.user.email || '')}" disabled>
                            <span class="field-readonly-lock"><span class="icon icon-xs">${ICONS.lock}</span></span>
                        </div>
                    </div>

                    <div class="field">
                        <label class="field-label" for="epRole">תפקיד (אופציונלי)</label>
                        <input type="text" id="epRole" class="input" placeholder="לדוגמה: נהג קטר" value="${escapeReportHtml(currentRole)}">
                    </div>

                    <div class="field">
                        <label class="field-label" for="epStation">תחנת אם (אופציונלי)</label>
                        <select id="epStation" class="input">${stationOptions}</select>
                    </div>
                </div>
            </form>

            <div class="modal-foot shift-form-foot">
                <button type="submit" form="editProfileForm" class="btn btn-primary" id="btnSaveProfile">שמור פרטים</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
            document.activeElement.blur();
        }
        overlay.classList.remove('open');
        overlay.classList.add('closing');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 220);
    };

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    overlay.querySelector('#btnCloseEditProfile').addEventListener('click', close);
    attachSheetSwipeToClose(overlay.querySelector('.sheet-panel'), close, overlay);

    overlay.querySelector('#editProfileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const nextName = overlay.querySelector('#epFullName').value.trim();
        const nextRole = overlay.querySelector('#epRole').value.trim();
        const nextStation = overlay.querySelector('#epStation').value.trim();

        const nextProfile = {
            ...state.profile,
            customName: nextName,
            role: nextRole,
            homeStation: HOME_STATIONS.includes(nextStation) ? nextStation : ''
        };

        state.profile = nextProfile;
        saveLocalProfile(state.user.uid, nextProfile);
        close();
        if (typeof onSaved === 'function') onSaved();
        showToast('פרטי הפרופיל עודכנו');

        try {
            await saveUserProfile(state.user.uid, nextProfile);
        } catch (err) {
            console.warn('[Profile] Cloud save error:', err);
        }
    });

    requestAnimationFrame(() => overlay.classList.add('open'));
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

    const accountTypeLabel = getAccountTypeLabel();
    const roleBadge = isLoggedIn
        ? `<span class="badge ${isOwner || state.isInstructor ? 'badge-brand' : 'badge-muted'}">${escapeReportHtml(accountTypeLabel)}</span>`
        : '';

    let tabBodyHtml = '';

    if (activeTab === 'profile') {
        const displayFullName = getFullDisplayName();
        const displayEmail = isLoggedIn && state.user.email ? state.user.email : '';
        const displayRole = isLoggedIn ? (state.profile.role || '').trim() : '';
        const displayStation = isLoggedIn ? (state.profile.homeStation || '').trim() : '';

        tabBodyHtml = `
            <div class="card profile-unified-card">
                <div class="profile-center-hero">
                    <button type="button" class="profile-avatar-btn" id="btnEditAvatar" aria-label="שינוי תמונת פרופיל">
                        <span class="profile-avatar-xl">${getAvatarHtml('icon-lg')}</span>
                        <span class="profile-avatar-badge" aria-hidden="true"><span class="icon icon-xs">${ICONS.camera}</span></span>
                    </button>
                    <div class="profile-badges-center">${statusBadge}${roleBadge}</div>
                </div>

                <div class="profile-details-section">
                    <div class="profile-card-head">
                        <div class="profile-card-title">פרטים אישיים</div>
                        <button type="button" class="profile-edit-icon-btn" id="btnEditProfile" aria-label="עריכת פרטים אישיים">
                            <span class="icon icon-md">${ICONS.edit}</span>
                        </button>
                    </div>
                    <div class="profile-detail-list">
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">שם מלא</span>
                            <span class="profile-detail-value">${escapeReportHtml(displayFullName)}</span>
                        </div>
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">אימייל</span>
                            <span class="profile-detail-value ${displayEmail ? 'is-ltr' : 'is-muted'}">${escapeReportHtml(displayEmail || 'לא מחובר')}</span>
                        </div>
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">תפקיד</span>
                            <span class="profile-detail-value ${displayRole ? '' : 'is-muted'}">${escapeReportHtml(displayRole || 'לא הוזן')}</span>
                        </div>
                        <div class="profile-detail-row">
                            <span class="profile-detail-label">תחנת אם</span>
                            <span class="profile-detail-value ${displayStation ? '' : 'is-muted'}">${escapeReportHtml(displayStation || 'לא נבחרה')}</span>
                        </div>
                    </div>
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
        const notifPrefs = loadNotifPrefs();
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

            <div>
                <div class="section-label-row">
                    <div class="section-label">התראות</div>
                    <span class="badge badge-brand">בקרוב</span>
                </div>
                <div class="card">
                    <div class="toggle-row" style="padding-top: 2px;">
                        <div class="list-row-main">
                            <span class="list-row-icon"><span class="icon icon-md">${ICONS.bell}</span></span>
                            <div>
                                <div class="list-row-title">הפעלת התראות</div>
                                <div class="list-row-sub">קבלת תזכורות חכמות לטלפון</div>
                            </div>
                        </div>
                        <label class="toggle-switch">
                            <input type="checkbox" id="toggleNotifMaster" ${notifPrefs.enabled ? 'checked' : ''}>
                            <span class="toggle-track"></span>
                        </label>
                    </div>
                    <div class="notif-sub-rows ${notifPrefs.enabled ? '' : 'is-disabled'}" id="notifSubRows">
                        <div class="toggle-row">
                            <div class="list-row-main">
                                <div>
                                    <div class="list-row-title">משמרת שנשכחה פתוחה</div>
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
                                    <div class="list-row-title">זיהוי ותזכורת נל״ת</div>
                                    <div class="list-row-sub">התראה למילוי נל״ת בסיום משמרת לפי מסלול</div>
                                </div>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="toggleNotifNalt" ${notifPrefs.naltReminder ? 'checked' : ''} ${notifPrefs.enabled ? '' : 'disabled'}>
                                <span class="toggle-track"></span>
                            </label>
                        </div>
                    </div>
                    <div class="notif-preview-note">
                        תצוגה מקדימה — שליחת התראות לטלפון וזיהוי חכם יופעלו בעדכון הקרוב.
                    </div>
                </div>
            </div>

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
                    <div id="testSyncMount"></div>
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

    const editAvatarBtn = root.querySelector('#btnEditAvatar');
    if (editAvatarBtn) {
        editAvatarBtn.addEventListener('click', () => {
            if (!isLoggedIn) {
                showToast('יש להתחבר לחשבון כדי לשנות תמונת פרופיל');
                return;
            }
            openAvatarPickerModal({
                user: state.user,
                profile: state.profile,
                displayName: getFullDisplayName(),
                onNotify: showToast,
                onSave: async ({ avatarType, avatarValue }) => {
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
        });
    }

    const editProfileBtn = root.querySelector('#btnEditProfile');
    if (editProfileBtn) {
        editProfileBtn.addEventListener('click', () => {
            if (!isLoggedIn) {
                showToast('יש להתחבר לחשבון כדי לערוך פרטים');
                return;
            }
            openEditProfileModal(() => renderProfileSettingsView(root));
        });
    }

    const termsBtn = root.querySelector('#btnSettingsTerms');
    if (termsBtn) termsBtn.addEventListener('click', () => openTermsModal());

    const notifMaster = root.querySelector('#toggleNotifMaster');
    const notifOpenShift = root.querySelector('#toggleNotifOpenShift');
    const notifNalt = root.querySelector('#toggleNotifNalt');
    const notifSubRows = root.querySelector('#notifSubRows');
    if (notifMaster) {
        const persistNotif = () => {
            const next = {
                enabled: notifMaster.checked,
                openShiftReminder: notifOpenShift ? notifOpenShift.checked : true,
                naltReminder: notifNalt ? notifNalt.checked : true
            };
            saveNotifPrefs(next);
            if (notifSubRows) notifSubRows.classList.toggle('is-disabled', !next.enabled);
            if (notifOpenShift) notifOpenShift.disabled = !next.enabled;
            if (notifNalt) notifNalt.disabled = !next.enabled;
        };
        notifMaster.addEventListener('change', () => {
            persistNotif();
            showToast(notifMaster.checked ? 'התראות הופעלו (תצוגה מקדימה)' : 'התראות כובו');
        });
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

    if (activeTab === 'admin' && isOwner && typeof window.mountTestSyncCard === 'function') {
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
        btn.addEventListener('click', () => {
            const targetTab = btn.dataset.tab;
            if (targetTab === 'calendar' && state.currentView === 'calendar') {
                const now = new Date();
                const todayMk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                if (state.calendar.monthKey && state.calendar.monthKey !== todayMk) {
                    state.calendar.monthKey = todayMk;
                    state.calendar.filterOpen = false;
                    renderAppShell();
                    return;
                }
            }
            navigateTo(targetTab);
        });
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
    // Enable iOS Safari / PWA :active tap feedback across all buttons
    document.addEventListener('touchstart', () => {}, { passive: true });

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
                state.profile = loadLocalProfile(user.uid);
                const [isInst, cloudProfile] = await Promise.all([
                    checkInstructorPermission(user.uid),
                    fetchUserProfile(user.uid),
                    syncUserData(user),
                    waitForInitialReady(resolveAvatarSrc(user, state.profile))
                ]);
                if (cloudProfile) {
                    state.profile = isTestEnvironment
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
                    saveLocalProfile(user.uid, state.profile);
                }
                state.isInstructor = isInst;
                window.isUserInstructor = isInst;
                recordAppUser(user);
                state.initialized = true;
                if (state.currentView !== 'profile' && state.currentView !== 'admin') state.currentView = 'home';
                renderAppShell();
                hideSplashAfterPaint();
            } else {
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
