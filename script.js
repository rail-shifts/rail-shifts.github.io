import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, setPersistence, browserLocalPersistence, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, getDocs, deleteDoc, getDoc, enableIndexedDbPersistence, disableNetwork, enableNetwork } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyDNq260cSPIXAgbLdYAAU1pvpB-mnHRiZw",
    authDomain: "railway-shifts.firebaseapp.com",
    projectId: "railway-shifts",
    storageBucket: "railway-shifts.firebasestorage.app",
    messagingSenderId: "604151596005",
    appId: "1:604151596005:web:e77d55a4fbc56ea63d650c"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
window.db = db;
window.auth = auth;
window.collection = collection;
window.getDocs = getDocs;
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
    prompt: 'select_account'
});

setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.error("Persistence error:", err);
});

enableIndexedDbPersistence(db).catch((err) => {
    console.log("Offline persistence not available", err);
});

window.currentUser = null;
window.isUserInstructor = false;
const OWNER_UID = "ShasTZArs9Uqddy973BmlW4oP7T2";

const PRESET_NALT_MINUTES = [0, 40, 45, 60, 90, 120, 270];

window.getNaltFieldValue = function(type) {
    const select = document.getElementById('selectNalt' + type);
    const customInput = document.getElementById('customNalt' + type);
    if (!select) return 0;
    if (select.value === 'custom' || select.value === 'custom_val') {
        const raw = customInput ? (customInput.dataset.savedVal || customInput.value) : '';
        return typeof parseInputToMinutes === 'function' ? parseInputToMinutes(raw) : 0;
    }
    return Number(select.value) || 0;
};

window.setNaltFieldUI = function(type, mins) {
    const select = document.getElementById('selectNalt' + type);
    const customInput = document.getElementById('customNalt' + type);
    if (!select) return;
    
    mins = Number(mins) || 0;
    const customOpt = select.querySelector('option[value="custom"]');
    let customValOpt = select.querySelector('option[value="custom_val"]');

    if (PRESET_NALT_MINUTES.includes(mins)) {
        if (customValOpt) customValOpt.remove();
        select.value = String(mins);
        if (customOpt) customOpt.textContent = 'אחר...';
        if (customInput) {
            customInput.style.display = 'none';
            customInput.value = '';
            delete customInput.dataset.savedVal;
        }
        select.style.display = 'block';
    } else {
        const formatted = formatMinutesToDisplay(mins);
        if (!customValOpt) {
            customValOpt = document.createElement('option');
            customValOpt.value = 'custom_val';
            if (customOpt) {
                select.insertBefore(customValOpt, customOpt);
            } else {
                select.appendChild(customValOpt);
            }
        }
        customValOpt.textContent = formatted + ' (' + mins + ' דק׳)';
        if (customInput) {
            customInput.dataset.savedVal = formatted;
            customInput.value = formatted;
            customInput.style.display = 'none';
        }
        if (customOpt) customOpt.textContent = 'אחר...';
        select.value = 'custom_val';
        select.style.display = 'block';
    }
};

window.triggerGoogleSignIn = async function() {
    try {
        await signInWithPopup(auth, googleProvider);
    } catch (error) {
        console.error("שגיאה בתהליך ההתחברות:", error);
        if (error.code === 'auth/popup-blocked') {
            alert('החלון הקופץ נחסם על ידי הדפדפן. אנא אפשר חלונות קופצים עבור אתר זה.');
        }
    }
};

async function checkInstructorPermission(uid) {
    try {
        if (uid === OWNER_UID) {
            const localOverride = localStorage.getItem('owner_instructor_override');
            if (localOverride !== null) {
                window.isUserInstructor = (localOverride === 'true');
            } else {
                window.isUserInstructor = true;
            }
            return;
        }
        const instructorDocRef = doc(db, 'instructors', uid);
        const instructorSnap = await getDoc(instructorDocRef);
        
        if (instructorSnap.exists() && instructorSnap.data().active === true) {
            window.isUserInstructor = true;
        } else {
            window.isUserInstructor = false;
        }
    } catch (e) {
        console.error("שגיאה בבדיקת הרשאות מדריך:", e);
        window.isUserInstructor = false;
    }
}

window.toggleOwnerInstructorMode = function(isChecked) {
    if (!window.currentUser || window.currentUser.uid !== OWNER_UID) return;
    window.isUserInstructor = isChecked;
    localStorage.setItem('owner_instructor_override', isChecked ? 'true' : 'false');
    if (typeof updateActiveShiftUI === 'function') {
        updateActiveShiftUI();
    }
};

async function checkIfGoogleDefaultAvatar(url) {
    if (!url) return true;
    if (url.includes('default-user')) return true;

    try {
        // בדיקת גודל קובץ: תמונת אות ברירת מחדל ~3KB, תמונה אמיתית בד"כ 8KB+
        const response = await fetch(url, { referrerPolicy: 'no-referrer' });
        if (!response.ok) return true;
        const blob = await response.blob();
        // סף 5000 בייטים (5KB) – מתחת: ברירת מחדל, מעל: תמונה אמיתית
        return blob.size < 5000;
    } catch (e) {
        // בשגיאת רשת – נניח שהיא תמונה אמיתית ונציג אותה
        return false;
    }
}



onAuthStateChanged(auth, async (user) => {
    window.currentUser = user;
    const btnText = document.getElementById('authBtnText');
    const authContainer = document.getElementById('headerAuthContainer');
    const authCircle = document.getElementById('headerAuthCircle');

    if (user) {
        const displayName = user.displayName ? user.displayName.split(' ')[0] : 'מחובר';
        btnText.textContent = displayName;
        authContainer.classList.add('logged-in');

        if (authCircle) {
            if (user.photoURL) {
                const cached = localStorage.getItem(`gphoto_${user.uid}`);
                if (cached === '0') {
                    // Cached: confirmed real photo → show it
                    authCircle.innerHTML = `<img src="${user.photoURL}" alt="" class="header-auth-avatar-img" referrerpolicy="no-referrer">`;
                } else {
                    // Default icon (either cached as default, or no cache yet)
                    authCircle.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>`;
                    // If no cache yet, run canvas check in background for future reloads
                    if (cached === null) {
                        checkIfGoogleDefaultAvatar(user.photoURL).then(isDefault => {
                            localStorage.setItem(`gphoto_${user.uid}`, isDefault ? '1' : '0');
                            if (!isDefault) {
                                const circle = document.getElementById('headerAuthCircle');
                                if (circle) circle.innerHTML = `<img src="${user.photoURL}" alt="" class="header-auth-avatar-img" referrerpolicy="no-referrer">`;
                            }
                        });
                    }
                }
            } else {
                authCircle.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>`;
            }
        }
        
        await checkInstructorPermission(user.uid);
        await handleUserAuthenticationSync(user.uid);

        try {
            await setDoc(doc(db, 'app_users', user.uid), {
                email: user.email || 'לא ידוע',
                name: user.displayName || 'משתמש',
                photoURL: user.photoURL || '',
                lastLogin: new Date().toISOString()
            }, { merge: true });
        } catch (err) {
            console.error("Error logging user:", err);
        }

    } else {
        window.isUserInstructor = false;
        btnText.textContent = 'לא מחובר';
        authContainer.classList.remove('logged-in');
        if (authCircle) {
            authCircle.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>`;
        }
        loadLocalShifts();
    }
});

const isTestEnvironment = window.location.hostname.includes('vercel.app') || window.location.hostname === 'localhost';

function mergeCloudAndLocalShifts(cloudShifts = [], localShifts = [], nowMs = Date.now()) {
    const cloudIds = new Set((cloudShifts || []).map(s => String(s.id)));
    const merged = Array.isArray(cloudShifts) ? [...cloudShifts] : [];

    const extraLocalShifts = (localShifts || []).filter(s => {
        if (!s || !s.id || cloudIds.has(String(s.id))) return false;
        const isActive = s.startTime && !s.endTime;
        const isRecentlyCreated = s.startTimestamp && (nowMs - s.startTimestamp < 300000);
        return isActive || isRecentlyCreated;
    });

    if (extraLocalShifts.length > 0) {
        merged.unshift(...extraLocalShifts);
    }

    return {
        mergedShifts: merged,
        extraLocalShifts: extraLocalShifts
    };
}
window.mergeCloudAndLocalShifts = mergeCloudAndLocalShifts;

async function handleUserAuthenticationSync(uid) {
    if (isTestEnvironment) {
        console.log('[Test Mode] Isolated environment: Cloud shifts sync disabled. Preserving local shifts.');
        let localShifts = JSON.parse(localStorage.getItem('railway_shifts') || '[]');
        window.shifts = localShifts;
        refreshUIAfterSync();
        return;
    }
    try {
        const shiftsRef = collection(db, 'users', uid, 'shifts');
        const snapshot = await getDocs(shiftsRef);
        let cloudShifts = [];
        snapshot.forEach(docSnap => {
            cloudShifts.push(docSnap.data());
        });

        let localShifts = JSON.parse(localStorage.getItem('railway_shifts') || '[]');
        let currentMemShifts = Array.isArray(window.shifts) && window.shifts.length > 0 ? window.shifts : localShifts;
        let combinedLocal = [...currentMemShifts];
        for (let ls of localShifts) {
            if (!combinedLocal.some(s => String(s.id) === String(ls.id))) {
                combinedLocal.push(ls);
            }
        }

        let lastUser = localStorage.getItem('railway_last_user');
        let isSameUser = (lastUser === uid);

        if (isSameUser) {
            const { mergedShifts, extraLocalShifts } = mergeCloudAndLocalShifts(cloudShifts, combinedLocal);

            if (extraLocalShifts.length > 0) {
                for (let extraShift of extraLocalShifts) {
                    try {
                        await setDoc(doc(db, 'users', uid, 'shifts', String(extraShift.id)), extraShift);
                    } catch (e) {
                        console.error('Failed to sync local shift to cloud:', e);
                    }
                }
            }

            window.shifts = mergedShifts.length > 0 ? mergedShifts : combinedLocal;
            autoSortShiftsArray(window.shifts);
            localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
            localStorage.setItem('railway_last_user', uid);
            refreshUIAfterSync();
            return;
        }

        if (cloudShifts.length > 0 && localShifts.length === 0) {
            window.shifts = cloudShifts;
            autoSortShiftsArray(window.shifts);
            localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
            localStorage.setItem('railway_last_user', uid);
            refreshUIAfterSync();
        }
        else if (cloudShifts.length > 0 && localShifts.length > 0) {
            showSmartAlertDialog(
                'התנגשות נתונים',
                'נמצאו משמרות מקומיות במכשיר זה וגם משמרות שמורות בענן. האם ברצונך לטעון את נתוני הענן (ולמחוק את המידע המקומי), או להשאיר את המידע המקומי?',
                'טען ענן (דרוס מקומי)',
                'השאר מידע מקומי',
                () => {
                    window.shifts = cloudShifts;
                    autoSortShiftsArray(window.shifts);
                    localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
                    localStorage.setItem('railway_last_user', uid);
                    refreshUIAfterSync();
                },
                () => {
                    window.shifts = localShifts;
                    localStorage.setItem('railway_last_user', uid);
                    (async () => {
                        for (let shift of localShifts) {
                            await setDoc(doc(db, 'users', uid, 'shifts', String(shift.id)), shift);
                        }
                    })();
                    refreshUIAfterSync();
                }
            );
        }
        else if (cloudShifts.length === 0 && localShifts.length > 0) {
            showSmartAlertDialog(
                'גיבוי נתונים מקומיים',
                'נמצאו משמרות שהוזנו במכשיר זה. האם ברצונך לגבות אותן אל תוך חשבון ה-Google שלך?',
                'גבה לענן',
                'דלג',
                async () => {
                    for (let shift of localShifts) {
                        await setDoc(doc(db, 'users', uid, 'shifts', String(shift.id)), shift);
                    }
                    window.shifts = localShifts;
                    localStorage.setItem('railway_last_user', uid);
                    refreshUIAfterSync();
                },
                () => {
                    window.shifts = localShifts;
                    localStorage.setItem('railway_last_user', uid);
                    refreshUIAfterSync();
                }
            );
        }
        else {
            window.shifts = [];
            localStorage.setItem('railway_last_user', uid);
            refreshUIAfterSync();
        }
    } catch (e) {
        console.error("Sync error during auth:", e);
        loadLocalShifts();
    }
}

function refreshUIAfterSync() {
    if (typeof renderShifts === 'function' && currentView === 'history') {
        renderShifts();
    }
    if (typeof updateActiveShiftUI === 'function') {
        updateActiveShiftUI();
    }
}

window.goToProfileView = function() {
    window.closeUserMenu();
    if (window.currentUser) {
        document.getElementById('profileName').textContent = window.currentUser.displayName || 'משתמש רכבת';
        document.getElementById('profileEmail').textContent = window.currentUser.email || 'לא זמין';
        
        const ownerBtn = document.getElementById('ownerAdminBtnContainer');
        const ownerToggleContainer = document.getElementById('ownerInstructorToggleContainer');

        if (window.currentUser.uid === OWNER_UID) {
            ownerBtn.style.display = 'block';
            ownerToggleContainer.style.display = 'block';
            document.getElementById('ownerInstructorToggle').checked = window.isUserInstructor;
        } else {
            ownerBtn.style.display = 'none';
            ownerToggleContainer.style.display = 'none';
        }

        populateProfileMonthSelector();
        updateProfileSummaryData();
    }
    navigateTo('profile');
};

window.openSettingsModal = function() {
    window.closeUserMenu();
    document.getElementById('settingsModal').classList.add('open');
};

window.closeSettingsModal = function() {
    document.getElementById('settingsModal').classList.remove('open');
    window.closeUserMenu();
};

window.confirmSignOut = function() {
    window.closeUserMenu();

    showSmartAlertDialog(
        'התנתקות מהמערכת',
        'האם אתה בטוח שברצונך להתנתק? (הנתונים במכשיר יאופסו, אך ישארו שמורים בענן).',
        'התנתק',
        'ביטול',
        async () => {
            try {
                await signOut(auth);
                window.isUserInstructor = false;
                if (!isTestEnvironment) {
                    window.shifts = [];
                    localStorage.removeItem('railway_shifts');
                    localStorage.removeItem('railway_last_user');
                } else {
                    console.log('[Test Mode] Isolated environment: Preserving local shifts on logout.');
                }
                refreshUIAfterSync();
            } catch (error) {
                console.error("Sign out error:", error);
            }
        },
        () => {}
    );
};

window.loadLocalShifts = function() {
    window.shifts = JSON.parse(localStorage.getItem('railway_shifts') || '[]');
    if (typeof renderShifts === 'function' && currentView === 'history') {
        renderShifts();
    }
    if (typeof updateActiveShiftUI === 'function') {
        updateActiveShiftUI();
    }
};

window.saveShiftToCloudAndLocal = async function(shiftObj) {
    localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
    
    if (window.currentUser && !isTestEnvironment) {
        localStorage.setItem('railway_last_user', window.currentUser.uid);
        try {
            await setDoc(doc(db, 'users', window.currentUser.uid, 'shifts', String(shiftObj.id)), shiftObj);
        } catch (e) {
            console.error("Cloud save failed:", e);
        }
    }
};

window.deleteShiftFromCloudAndLocal = async function(shiftId) {
    localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
    
    if (window.currentUser && !isTestEnvironment) {
        try {
            await deleteDoc(doc(db, 'users', window.currentUser.uid, 'shifts', String(shiftId)));
        } catch (e) {
            console.error("Cloud delete failed:", e);
        }
    }
};

window.loadAdminUsersList = async function() {
    const listContainer = document.getElementById('adminUsersList');
    if (!listContainer) return;

    if (!listContainer.querySelector('.admin-user-card')) {
        listContainer.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 20px;">טוען משתמשים...</div>';
    }

    try {
        const usersSnap = await getDocs(collection(db, 'app_users'));
        const instructorsSnap = await getDocs(collection(db, 'instructors'));

        let instructorsMap = {};
        instructorsSnap.forEach(docSnap => {
            instructorsMap[docSnap.id] = docSnap.data().active === true;
        });

        let usersData = [];
        usersSnap.forEach(docSnap => {
            const uId = docSnap.id;
            if (uId === OWNER_UID) return;
            usersData.push({ id: uId, ...docSnap.data(), isInstructor: Boolean(instructorsMap[uId]) });
        });

        if (usersData.length === 0) {
            listContainer.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 20px;">אין עדיין משתמשים נוספים במערכת</div>';
            return;
        }

        listContainer.innerHTML = usersData.map(u => buildAdminUserCard(u)).join('');

    } catch (err) {
        console.error("Error loading users:", err);
        listContainer.innerHTML = '<div style="text-align: center; color: var(--accent-red); padding: 20px;">שגיאה בטעינת משתמשים</div>';
    }
};

function buildEmailMaskHTML(email) {
    if (!email || !email.includes('@')) {
        return `<span class="admin-unified-email">${email || 'לא ידוע'}</span>`;
    }
    const atIdx = email.indexOf('@');
    const local = email.substring(0, atIdx);
    const domain = email.substring(atIdx);
    
    let keepStart, keepEnd;
    if (local.length <= 3) {
        keepStart = 1;
        keepEnd = 0;
    } else {
        keepStart = Math.min(3, Math.ceil(local.length / 3));
        keepEnd = local.length > 6 ? 2 : 1;
    }
    
    const prefix = local.substring(0, keepStart);
    const hiddenPart = local.substring(keepStart, local.length - keepEnd);
    const suffix = local.substring(local.length - keepEnd) + domain;
    const stars = '*'.repeat(Math.max(1, hiddenPart.length));

    return `<span class="admin-unified-email"><span class="email-prefix">${prefix}</span><span class="censored-mask" data-stars="${stars}">${hiddenPart}</span><span class="email-suffix">${suffix}</span></span>`;
}

function buildAdminUserCard(user) {
    const roleLabel = user.isInstructor ? 'מדריך' : 'משתמש רגיל';
    const roleBadgeBg = user.isInstructor ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.1)';
    const roleColor = user.isInstructor ? 'var(--accent-green)' : 'var(--text-muted)';
    const emailSafe = (user.email || '').replace(/'/g, "\\'");
    const uidSafe = user.id.replace(/'/g, "\\'");
    const emailMaskHTML = buildEmailMaskHTML(user.email || 'לא ידוע');

    const copySvg = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>';
    const gearOutlineSvg = '<svg width="18" height="18" viewBox="0 0 24 24"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>';
    const capSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3L1 9l4 2.18v6L12 21l7-3.82v-6l2-1.09V17h2V9L12 3zm6.82 6L12 12.72 5.18 9 12 5.28 18.82 9zM17 15.99l-5 2.73-5-2.73v-3.72L12 15l5-2.73v3.72z"/></svg>';

    return `
        <div class="admin-user-card" data-uid="${user.id}">
            <div class="admin-user-header" onclick="toggleAdminCard('${uidSafe}')">
                <div class="admin-email-wrap">
                    ${emailMaskHTML}
                    <button class="btn-secondary copy-icon-btn admin-email-copy-btn" onclick="navigator.clipboard.writeText('${emailSafe}'); event.stopPropagation();" title="העתק מייל">${copySvg}</button>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span class="admin-indicator-icon ${user.isInstructor ? 'active-instructor' : 'inactive-user'}" title="${roleLabel}">
                        ${capSvg}
                    </span>
                    <svg class="admin-chevron" width="18" height="18" viewBox="0 0 24 24"><path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>
                </div>
            </div>
            <div class="admin-user-body" id="admin-body-${user.id}">
                <div class="admin-user-row2">
                    <div style="display: flex; align-items: center; gap: 6px; min-width: 0;">
                        <span style="font-size: 0.72rem; color: var(--text-muted); font-family: monospace; direction: ltr; overflow: hidden; text-overflow: ellipsis;">${user.id}</span>
                        <button class="btn-secondary copy-icon-btn" onclick="navigator.clipboard.writeText('${uidSafe}'); event.stopPropagation();" title="העתק UID">${copySvg}</button>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span class="admin-role-badge" style="font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; background: ${roleBadgeBg}; color: ${roleColor}; white-space: nowrap;">
                            ${roleLabel}
                        </span>
                        <button class="admin-perm-btn" onclick="openPermModal('${uidSafe}', '${emailSafe}', ${user.isInstructor}); event.stopPropagation();" title="ניהול הרשאה">
                            ${gearOutlineSvg}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;
}

window.toggleAdminCard = function(uid) {
    const allBodies = document.querySelectorAll('.admin-user-body');
    const allCards = document.querySelectorAll('.admin-user-card');
    const targetBody = document.getElementById('admin-body-' + uid);
    const targetCard = document.querySelector('.admin-user-card[data-uid="' + uid + '"]');
    if (!targetCard || !targetBody) return;

    const isOpen = targetCard.classList.contains('open');

    allBodies.forEach(b => { b.style.maxHeight = '0'; });
    allCards.forEach(c => c.classList.remove('open'));

    if (!isOpen) {
        targetCard.classList.add('open');
        targetBody.style.maxHeight = targetBody.scrollHeight + 'px';
    }
};

window.openPermModal = function(uid, email, isInstructor) {
    document.getElementById('permModalEmail').textContent = email;
    const toggle = document.getElementById('permToggle');
    toggle.checked = isInstructor;
    document.getElementById('adminPermModal').setAttribute('data-uid', uid);
    document.getElementById('adminPermModal').classList.add('open');
    updatePermToggleLabel(isInstructor);
};

window.closePermModal = function() {
    document.getElementById('adminPermModal').classList.remove('open');
};

window.onPermToggleChange = function(isChecked) {
    updatePermToggleLabel(isChecked);
};

function updatePermToggleLabel(isInstructor) {
    const labelInstructor = document.getElementById('permLabelRight');
    const labelRegular = document.getElementById('permLabelLeft');
    if (isInstructor) {
        labelRegular.style.opacity = '0.35';
        labelRegular.style.fontWeight = '400';
        labelRegular.style.color = 'var(--text-main)';
        labelInstructor.style.opacity = '1';
        labelInstructor.style.fontWeight = '700';
        labelInstructor.style.color = 'var(--accent-green)';
    } else {
        labelRegular.style.opacity = '1';
        labelRegular.style.fontWeight = '700';
        labelRegular.style.color = 'var(--text-main)';
        labelInstructor.style.opacity = '0.35';
        labelInstructor.style.fontWeight = '400';
        labelInstructor.style.color = 'var(--text-main)';
    }
}

window.savePermChange = async function() {
    const modal = document.getElementById('adminPermModal');
    const uid = modal.getAttribute('data-uid');
    const isChecked = document.getElementById('permToggle').checked;
    
    closePermModal();

    // עדכון מיידי של הכרטיס ב-DOM ללא הבהוב או סגירת כרטיסים
    const card = document.querySelector(`.admin-user-card[data-uid="${uid}"]`);
    if (card) {
        const badge = card.querySelector('.admin-role-badge');
        if (badge) {
            badge.textContent = isChecked ? 'מדריך' : 'משתמש רגיל';
            badge.style.background = isChecked ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.1)';
            badge.style.color = isChecked ? 'var(--accent-green)' : 'var(--text-muted)';
        }
        const cap = card.querySelector('.admin-indicator-icon');
        if (cap) {
            cap.className = `admin-indicator-icon ${isChecked ? 'active-instructor' : 'inactive-user'}`;
            cap.title = isChecked ? 'מדריך' : 'משתמש רגיל';
        }
        const permBtn = card.querySelector('.admin-perm-btn');
        if (permBtn) {
            const currentEmail = card.querySelector('.admin-unified-email')?.textContent || '';
            permBtn.setAttribute('onclick', `openPermModal('${uid}', '${currentEmail.replace(/'/g, "\\'")}', ${isChecked}); event.stopPropagation();`);
        }
    }

    try {
        await setDoc(doc(db, 'instructors', uid), { active: isChecked }, { merge: true });
    } catch (err) {
        console.error("Error updating instructor:", err);
        showErrorDialog('שגיאה בעדכון ההרשאה');
        loadAdminUsersList();
    }
};



(function generateAppIcon() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#132247');
    grad.addColorStop(1, '#060b16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    function drawPoly(points, fillStyle, strokeStyle, lineWidth) {
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) {
            ctx.lineTo(points[i][0], points[i][1]);
        }
        ctx.closePath();
        if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
        if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
    }

    const ties = [
        { top: [[186, 306], [326, 306], [332, 314], [180, 314]], front: [[180, 314], [332, 314], [332, 320], [180, 320]], strokeWidth: 1.5 },
        { top: [[164, 338], [348, 338], [356, 348], [156, 348]], front: [[156, 348], [356, 348], [356, 356], [156, 356]], strokeWidth: 1.8 },
        { top: [[136, 378], [376, 378], [388, 392], [124, 392]], front: [[124, 392], [388, 392], [388, 402], [124, 402]], strokeWidth: 2.2 },
        { top: [[98, 428], [414, 428], [430, 446], [82, 446]], front: [[82, 446], [430, 446], [430, 460], [82, 460]], strokeWidth: 2.6 }
    ];

    ties.forEach(tie => {
        const topGrad = ctx.createLinearGradient(0, tie.top[0][1], 0, tie.top[2][1]);
        topGrad.addColorStop(0, '#3a558a');
        topGrad.addColorStop(1, '#2c426f');
        drawPoly(tie.top, topGrad, 'rgba(0, 229, 255, 0.45)', tie.strokeWidth);

        const frontGrad = ctx.createLinearGradient(0, tie.front[0][1], 0, tie.front[2][1]);
        frontGrad.addColorStop(0, '#1e2e4e');
        frontGrad.addColorStop(1, '#141f36');
        drawPoly(tie.front, frontGrad, null);
    });

    const railGrad = ctx.createLinearGradient(0, 290, 0, 465);
    railGrad.addColorStop(0, '#00e5ff');
    railGrad.addColorStop(1, '#0077ff');

    drawPoly([[194, 290], [206, 290], [120, 465], [102, 465]], railGrad, null);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(194, 290); ctx.lineTo(102, 465); ctx.stroke();

    drawPoly([[306, 290], [318, 290], [410, 465], [392, 465]], railGrad, null);
    ctx.beginPath(); ctx.moveTo(318, 290); ctx.lineTo(410, 465); ctx.stroke();

    ctx.fillStyle = '#132247'; ctx.strokeStyle = '#00d2ff'; ctx.lineWidth = 12; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(165, 110); ctx.bezierCurveTo(165, 65, 200, 50, 256, 50);
    ctx.bezierCurveTo(312, 50, 347, 65, 347, 110); ctx.lineTo(360, 250);
    ctx.bezierCurveTo(360, 278, 335, 292, 256, 292); ctx.bezierCurveTo(177, 292, 152, 278, 152, 250);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#080e1d'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(188, 115); ctx.bezierCurveTo(188, 95, 210, 82, 256, 82);
    ctx.bezierCurveTo(302, 82, 324, 95, 324, 115); ctx.lineTo(332, 172); ctx.lineTo(180, 172);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#00d2ff';
    ctx.beginPath(); ctx.arc(202, 242, 14, 0, Math.PI * 2); ctx.arc(310, 242, 14, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#10b981'; ctx.fillRect(230, 233, 52, 18);

    ctx.fillStyle = '#080e1d'; ctx.strokeStyle = '#00d2ff'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(365, 365, 76, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = 'rgba(0, 210, 255, 0.08)';
    ctx.beginPath(); ctx.arc(365, 365, 66, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(365, 315); ctx.lineTo(365, 365); ctx.lineTo(408, 365); ctx.stroke();

    ctx.fillStyle = '#00d2ff';
    ctx.beginPath(); ctx.arc(365, 365, 6.5, 0, Math.PI * 2); ctx.fill();

    const iconUrl = canvas.toDataURL('image/png');
    document.getElementById('dynamic-touch-icon').href = iconUrl;
    document.getElementById('dynamic-favicon').href = iconUrl;
})();

window.shifts = JSON.parse(localStorage.getItem('railway_shifts') || '[]');
let currentView = sessionStorage.getItem('railway_active_view') || 'clock';
let isSelectionMode = false;
let isSortingMode = false;
let isMultiPanelMode = false; 
let selectedShiftIds = new Set();
let draggedElement = null;
let activeMonthKey = ''; 
let isCompactShiftView = localStorage.getItem('shifts_compact_view_active') === 'true';
let shouldScrollToToday = false;

window.toggleCompactShiftView = function() {
    isCompactShiftView = !isCompactShiftView;
    localStorage.setItem('shifts_compact_view_active', isCompactShiftView ? 'true' : 'false');
    updateCompactPreviewButtonUI();
    if (currentView === 'history') {
        shouldScrollToToday = true;
        renderShifts();
    }
    showToast(isCompactShiftView ? 'תצוגת יומן: הופעלה רשימה קומפקטית' : 'תצוגת יומן: כרטיסיות רגילות');
};

window.updateCompactPreviewButtonUI = function() {
    const navBtn = document.getElementById('btnToggleCompactView');
    if (navBtn) {
        if (isCompactShiftView) {
            navBtn.classList.add('is-compact-active');
            navBtn.setAttribute('title', 'תצוגת יומן: רשימה קומפקטית (לחץ למעבר לכרטיסיות)');
        } else {
            navBtn.classList.remove('is-compact-active');
            navBtn.setAttribute('title', 'תצוגת יומן: כרטיסיות רגילות (לחץ למעבר לרשימה)');
        }
    }
    const btn = document.getElementById('btnToggleCompactPreview');
    const label = document.getElementById('compactPreviewLabel');
    if (btn && label) {
        if (isCompactShiftView) {
            btn.classList.add('is-compact-active');
            label.textContent = 'תצוגת יומן: רשימה קומפקטית (חדש)';
        } else {
            btn.classList.remove('is-compact-active');
            label.textContent = 'תצוגת יומן: כרטיסיות רגילות';
        }
    }
};

const bottomNav = document.getElementById('bottomNav');
const navIndicator = document.getElementById('navIndicator');
let isNavDragging = false;
let navTouchActive = false; 
let navStartX = 0;
let navStartY = 0;
let navCurrentOffsetPx = 0;
let navHasMoved = false;

function getIndicatorDimensions() {
    if (!bottomNav) return { width: 83, dist: 92 };
    const innerWidth = bottomNav.clientWidth - 10;
    const indicatorWidth = Math.round(innerWidth / 2) - 4;
    const dist = innerWidth - indicatorWidth;
    return { width: indicatorWidth, dist: dist };
}

function getNavDistance() {
    return getIndicatorDimensions().dist;
}

if (bottomNav) {
    bottomNav.addEventListener('touchstart', (e) => {
        const wrap = document.getElementById('toolsDrawerWrap');
        if (wrap && wrap.classList.contains('open')) {
            window.toggleToolsDrawer(false);
            navTouchActive = false;
            navHasMoved = true;
            isNavDragging = false;
            return;
        }

        const target = e.target;
        if (target.closest('#btnNavAddShift')) {
            navTouchActive = false;
            isNavDragging = false;
            return;
        }

        navTouchActive = true;
        navHasMoved = false;
        navStartX = e.touches[0].clientX;
        navStartY = e.touches[0].clientY;
        
        const isValidTouchStart = target.closest('.nav-indicator') || target.closest('.nav-tab');
        
        if (isValidTouchStart && bottomNav.contains(target)) {
            isNavDragging = true;
            const actionBtn = document.getElementById('btnNavAddShift');
            if (actionBtn) {
                actionBtn.style.pointerEvents = 'none';
                actionBtn.classList.remove('pressed');
            }
            if (navIndicator) navIndicator.style.transition = 'none';
            const dist = getNavDistance();
            navCurrentOffsetPx = (currentView === 'history') ? dist : 0;
        } else {
            isNavDragging = false;
        }
    }, { passive: true });

    bottomNav.addEventListener('touchmove', (e) => {
        if (!navTouchActive) return;
        const deltaX = e.touches[0].clientX - navStartX;
        const deltaY = e.touches[0].clientY - navStartY;
        
        if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) {
            navHasMoved = true;
        }

        if (!isNavDragging) return;
        if (e.cancelable) e.preventDefault();
        
        const dist = getNavDistance();
        if (dist === 0) return;
        
        let newOffset = navCurrentOffsetPx - deltaX;
        newOffset = Math.max(0, Math.min(dist, newOffset));
        
        if (navIndicator) navIndicator.style.transform = 'translateX(-' + newOffset + 'px)';
    }, { passive: false });

    bottomNav.addEventListener('touchend', (e) => {
        if (!navTouchActive) return;
        navTouchActive = false;
        
        const actionBtn = document.getElementById('btnNavAddShift');
        if (actionBtn) {
            actionBtn.style.pointerEvents = '';
            actionBtn.classList.remove('pressed');
            actionBtn.blur();
        }
        if (document.activeElement && document.activeElement.blur) {
            document.activeElement.blur();
        }
        
        if (!navHasMoved) {
            isNavDragging = false;
            return; 
        }

        if (isNavDragging) {
            isNavDragging = false;
            const touch = e.changedTouches[0];
            const deltaX = touch.clientX - navStartX;
            const dist = getNavDistance();
            let finalOffset = navCurrentOffsetPx - deltaX;

            if (finalOffset > dist * 0.5) {
                window.navigateTo('history', false); 
            } else {
                window.navigateTo('clock', false); 
            }
        }
    });

    bottomNav.addEventListener('touchcancel', () => {
        navTouchActive = false;
        isNavDragging = false;
        const actionBtn = document.getElementById('btnNavAddShift');
        if (actionBtn) {
            actionBtn.style.pointerEvents = '';
            actionBtn.classList.remove('pressed');
            actionBtn.blur();
        }
        updateIndicatorPosition(true);
    });
}

window.refreshApp = async function() {
    const icon = document.querySelector('.rail-icon-svg');
    if (icon) icon.classList.add('refreshing');

    try {
        sessionStorage.setItem('railway_active_view', 'clock');
    } catch (e) {}

    if ('serviceWorker' in navigator) {
        try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) await reg.update();
        } catch (e) {
            console.warn('SW update check notice:', e);
        }
    }

    setTimeout(() => {
        window.location.href = window.location.origin + window.location.pathname;
    }, 250);
};

window.handleNavClick = function(target) {
    const wrap = document.getElementById('toolsDrawerWrap');
    if (wrap && wrap.classList.contains('open')) {
        window.toggleToolsDrawer(false);
        return;
    }
    if (navHasMoved) return; 
    window.navigateTo(target);
};

function updateIndicatorPosition(animate = true) {
    if (!navIndicator || !bottomNav) return;
    const { width, dist } = getIndicatorDimensions();
    
    navIndicator.style.width = width + 'px';
    navIndicator.style.transition = animate ? 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), width 0.2s' : 'none';
    
    if (currentView === 'history') {
        navIndicator.style.transform = 'translateX(-' + dist + 'px)'; 
    } else {
        navIndicator.style.transform = 'translateX(0px)'; 
    }
}

window.addEventListener('resize', () => updateIndicatorPosition(false));

window.navigateTo = function(viewName, closeMenu = true) {
    // בדיקת הרשאה: רק ה-Owner רשאי לגשת לדף הניהול
    if (viewName === 'admin') {
        if (!window.currentUser || window.currentUser.uid !== OWNER_UID) {
            console.warn('גישה נדחתה לפאנל הניהול.');
            viewName = 'clock';
        }
    }

    currentView = viewName;
    sessionStorage.setItem('railway_active_view', viewName);

    window.closeUserMenu();
    const toolsWrap = document.getElementById('toolsDrawerWrap');
    if (toolsWrap) toolsWrap.classList.remove('open');

    const authContainer = document.getElementById('headerAuthContainer');
    if (authContainer) {
        if (viewName === 'profile' || viewName === 'admin') {
            authContainer.classList.add('disabled-profile');
        } else {
            authContainer.classList.remove('disabled-profile');
        }
    }

    document.getElementById('viewClock').style.display = (viewName === 'clock') ? 'flex' : 'none';
    document.getElementById('viewHistory').style.display = (viewName === 'history') ? 'flex' : 'none';
    document.getElementById('viewProfile').style.display = (viewName === 'profile') ? 'flex' : 'none';
    document.getElementById('viewAdmin').style.display = (viewName === 'admin') ? 'flex' : 'none';
    document.body.classList.toggle('view-history', viewName === 'history');

    if (viewName !== 'history') {
        if (typeof isSelectionMode !== 'undefined' && isSelectionMode) toggleSelectionMode();
        if (typeof isSortingMode !== 'undefined' && isSortingMode) toggleSortingMode();
    }

    const bottomNavEl = document.getElementById('bottomNav').closest('.bottom-nav-wrapper');
    if (viewName === 'profile' || viewName === 'admin') {
        bottomNavEl.style.display = 'none'; 
    } else {
        bottomNavEl.style.display = 'flex';
        document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
        const targetTab = document.querySelector('.nav-tab[data-target="' + viewName + '"]');
        if (targetTab) targetTab.classList.add('active');
    }

    const toolsWrapEl = document.getElementById('toolsDrawerWrap');
    if (viewName === 'history') {
        if (toolsWrapEl) toolsWrapEl.style.display = 'block';
    } else {
        if (toolsWrapEl) toolsWrapEl.style.display = 'none';
    }

    requestAnimationFrame(() => updateIndicatorPosition(true));
    updateActiveShiftUI(); 

    if (viewName === 'history') {
        shouldScrollToToday = true;
        renderShifts();
    }

    if (viewName === 'admin') {
        loadAdminUsersList();
    }
};

window.updateBodyScrollLock = function() {
    const hasOpenModal = document.querySelector(
        '.modal-overlay.open, .error-dialog-overlay.open, .perm-modal-overlay.open, .menu-backdrop.open, .tools-drawer-backdrop.open'
    );
    if (hasOpenModal) {
        document.body.classList.add('modal-open');
    } else {
        document.body.classList.remove('modal-open');
    }
};

window.toggleToolsDrawer = function(forceState) {
    const wrap = document.getElementById('toolsDrawerWrap');
    const backdrop = document.getElementById('toolsDrawerBackdrop');
    const navWrapper = document.querySelector('.bottom-nav-wrapper');
    if (!wrap) return;

    const isOpen = typeof forceState === 'boolean' ? forceState : !wrap.classList.contains('open');
    if (isOpen) {
        wrap.classList.add('open');
        if (backdrop) backdrop.classList.add('open');
        if (navWrapper) navWrapper.classList.add('tools-open');
    } else {
        wrap.classList.remove('open');
        if (backdrop) backdrop.classList.remove('open');
        if (navWrapper) navWrapper.classList.remove('tools-open');
        window._blockShiftClickUntil = Date.now() + 500;
    }
    window.updateBodyScrollLock();
};

window.closeToolsDrawer = function(e) {
    if (e) {
        e.stopPropagation();
        e.preventDefault();
    }
    window.toggleToolsDrawer(false);
};

let statusBubbleTimer = null;

function showStatusBubbleToast(msg) {
    const toast = document.getElementById('statusBubbleToast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (statusBubbleTimer) {
        clearTimeout(statusBubbleTimer);
    }
    statusBubbleTimer = setTimeout(() => {
        toast.classList.remove('show');
        statusBubbleTimer = null;
    }, 2200);
}

// ---------------------------------------------------------
// פונקציות גלובליות נדרשות
// ---------------------------------------------------------
window.closeUserMenu = function(e) {
    if(e) {
        e.stopPropagation();
        e.preventDefault();
    }
    const dropdown = document.getElementById('userDropdownMenu');
    const backdrop = document.getElementById('menuBackdrop');
    const authContainer = document.getElementById('headerAuthContainer');
    if (dropdown) dropdown.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    if (authContainer) authContainer.classList.remove('menu-open');
    document.body.classList.remove('user-menu-open');
    window.updateBodyScrollLock();
};

window.handleAuthClick = async function(event) {
    event.stopPropagation();
    if (currentView === 'profile' || currentView === 'admin') return;

    const dropdown = document.getElementById('userDropdownMenu');
    const backdrop = document.getElementById('menuBackdrop');
    const authContainer = document.getElementById('headerAuthContainer');
    if (!dropdown) return;

    const isOpen = dropdown.classList.contains('open');
    if (isOpen) {
        window.closeUserMenu();
        return;
    }

    if (window.currentUser) {
        dropdown.innerHTML = `
            <button class="dropdown-item" onclick="goToProfileView()">
                <svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
                <span>פרופיל אישי</span>
            </button>
            <button class="dropdown-item" onclick="openSettingsModal()">
                <svg viewBox="0 0 24 24"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>
                <span>הגדרות</span>
            </button>
            <div class="dropdown-divider"></div>
            <button class="dropdown-item danger-item" onclick="confirmSignOut()">
                <svg viewBox="0 0 24 24"><path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"/></svg>
                <span>התנתקות</span>
            </button>
        `;
    } else {
        dropdown.innerHTML = `
            <button class="dropdown-item" onclick="window.closeUserMenu(); if(window.triggerGoogleSignIn) window.triggerGoogleSignIn();">
                <svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/></svg>
                <span>התחברות</span>
            </button>
            <button class="dropdown-item" onclick="openSettingsModal()">
                <svg viewBox="0 0 24 24"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>
                <span>הגדרות</span>
            </button>
        `;
    }

    if (authContainer) {
        const rect = authContainer.getBoundingClientRect();
        dropdown.style.top = (rect.bottom + 8) + 'px';
        dropdown.style.left = rect.left + 'px';
        authContainer.classList.add('menu-open');
    }
    dropdown.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    document.body.classList.add('user-menu-open');
    window.updateBodyScrollLock();
};

window.openMonthlySummaryModal = function(mk) {
    if (window.closeMonthPickerPopover) {
        window.closeMonthPickerPopover();
    }
    const popover = document.getElementById('monthSummaryPopover');
    const backdrop = document.getElementById('monthSummaryBackdrop');
    const btn = document.getElementById('btnMonthSummary');

    // If already open, close it (toggle behavior)
    if (popover && popover.classList.contains('open')) {
        window.closeMonthlySummaryPopover();
        return;
    }

    const mShifts = (window.shifts || []).filter(s => s.date && s.date.startsWith(mk));
    let totWorkMins = 0;
    let totPremMins = 0;
    let totNaltMins = 0;

    mShifts.forEach(s => {
         if (s.startTime && s.endTime) {
             totWorkMins += window.calculateDurationMinutes(s.startTime, s.endTime);
         }
         if (s.premStartTime && s.premEndTime) {
             totPremMins += window.calculateDurationMinutes(s.premStartTime, s.premEndTime);
         }
         totNaltMins += (Number(s.naltStartMinutes) || 0) + (Number(s.naltEndMinutes) || 0);
    });

    const titleEl = document.getElementById('summaryModalTitle');
    if (titleEl) titleEl.textContent = 'סיכום חודשי - ' + formatMonthName(mk);

    const workEl = document.getElementById('modalWorkVal');
    if (workEl) workEl.textContent = window.formatMinutesToHM(totWorkMins);

    const premEl = document.getElementById('modalPremVal');
    if (premEl) premEl.textContent = window.formatMinutesToHM(totPremMins);

    const naltEl = document.getElementById('modalNaltVal');
    if (naltEl) naltEl.textContent = window.formatMinutesToHM(totNaltMins);

    const exportBtn = document.getElementById('modalExportBtn');
    if (exportBtn) {
        exportBtn.onclick = function() {
            window.printMonthReport(mk);
        };
    }

    if (popover) popover.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    if (btn) btn.classList.add('active-mode');
    document.body.classList.add('month-summary-open');
};

window.closeMonthlySummaryModal = function() {
    window.closeMonthlySummaryPopover();
};

window.closeMonthlySummaryPopover = function() {
    const popover = document.getElementById('monthSummaryPopover');
    const backdrop = document.getElementById('monthSummaryBackdrop');
    const btn = document.getElementById('btnMonthSummary');

    const wasOpen = (popover && popover.classList.contains('open')) || (btn && btn.classList.contains('active-mode'));

    if (btn) {
        btn.classList.remove('active-mode');
        if (wasOpen) {
            btn.classList.remove('animating-bars');
            void btn.offsetWidth;
            btn.classList.add('animating-bars');
            setTimeout(() => btn.classList.remove('animating-bars'), 500);
        }
    }
    if (popover) popover.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    document.body.classList.remove('month-summary-open');
};

window.validateModalRealtime = function(isSubmit = false) {
    const startInput = document.getElementById('fieldStartTime');
    const endInput = document.getElementById('fieldEndTime');
    const premStartInput = document.getElementById('fieldPremStart');
    const premEndInput = document.getElementById('fieldPremEnd');
    
    const shiftErr = document.getElementById('shiftTimeError');
    const premErr = document.getElementById('premTimeError');

    const state = getValidationState();

    if (state.bothEmptyInvalid && !isSubmit) {
        startInput.classList.remove('input-error');
        endInput.classList.remove('input-error');
        shiftErr.classList.remove('visible');
    } else {
        if (state.startInvalid) startInput.classList.add('input-error');
        else startInput.classList.remove('input-error');

        if (state.endInvalid) endInput.classList.add('input-error');
        else endInput.classList.remove('input-error');

        if (state.startInvalid || state.endInvalid) {
            shiftErr.textContent = state.shiftError;
            shiftErr.classList.add('visible');
        } else {
            shiftErr.classList.remove('visible');
        }
    }

    if (state.premStartInvalid) premStartInput.classList.add('input-error');
    else premStartInput.classList.remove('input-error');

    if (state.premEndInvalid) premEndInput.classList.add('input-error');
    else premEndInput.classList.remove('input-error');

    if (state.premStartInvalid || state.premEndInvalid) {
        premErr.textContent = state.premError || 'הפרמיה מחוץ לזמני המשמרת';
        premErr.classList.add('visible');
    } else {
        premErr.classList.remove('visible');
    }
};

window.onFullPremCheckboxChange = function(isChecked) {
    const startInput = document.getElementById('fieldStartTime').value;
    const endInput = document.getElementById('fieldEndTime').value;
    if (isChecked && startInput && (!endInput || startInput !== endInput)) {
        const times = calculateFullPremTimes(startInput, endInput);
        document.getElementById('fieldPremStart').value = times.start;
        document.getElementById('fieldPremEnd').value = times.end;
    } else if (!isChecked || (startInput && endInput && startInput === endInput)) {
        document.getElementById('fieldPremStart').value = '';
        document.getElementById('fieldPremEnd').value = '';
    }
    window.validateModalRealtime(true);
};

window.handleModalTimeChangeForFullPrem = function() {
    const isChecked = document.getElementById('fieldFullPremModal').checked;
    if (isChecked) {
        const startInput = document.getElementById('fieldStartTime').value;
        const endInput = document.getElementById('fieldEndTime').value;
        if (startInput && endInput && startInput !== endInput) {
            const times = calculateFullPremTimes(startInput, endInput);
            document.getElementById('fieldPremStart').value = times.start;
            document.getElementById('fieldPremEnd').value = times.end;
        } else {
            document.getElementById('fieldPremStart').value = startInput || '';
            document.getElementById('fieldPremEnd').value = '';
        }
    }
};

window.handleManualPremChange = function() {
    const checkbox = document.getElementById('fieldFullPremModal');
    if (checkbox && checkbox.checked) {
        checkbox.checked = false;
    }
};

window.handleNaltSelectChange = function(type) {
    const select = document.getElementById('selectNalt' + type);
    const customInput = document.getElementById('customNalt' + type);
    if (!select || !customInput) return;

    if (select.value === 'custom') {
        select.style.display = 'none';
        customInput.style.display = 'block';
        customInput.value = customInput.dataset.savedVal || '';
        customInput.focus();
        setTimeout(() => {
            try { customInput.select(); } catch (_) {}
        }, 50);
    } else {
        const customValOpt = select.querySelector('option[value="custom_val"]');
        if (customValOpt && select.value !== 'custom_val') {
            customValOpt.remove();
        }
        customInput.style.display = 'none';
        customInput.value = '';
        delete customInput.dataset.savedVal;
        const customOpt = select.querySelector('option[value="custom"]');
        if (customOpt) customOpt.textContent = 'אחר...';
    }
};

function setupNaltCustomInputHandlers(type) {
    const select = document.getElementById('selectNalt' + type);
    const customInput = document.getElementById('customNalt' + type);
    if (!select || !customInput) return;

    let isDeleting = false;
    customInput.addEventListener('keydown', (e) => {
        isDeleting = (e.key === 'Backspace' || e.key === 'Delete');
        if (e.key === 'Enter') {
            e.preventDefault();
            customInput.blur();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            customInput.value = '';
            commitCustomValue();
        }
    });

    customInput.addEventListener('input', (e) => {
        if (isDeleting) return;

        const raw = customInput.value;
        if (raw.includes(':')) {
            const parts = raw.split(':');
            let h = parts[0].replace(/\D/g, '').slice(0, 2);
            let m = parts[1].replace(/\D/g, '').slice(0, 2);
            if (h.length === 2 && parseInt(h, 10) > 23) h = '23';
            if (m.length === 2 && parseInt(m, 10) > 59) m = '59';
            customInput.value = (h ? h : '') + ':' + m;
            return;
        }

        const digits = raw.replace(/\D/g, '').slice(0, 4);
        if (!digits) {
            customInput.value = '';
            return;
        }

        if (digits.length >= 4) {
            let h = parseInt(digits.slice(0, 2), 10);
            if (h > 23) h = 23;
            let m = parseInt(digits.slice(2, 4), 10);
            if (m > 59) m = 59;
            customInput.value = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
        } else {
            customInput.value = digits;
        }
    });

    function commitCustomValue() {
        const raw = customInput.value.trim();
        const mins = parseInputToMinutes(raw);
        const customOpt = select.querySelector('option[value="custom"]');
        let customValOpt = select.querySelector('option[value="custom_val"]');

        if (!raw || mins <= 0) {
            if (customValOpt) customValOpt.remove();
            select.value = '0';
            if (customOpt) customOpt.textContent = 'אחר...';
            customInput.value = '';
            delete customInput.dataset.savedVal;
        } else if (PRESET_NALT_MINUTES.includes(mins)) {
            if (customValOpt) customValOpt.remove();
            select.value = String(mins);
            if (customOpt) customOpt.textContent = 'אחר...';
            customInput.value = '';
            delete customInput.dataset.savedVal;
        } else {
            const formatted = formatMinutesToDisplay(mins);
            customInput.dataset.savedVal = formatted;
            customInput.value = formatted;
            if (!customValOpt) {
                customValOpt = document.createElement('option');
                customValOpt.value = 'custom_val';
                if (customOpt) {
                    select.insertBefore(customValOpt, customOpt);
                } else {
                    select.appendChild(customValOpt);
                }
            }
            customValOpt.textContent = formatted + ' (' + mins + ' דק׳)';
            select.value = 'custom_val';
            if (customOpt) customOpt.textContent = 'אחר...';
        }
        customInput.style.display = 'none';
        select.style.display = 'block';
    }

    customInput.addEventListener('blur', commitCustomValue);
}

function setupGlobalInteractions() {
    const drawerItems = document.querySelectorAll('.tools-popup-drawer .btn-drawer-item, .month-accordion-header .btn-summary-modal');
    
    drawerItems.forEach(btn => {
        const freshBtn = btn.cloneNode(true);
        btn.replaceWith(freshBtn);
    });

    document.querySelectorAll('.tools-popup-drawer .btn-drawer-item, .month-accordion-header .btn-summary-modal').forEach(btn => {
        let pressTimer = null;
        let longPressed = false;
        let isTouchInteraction = false;
        const tooltip = btn.querySelector('.drawer-tooltip');
        const actionType = btn.getAttribute('data-action');

        const startPress = (e) => {
            if (e.type === 'touchstart') {
                isTouchInteraction = true;
            } else if (e.type === 'mousedown') {
                if (isTouchInteraction) return;
            }
            longPressed = false;
            if (pressTimer) clearTimeout(pressTimer);
            pressTimer = setTimeout(() => {
                longPressed = true;
                if (tooltip) tooltip.classList.add('show');
            }, 500);
        };

        const endPress = (e) => {
            if (e.type === 'mouseup' && isTouchInteraction) {
                setTimeout(() => { isTouchInteraction = false; }, 300);
                return;
            }

            if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }

            if (tooltip && tooltip.classList.contains('show')) {
                setTimeout(() => tooltip.classList.remove('show'), 1500);
            }

            if (!longPressed) {
                if (actionType === 'summary') {
                    const mk = btn.getAttribute('data-month');
                    if (mk) window.openMonthlySummaryModal(mk);
                } else if (actionType) {
                    window.handleToolAction(actionType);
                }
            }
            if (e.cancelable) {
                e.preventDefault();
            }
            e.stopPropagation();
            longPressed = false;

            if (e.type === 'touchend' || e.type === 'touchcancel') {
                setTimeout(() => { isTouchInteraction = false; }, 400);
            }
        };

        btn.addEventListener('touchstart', startPress, {passive: true});
        btn.addEventListener('touchend', endPress);
        btn.addEventListener('touchcancel', (e) => {
            if (pressTimer) clearTimeout(pressTimer);
            if (tooltip) tooltip.classList.remove('show');
            setTimeout(() => { isTouchInteraction = false; }, 400);
        });
        btn.addEventListener('mousedown', startPress);
        btn.addEventListener('mouseup', endPress);
        btn.addEventListener('mouseleave', () => {
            if (pressTimer) clearTimeout(pressTimer);
            if (tooltip) tooltip.classList.remove('show');
        });
    });

    document.querySelectorAll('.btn-month-nav').forEach(btn => {
        if (btn.dataset.navTouchInit) return;
        btn.dataset.navTouchInit = 'true';

        btn.addEventListener('touchstart', () => {
            btn.classList.add('btn-pressed');
        }, { passive: true });

        const clearPressed = () => {
            btn.classList.remove('btn-pressed');
        };

        btn.addEventListener('touchend', clearPressed);
        btn.addEventListener('touchcancel', clearPressed);
        btn.addEventListener('mouseleave', clearPressed);
    });

    document.querySelectorAll('.btn-month-summary-action').forEach(btn => {
        if (btn.dataset.summaryTouchInit) return;
        btn.dataset.summaryTouchInit = 'true';

        btn.addEventListener('touchstart', () => {
            btn.classList.add('btn-pressed');
        }, { passive: true });

        const clearSummaryPressed = () => {
            btn.classList.remove('btn-pressed');
        };

        btn.addEventListener('touchend', clearSummaryPressed);
        btn.addEventListener('touchcancel', clearSummaryPressed);
        btn.addEventListener('mouseleave', clearSummaryPressed);
    });

    const searchBtn = document.getElementById('btnSearchToggle');
    if (searchBtn && !searchBtn.dataset.searchTouchInit) {
        searchBtn.dataset.searchTouchInit = 'true';
        searchBtn.addEventListener('touchend', (e) => {
            const bar = document.getElementById('monthNavBar');
            if (bar && !bar.classList.contains('is-searching')) {
                if (e.cancelable) e.preventDefault();
                toggleShiftSearch();
            }
        });
    }

    if (!window._globalButtonTouchInit) {
        window._globalButtonTouchInit = true;
        let activeTouchTarget = null;

        const clearGlobalTouchActive = () => {
            if (activeTouchTarget) {
                activeTouchTarget.classList.remove('btn-touch-active');
                activeTouchTarget = null;
            }
            document.querySelectorAll('.btn-touch-active').forEach(b => b.classList.remove('btn-touch-active'));
        };

        document.addEventListener('touchstart', (e) => {
            const btn = e.target.closest('button, .btn-toolbar, .btn-dialog-action, .btn-secondary, .btn-wheel-select, .btn-save-modal, .btn-drawer-item, .admin-perm-btn');
            if (!btn || btn.disabled) return;
            activeTouchTarget = btn;
            btn.classList.add('btn-touch-active');
        }, { passive: true });

        document.addEventListener('touchend', clearGlobalTouchActive, { passive: true });
        document.addEventListener('touchcancel', clearGlobalTouchActive, { passive: true });
        document.addEventListener('touchmove', clearGlobalTouchActive, { passive: true });
    }
}

window.handleToolAction = function(type) {
    window._blockShiftClickUntil = Date.now() + 500;
    if (type === 'multipanel') toggleMultiPanelMode();
    else if (type === 'sorting') toggleSortingMode();
    else if (type === 'selection') toggleSelectionMode();
    
    window.toggleToolsDrawer(false);
};

function populateProfileMonthSelector() {
    const select = document.getElementById('profileMonthSelect');
    if (!select) return;

    let monthsSet = new Set();
    window.shifts.forEach(s => {
        if (s.date) monthsSet.add(s.date.substring(0, 7));
    });

    let sortedMonths = Array.from(monthsSet).sort((a,b) => b.localeCompare(a));
    
    let optionsHTML = '<option value="annual">סיכום שנתי</option>';
    sortedMonths.forEach(mk => {
        optionsHTML += '<option value="' + mk + '">' + formatMonthName(mk) + '</option>';
    });
    select.innerHTML = optionsHTML;
}

window.updateProfileSummaryData = function() {
    const select = document.getElementById('profileMonthSelect');
    const val = select ? select.value : 'annual';

    let targetShifts = window.shifts;
    if (val !== 'annual') {
        targetShifts = window.shifts.filter(s => s.date && s.date.startsWith(val));
    }

    let totWorkMins = 0;
    let totPremMins = 0;
    let totNaltMins = 0;

    targetShifts.forEach(s => {
        if (s.startTime && s.endTime) {
            totWorkMins += window.calculateDurationMinutes(s.startTime, s.endTime);
        }
        if (s.premStartTime && s.premEndTime) {
            totPremMins += window.calculateDurationMinutes(s.premStartTime, s.premEndTime);
        }
        totNaltMins += (Number(s.naltStartMinutes)||0) + (Number(s.naltEndMinutes)||0);
    });

    document.getElementById('profWorkVal').textContent = window.formatMinutesToHM(totWorkMins) || '0 שעות';
    document.getElementById('profPremVal').textContent = window.formatMinutesToHM(totPremMins) || '0 שעות';
    document.getElementById('profNaltVal').textContent = window.formatMinutesToHM(totNaltMins) || '0 שעות';
};

function updateLiveClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    document.getElementById('clockMain').textContent = hh + ':' + mm;

    const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
    const dStr = 'יום ' + days[now.getDay()] + ', ' + now.getDate() + '.' + (now.getMonth() + 1) + '.' + now.getFullYear();
    document.getElementById('currentDate').textContent = dStr;

    updateActiveShiftUI();
}

setInterval(updateLiveClock, 1000);
updateLiveClock();

function getActiveShift() {
    if (!window.shifts || window.shifts.length === 0) return null;
    const MAX_SHIFT_MS = 12.5 * 60 * 60 * 1000;
    const now = Date.now();

    return window.shifts.find(s => {
        if (!s.startTime || s.endTime) return false;
        if (!s.date) return false;
        const [y, m, d] = s.date.split('-').map(Number);
        const [sh, sm] = s.startTime.split(':').map(Number);
        const startEpoch = new Date(y, m - 1, d, sh, sm, 0).getTime();
        const elapsed = now - startEpoch;
        return elapsed >= -60000 && elapsed <= MAX_SHIFT_MS;
    }) || null;
}

function updateActiveShiftUI() {
    const active = getActiveShift();
    const liveStatus = document.getElementById('headerLiveStatus');
    const headerTimer = document.getElementById('headerShiftDuration');

    const btnMainAction = document.getElementById('btnMainAction');
    const mainActionLine1 = document.getElementById('mainActionTextLine1');
    const mainActionLine2 = document.getElementById('mainActionTextLine2');

    if (active) {
        if (liveStatus) liveStatus.classList.add('active');

        let totalSec = 0;
        if (active.startTimestamp && (Date.now() - active.startTimestamp) >= 0 && (Date.now() - active.startTimestamp) < 14 * 3600 * 1000) {
            totalSec = Math.floor((Date.now() - active.startTimestamp) / 1000);
        } else {
            const [year, month, day] = (active.date || '').split('-').map(Number);
            const [sh, sm] = active.startTime.split(':').map(Number);
            if (year && month && day) {
                const startEpoch = new Date(year, month - 1, day, sh, sm, 0).getTime();
                totalSec = Math.max(0, Math.floor((Date.now() - startEpoch) / 1000));
            } else {
                const now = new Date();
                totalSec = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) - (sh * 3600 + sm * 60);
                if (totalSec < 0) totalSec += 86400;
            }
        }

        const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
        const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
        const s = String(totalSec % 60).padStart(2, '0');

        if (headerTimer) headerTimer.textContent = h + ':' + m + ':' + s;

        if (btnMainAction) btnMainAction.className = 'btn-main-circle state-active';
        if (mainActionLine1) mainActionLine1.textContent = 'יציאה';
        if (mainActionLine2) mainActionLine2.textContent = 'ממשמרת';

    } else {
        if (liveStatus) liveStatus.classList.remove('active');
        if (headerTimer) headerTimer.textContent = '00:00:00';

        if (btnMainAction) btnMainAction.className = 'btn-main-circle state-idle';
        if (mainActionLine1) mainActionLine1.textContent = 'כניסה';
        if (mainActionLine2) mainActionLine2.textContent = 'למשמרת';
    }
}

window.handleMainAction = function() {
    const active = getActiveShift();
    if (active) {
        handleLiveEnd();
    } else {
        handleLiveStart();
    }
};

function autoSortShiftsArray(arr) {
    arr.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateA !== dateB) {
            return dateB.localeCompare(dateA);
        }
        const timeA = a.startTime || '00:00';
        const timeB = b.startTime || '00:00';
        return timeB.localeCompare(timeA);
    });
}

function calculateOverlaps() {
    const overlappingIds = new Set();
    const intervals = [];

    window.shifts.forEach(shift => {
        if (!shift.date || !shift.startTime) return;
        const [y, m, d] = shift.date.split('-').map(Number);
        const [sh, sm] = shift.startTime.split(':').map(Number);
        
        const startEpoch = new Date(y, m - 1, d, sh, sm, 0).getTime();
        let endEpoch;

        if (shift.endTime) {
            const [eh, em] = shift.endTime.split(':').map(Number);
            let endDate = new Date(y, m - 1, d, eh, em, 0);
            if (endDate.getTime() <= startEpoch) {
                endDate.setDate(endDate.getDate() + 1);
            }
            endEpoch = endDate.getTime();
        } else {
            endEpoch = startEpoch + (12.5 * 60 * 60 * 1000);
        }

        intervals.push({ id: String(shift.id), start: startEpoch, end: endEpoch });
    });

    for (let i = 0; i < intervals.length; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
            const a = intervals[i];
            const b = intervals[j];
            if (Math.max(a.start, b.start) < Math.min(a.end, b.end)) {
                overlappingIds.add(String(a.id));
                overlappingIds.add(String(b.id));
            }
        }
    }

    return overlappingIds;
}

function showSmartAlertDialog(title, message, confirmText, cancelText, onConfirm, onCancel) {
    document.getElementById('smartAlertTitle').textContent = title;
    document.getElementById('smartAlertMessage').textContent = message;
    
    const actionsContainer = document.getElementById('smartAlertActions');
    actionsContainer.innerHTML = '';

    const isDanger = (title && title.includes('מחיק')) || (confirmText && (confirmText.includes('מחק') || confirmText.includes('מחיק')));
    const btnConfirm = document.createElement('button');
    btnConfirm.className = 'btn-dialog-action ' + (isDanger ? 'btn-dialog-danger' : 'btn-dialog-confirm');
    btnConfirm.textContent = confirmText;
    btnConfirm.onclick = () => {
        closeSmartAlert();
        if (onConfirm) onConfirm();
    };

    if (cancelText) {
        const btnCancel = document.createElement('button');
        btnCancel.className = 'btn-dialog-action btn-dialog-cancel';
        btnCancel.textContent = cancelText;
        btnCancel.onclick = () => {
            closeSmartAlert();
            if (onCancel) onCancel();
        };
        actionsContainer.appendChild(btnCancel);
    }
    actionsContainer.appendChild(btnConfirm);

    document.getElementById('smartAlertDialog').classList.add('open');
}

window.closeSmartAlert = function() {
    document.getElementById('smartAlertDialog').classList.remove('open');
};

function handleLiveStart() {
    const unclosedPriorShift = (window.shifts || []).find(s => s.startTime && !s.endTime);

    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const dateStr = y + '-' + m + '-' + d;
    const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

    const newShift = {
        id: 'shift_' + Date.now(),
        startTimestamp: Date.now(),
        siddur: '',
        date: dateStr,
        startTime: timeStr,
        endTime: null,
        naltStartMinutes: 0,
        naltEndMinutes: 0,
        premStartTime: '',
        premEndTime: '',
        instructorStartTime: '',
        instructorEndTime: '',
        fullPrem: false,
        notes: ''
    };

    window.shifts.unshift(newShift);
    activeMonthKey = dateStr.substring(0, 7); 
    autoSortShiftsArray(window.shifts);
    saveShifts(newShift);

    if (unclosedPriorShift) {
        let dateFormatted = '';
        if (unclosedPriorShift.date) {
            const parts = unclosedPriorShift.date.split('-');
            if (parts.length === 3) {
                dateFormatted = `${parts[2]}/${parts[1]}`;
            }
        }
        const msg = dateFormatted
            ? `המשמרת הקודמת (מתאריך ${dateFormatted}) נותרה ללא שעת סיום – תוכל להשלים אותה ידנית ביומן המשמרות.`
            : `המשמרת הקודמת נותרה ללא שעת סיום – תוכל להשלים אותה ידנית ביומן המשמרות.`;
        showSmartAlertDialog('שים לב', msg, 'הבנתי', '', () => {}, () => {});
    }
}

function handleLiveEnd() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const currentDateStr = y + '-' + m + '-' + d;
    const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    
    const active = getActiveShift();

    if (!active) {
        showSmartAlertDialog('אין משמרת פעילה', 'לא נמצאה משמרת פעילה לסיום.', 'הבנתי', '', () => {}, () => {});
        return;
    }

    const shiftDateStr = active.date || currentDateStr;
    const isSameDay = (shiftDateStr === currentDateStr);

    const [sh, sm] = active.startTime.split(':').map(Number);
    const [eh, em] = timeStr.split(':').map(Number);
    let startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;

    if (isSameDay) {
        if (endMins < startMins) endMins += 1440;
    } else {
        const shiftDateObj = new Date(shiftDateStr);
        const currDateObj = new Date(currentDateStr);
        const dayDiff = Math.round((currDateObj - shiftDateObj) / (1000 * 60 * 60 * 24));
        if (dayDiff > 0) {
            endMins += (dayDiff * 1440);
        } else if (endMins < startMins) {
            endMins += 1440;
        }
    }

    const durationMins = endMins - startMins;

    if (durationMins === 0 || active.startTime === timeStr) {
        const targetId = active.id;
        window.shifts = window.shifts.filter(s => String(s.id) !== String(targetId));
        autoSortShiftsArray(window.shifts);
        deleteShiftFromCloudAndLocal(targetId);
        updateActiveShiftUI();
        if (currentView === 'history') renderShifts();
        showStatusBubbleToast('המשמרת בוטלה');
        return;
    }

    if (!isSameDay && durationMins > 780) {
        showSmartAlertDialog('משמרת חורגת משכחה', 'עברו למעלה מ-13 שעות מתחילת המשמרת. יש להתאים את שעת הסיום הרלוונטית באופן ידני.', 'הבנתי', '', () => {}, () => {});
        return;
    }

    if (durationMins > 0 && durationMins < 180) {
        const hoursFormatted = Math.floor(durationMins / 60);
        const minsFormatted = durationMins % 60;
        const durStr = hoursFormatted > 0 ? hoursFormatted + ' שעות ו-' + minsFormatted + ' דק׳' : minsFormatted + ' דק׳';

        showSmartAlertDialog('משמרת קצרה מהרגיל', 'משמרת זו קצרה מהרגיל ונמשכה כ-' + durStr + '. האם אתה בטוח שברצונך לסיים ולשמור אותה?', 'שמור משמרת', 'ביטול', () => {
            active.endTime = timeStr;
            if (active.fullPrem && active.startTime !== timeStr) {
                applyFullPremToShift(active);
            }
            autoSortShiftsArray(window.shifts);
            saveShifts(active);
            if (currentView === 'history') renderShifts();
        }, () => {});
        return;
    }

    active.endTime = timeStr;
    if (active.fullPrem && active.startTime !== timeStr) {
        applyFullPremToShift(active);
    }
    autoSortShiftsArray(window.shifts);
    saveShifts(active);
    if (currentView === 'history') renderShifts();
}

function saveShifts(targetShift = null) {
    if (targetShift) {
        saveShiftToCloudAndLocal(targetShift);
    } else {
        localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
    }
    updateActiveShiftUI();
}

function parseInputToMinutes(val) {
    if (!val) return 0;
    const str = String(val).trim();
    if (str.includes(':')) {
        const [h, m] = str.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    }
    if (str.includes('.') || str.includes(',')) {
        const cleaned = str.replace(',', '.');
        return Math.round(parseFloat(cleaned) * 60) || 0;
    }
    const cleanDigits = str.replace(/\D/g, '');
    if (cleanDigits.length === 3) {
        const h = parseInt(cleanDigits[0], 10);
        const m = parseInt(cleanDigits.slice(1, 3), 10);
        return h * 60 + m;
    }
    if (cleanDigits.length === 4) {
        const h = parseInt(cleanDigits.slice(0, 2), 10);
        const m = parseInt(cleanDigits.slice(2, 4), 10);
        return h * 60 + m;
    }
    const num = parseFloat(str);
    if (isNaN(num)) return 0;
    return num <= 12 ? Math.round(num * 60) : Math.round(num);
}
window.parseInputToMinutes = parseInputToMinutes;

window.formatMinutesToHM = function(mins) {
    if (!mins || mins <= 0) return '0 שעות';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return m + ' דק׳';
    if (m === 0) return h + ' שעות';
    return h + ':' + String(m).padStart(2, '0');
};

function formatMinutesToDisplay(mins) {
    if (!mins || mins <= 0) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function addMinutesToTime(timeStr, minsToAdd) {
    if (!timeStr) return '--:--';
    const [h, m] = timeStr.split(':').map(Number);
    let total = h * 60 + m + minsToAdd;
    total = (total + 1440) % 1440;
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}

function subtractMinutesFromTime(timeStr, minsToSub) {
    if (!timeStr) return '--:--';
    const [h, m] = timeStr.split(':').map(Number);
    let total = h * 60 + m - minsToSub;
    total = (total + 1440) % 1440;
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}

function calculateDuration(start, end) {
    if (!start || !end) return '--';
    const [h1, m1] = start.split(':').map(Number);
    const [h2, m2] = end.split(':').map(Number);
    let diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diff < 0) diff += 1440;
    const hours = Math.floor(diff / 60);
    const mins = diff % 60;
    if (hours === 0 && mins === 0) return '0 דק׳';
    if (mins === 0) return hours + ' שעות';
    if (hours === 0) return mins + ' דק׳';
    return hours + ' שעות ו-' + mins + ' דק׳';
}

window.calculateDurationMinutes = function(start, end) {
    if (!start || !end) return 0;
    const [h1, m1] = start.split(':').map(Number);
    const [h2, m2] = end.split(':').map(Number);
    let diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diff < 0) diff += 1440;
    return diff;
};

window.parseSiddurDisplay = function(siddur) {
    if (!siddur || !siddur.trim()) return { primary: '', secondary: '' };
    const text = siddur.trim();

    // A route is a sequence of location/station names separated by dashes (e.g. "אשדוד - דימונה - אשדוד", "בני ברק - דימונה")
    // Each hop in the route contains Hebrew/Latin letters (NOT pure digits, which are train numbers like 4607-4608 or 4607 - 4608)
    const routeRegex = /((?:[\u0590-\u05FFa-zA-Z"'\.]+(?:\s+[\u0590-\u05FFa-zA-Z"'\.]+)*\s*[-–—]\s*)+[\u0590-\u05FFa-zA-Z"'\.]+(?:\s+[\u0590-\u05FFa-zA-Z"'\.]+)*)/;

    const match = text.match(routeRegex);

    if (match) {
        let route = match[0].trim();
        let beforeRoute = text.slice(0, match.index).trim();
        let afterRoute = text.slice(match.index + match[0].length).trim();

        // If the route accidentally matched "+ עיתוק" at its start (e.g. "+ עיתוק אשדוד - דימונה")
        const plusAddon = route.match(/^\+?\s*עיתוק\s+/);
        if (plusAddon) {
            beforeRoute = (beforeRoute + ' ' + plusAddon[0]).trim();
            route = route.slice(plusAddon[0].length).trim();
        }

        // Clean leading or trailing dashes on route
        route = route.replace(/^[-–—]\s*/, '').replace(/\s*[-–—]$/, '').trim();

        // Clean trailing separators connecting primary to route
        let primary = beforeRoute.replace(/[,;|/]\s*$/, '').replace(/\s*[-–—]\s*$/, '').trim();
        if (afterRoute) {
            primary = (primary + ' ' + afterRoute).trim();
        }

        if (!primary) {
            return { primary: route, secondary: '' };
        }

        return { primary, secondary: route };
    }

    return { primary: text, secondary: '' };
};

function formatMonthName(mk) {
    const [y, m] = mk.split('-');
    const months = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
    return months[parseInt(m, 10) - 1] + ' ' + y;
}

function formatMonthOnlyName(mk) {
    const [, m] = mk.split('-');
    const months = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
    return months[parseInt(m, 10) - 1];
}

window.showErrorDialog = function(msg, title = 'שגיאה בנתוני המשמרת') {
    document.getElementById('errorDialogTitle').textContent = title;
    document.getElementById('errorDialogMessage').textContent = msg;
    document.getElementById('errorDialog').classList.add('open');
};

window.closeErrorDialog = function() {
    document.getElementById('errorDialog').classList.remove('open');
};

window.toggleSelectionMode = function() {
    isSelectionMode = !isSelectionMode;
    selectedShiftIds.clear();
    
    // Auto-disable multi-panel mode when entering selection mode so they don't clash
    if (isSelectionMode && isMultiPanelMode) {
        window.toggleMultiPanelMode();
    }

    const btn = document.getElementById('btnToggleSelection');
    const monthBar = document.getElementById('monthNavBar');
    const container = document.getElementById('shiftsContainer');

    if (btn) {
        btn.classList.remove('animating-stamp');
        void btn.offsetWidth;
    }

    if (isSelectionMode) {
        // Instant smooth CSS transition for the bar, same as search mode
        if (monthBar) monthBar.classList.add('is-selection-mode');
        if (container) container.classList.add('mode-selection');
        showStatusBubbleToast("מצב בחירה פעיל");

        // Run signature stamp animation first, then morph smoothly to X
        if (btn) {
            btn.classList.remove('has-morphed-close');
            btn.classList.add('animating-stamp');
            setTimeout(() => {
                if (btn) {
                    btn.classList.remove('animating-stamp');
                    if (isSelectionMode) {
                        btn.classList.add('has-morphed-close');
                    }
                }
            }, 420);
        }
    } else {
        // Exiting selection mode smoothly
        if (btn) btn.classList.remove('has-morphed-close', 'animating-stamp');
        if (monthBar) monthBar.classList.remove('is-selection-mode');
        if (container) container.classList.remove('mode-selection');
        showStatusBubbleToast("מצב בחירה כבוי");
    }
    
    updateSelectionUI();
};

window.toggleSortingMode = function() {
    isSortingMode = false;
};

window.toggleMultiPanelMode = function() {
    isMultiPanelMode = !isMultiPanelMode;
    const btn = document.getElementById('btnToggleMultiPanel');
    if (btn) {
        btn.classList.toggle('active-mode', isMultiPanelMode);
        btn.classList.remove('animating-cards');
        void btn.offsetWidth;
        btn.classList.add('animating-cards');
        setTimeout(() => btn.classList.remove('animating-cards'), 500);
    }

    if (isMultiPanelMode) {
        showStatusBubbleToast("ריבוי פאנלים פעיל");
        // Auto-expand all shift cards in current view
        document.querySelectorAll('.shift-details').forEach(el => {
            el.classList.add('expanded');
        });
    } else {
        showStatusBubbleToast("ריבוי פאנלים כבוי");
        // Auto-collapse all shift cards
        document.querySelectorAll('.shift-details.expanded').forEach(el => {
            el.classList.remove('expanded');
        });
    }
};

function getInitialMonthKey() {
    const today = new Date();
    const currentRealMonth = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
    if (!window.shifts || window.shifts.length === 0) return currentRealMonth;
    const hasCurrent = window.shifts.some(s => s.date && s.date.startsWith(currentRealMonth));
    if (hasCurrent) return currentRealMonth;
    const sortedDates = window.shifts.map(s => s.date || '').filter(Boolean).sort().reverse();
    if (sortedDates.length > 0) {
        return sortedDates[0].substring(0, 7);
    }
    return currentRealMonth;
}

function getEarliestMonthKey() {
    const today = new Date();
    const currentRealMonth = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
    if (!window.shifts || window.shifts.length === 0) return currentRealMonth;
    const sortedDates = window.shifts.map(s => s.date || '').filter(Boolean).sort();
    if (sortedDates.length > 0) {
        const earliest = sortedDates[0].substring(0, 7);
        return earliest <= currentRealMonth ? earliest : currentRealMonth;
    }
    return currentRealMonth;
}

function getLatestMonthKey() {
    const today = new Date();
    return today.getFullYear() + '-12';
}

function updateMonthNavButtonsState() {
    const prevBtn = document.getElementById('btnPrevMonth');
    const nextBtn = document.getElementById('btnNextMonth');
    if (!prevBtn || !nextBtn) return;

    const earliest = getEarliestMonthKey();
    const latest = getLatestMonthKey();

    const isAtEarliest = (activeMonthKey <= earliest);
    const isAtLatest = (activeMonthKey >= latest);

    prevBtn.classList.toggle('nav-disabled', isAtEarliest);
    nextBtn.classList.toggle('nav-disabled', isAtLatest);
}

window.changeMonth = function(direction) {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
    }
    document.querySelectorAll('.btn-month-nav').forEach(btn => btn.classList.remove('btn-pressed'));
    if (!activeMonthKey || activeMonthKey === 'NONE') {
        activeMonthKey = getInitialMonthKey();
    }

    const earliest = getEarliestMonthKey();
    const latest = getLatestMonthKey();

    // בדיקת גבולות מוקדמת
    if (direction < 0 && activeMonthKey <= earliest) return;
    if (direction > 0 && activeMonthKey >= latest) return;

    const [yStr, mStr] = activeMonthKey.split('-');
    let y = parseInt(yStr, 10);
    let m = parseInt(mStr, 10);
    m += direction;
    if (m > 12) {
        m = 1;
        y += 1;
    } else if (m < 1) {
        m = 12;
        y -= 1;
    }
    const newKey = y + '-' + String(m).padStart(2, '0');

    // וידוא שהחודש החדש בתוך הטווח
    if (newKey < earliest || newKey > latest) return;

    activeMonthKey = newKey;
    renderShifts();
};

let pickerSelectedYear = null;

window.toggleMonthPickerPopover = function() {
    const popover = document.getElementById('monthPickerPopover');
    if (popover && popover.classList.contains('open')) {
        closeMonthPickerPopover();
    } else {
        openMonthPickerPopover();
    }
};

window.openMonthPickerPopover = function() {
    const sumPopover = document.getElementById('monthSummaryPopover');
    if (sumPopover && sumPopover.classList.contains('open') && window.closeMonthlySummaryPopover) {
        window.closeMonthlySummaryPopover();
    }

    const popover = document.getElementById('monthPickerPopover');
    const backdrop = document.getElementById('monthPickerBackdrop');
    if (!popover) return;

    if (!activeMonthKey || activeMonthKey === 'NONE') {
        activeMonthKey = getInitialMonthKey();
    }

    const [curY] = activeMonthKey.split('-');
    pickerSelectedYear = parseInt(curY, 10);

    renderMonthPickerContent();
    popover.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    document.body.classList.add('month-picker-open');
};

window.closeMonthPickerPopover = function() {
    const popover = document.getElementById('monthPickerPopover');
    const backdrop = document.getElementById('monthPickerBackdrop');
    if (popover) popover.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    document.body.classList.remove('month-picker-open');
};

window.openMonthPickerModal = function() {
    openMonthPickerPopover();
};

window.closeMonthPickerModal = function() {
    closeMonthPickerPopover();
};

window.changePickerYear = function(dir) {
    const earliestYear = parseInt(getEarliestMonthKey().split('-')[0], 10);
    const latestYear = parseInt(getLatestMonthKey().split('-')[0], 10);

    const targetYear = pickerSelectedYear + dir;
    if (targetYear < earliestYear || targetYear > latestYear) return;

    pickerSelectedYear = targetYear;
    renderMonthPickerContent();
};

function renderMonthPickerContent() {
    const grid = document.getElementById('monthPickerGrid');
    const headerTitle = document.getElementById('monthPickerYearTitle');
    const btnYearPrev = document.getElementById('btnPickerYearPrev');
    const btnYearNext = document.getElementById('btnPickerYearNext');
    if (!grid) return;

    const earliest = getEarliestMonthKey();
    const latest = getLatestMonthKey();
    const earliestYear = parseInt(earliest.split('-')[0], 10);
    const latestYear = parseInt(latest.split('-')[0], 10);

    if (headerTitle) headerTitle.textContent = pickerSelectedYear;

    if (btnYearPrev) btnYearPrev.classList.toggle('nav-disabled', pickerSelectedYear <= earliestYear);
    if (btnYearNext) btnYearNext.classList.toggle('nav-disabled', pickerSelectedYear >= latestYear);

    // 12 החודשים של השנה הנבחרת (ינואר עד דצמבר)
    let gridHtml = '';
    for (let m = 1; m <= 12; m++) {
        const mKey = pickerSelectedYear + '-' + String(m).padStart(2, '0');
        const isOutOfRange = (mKey < earliest || mKey > latest);
        const isSelected = (mKey === activeMonthKey);

        const count = (window.shifts || []).filter(s => s.date && s.date.startsWith(mKey)).length;
        const countBadge = count > 0 ? '<span class="month-picker-count">(' + count + ')</span>' : '';

        const cellClasses = ['month-picker-cell'];
        if (isSelected) cellClasses.push('selected');
        if (isOutOfRange) cellClasses.push('disabled');

        // לחיצה על חודש חסום אינה עושה כלום ואינה סוגרת את התפריט
        const clickHandler = isOutOfRange ? '' : 'onclick="selectPickerMonth(\'' + mKey + '\')"';

        gridHtml += '\
            <div class="' + cellClasses.join(' ') + '" data-key="' + mKey + '" ' + clickHandler + '>\
                <span class="month-picker-name">' + formatMonthOnlyName(mKey) + '</span>\
                ' + countBadge + '\
            </div>\
        ';
    }

    grid.innerHTML = gridHtml;
}

window.selectPickerMonth = function(mKey) {
    if (!mKey) return;
    const earliest = getEarliestMonthKey();
    const latest = getLatestMonthKey();
    if (mKey < earliest || mKey > latest) return; // חודש חסום - לא סוגר ולא עושה כלום

    activeMonthKey = mKey;
    closeMonthPickerPopover();
    renderShifts();
};

// ===== Desktop 24h Time Input Support (Only on non-touch desktop) =====
function setupDesktop24hTimeInputs() {
    const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const isMobileOrTablet = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || isTouchDevice;
    if (isMobileOrTablet) return; // Keep 100% native Apple time picker on iOS/iPadOS/Android

    const timeIds = [
        'fieldStartTime', 'fieldEndTime', 
        'fieldPremStart', 'fieldPremEnd', 
        'fieldInstructorStart', 'fieldInstructorEnd'
    ];

    timeIds.forEach(id => {
        const input = document.getElementById(id);
        if (!input) return;

        input.type = 'text';
        input.placeholder = '--:-- (24h)';
        input.maxLength = 5;

        input.addEventListener('input', (e) => {
            let val = e.target.value.replace(/[^0-9:]/g, '');
            if (val.length === 2 && !val.includes(':') && e.inputType !== 'deleteContentBackward') {
                val = val + ':';
            } else if (val.length === 4 && !val.includes(':')) {
                val = val.slice(0, 2) + ':' + val.slice(2);
            }
            e.target.value = val;
        });

        input.addEventListener('blur', (e) => {
            let val = e.target.value.trim();
            if (!val) return;
            if (/^\d{1,2}$/.test(val)) {
                val = String(val).padStart(2, '0') + ':00';
            } else if (/^\d{1,2}:\d{1,2}$/.test(val)) {
                const [h, m] = val.split(':');
                val = String(h).padStart(2, '0') + ':' + String(m).padEnd(2, '0');
            }
            const match = val.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
            if (match) {
                e.target.value = val;
            }
            if (typeof validateModalRealtime === 'function') validateModalRealtime(false);
            if (typeof handleModalTimeChangeForFullPrem === 'function') handleModalTimeChangeForFullPrem();
        });
    });
}

window.openActiveMonthSummary = function() {
    const btn = document.getElementById('btnMonthSummary');
    if (btn) {
        btn.classList.add('animating-bars');
        setTimeout(() => btn.classList.remove('animating-bars'), 500);
    }
    if (!activeMonthKey || activeMonthKey === 'NONE') {
        activeMonthKey = getInitialMonthKey();
    }
    window.openMonthlySummaryModal(activeMonthKey);
};

window.toggleMonthAccordion = function(mk) {
    activeMonthKey = mk;
    renderShifts();
};

// ===== Monthly report (print on desktop, PDF + share sheet on iPhone/iPad) =====
const REPORT_TITLE_PREFIX = 'רכבת ישראל - סיכום משמרות לחודש ';
const REPORT_COLUMNS = ['תאריך', 'סידור/רכבת', 'שעות משמרת', 'משך עבודה', 'שעות פרמיה', 'זמן נל"ת'];
const REPORT_PAGE_W = 595.28; // A4 width in PDF points
const REPORT_PAGE_H = 841.89; // A4 height in PDF points

function buildMonthReportData(shifts, mk) {
    const mShifts = (shifts || [])
        .filter(s => s.date && s.date.startsWith(mk))
        .slice()
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    if (mShifts.length === 0) return null;

    let totWorkMins = 0;
    let totPremMins = 0;
    let totNaltMins = 0;

    const rows = mShifts.map(s => {
        const wMins = (s.startTime && s.endTime) ? calculateDurationMinutes(s.startTime, s.endTime) : 0;
        const pMins = (s.premStartTime && s.premEndTime) ? calculateDurationMinutes(s.premStartTime, s.premEndTime) : 0;
        const naltMins = (Number(s.naltStartMinutes) || 0) + (Number(s.naltEndMinutes) || 0);
        totWorkMins += wMins;
        totPremMins += pMins;
        totNaltMins += naltMins;

        const dateParts = (s.date || '').split('-');
        return {
            date: dateParts.length === 3 ? (dateParts[2] + '/' + dateParts[1] + '/' + dateParts[0]) : (s.date || '-'),
            siddur: s.siddur || '-',
            hours: (s.startTime || '-') + ' - ' + (s.endTime || '-'),
            work: wMins > 0 ? formatMinutesToDisplay(wMins) : '-',
            prem: pMins > 0 ? formatMinutesToDisplay(pMins) : '-',
            nalt: naltMins > 0 ? formatMinutesToDisplay(naltMins) : '-'
        };
    });

    return {
        monthName: formatMonthName(mk),
        rows: rows,
        totalMinutes: { work: totWorkMins, prem: totPremMins, nalt: totNaltMins },
        totals: {
            work: formatMinutesToHM(totWorkMins),
            prem: formatMinutesToHM(totPremMins),
            nalt: formatMinutesToHM(totNaltMins)
        }
    };
}

function escapeReportHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Fills #printArea (used by window.print on desktop) and returns the report data, or null if the month is empty.
window.buildMonthPrintReport = function(mk) {
    const printDiv = document.getElementById('printArea');
    const data = buildMonthReportData(window.shifts, mk);
    if (!printDiv) return data;
    if (!data) {
        printDiv.innerHTML = '';
        return null;
    }

    const e = escapeReportHtml;
    const head = REPORT_COLUMNS.map(c => '<th>' + e(c) + '</th>').join('');
    const body = data.rows.map(r =>
        '<tr><td>' + e(r.date) + '</td><td>' + e(r.siddur) + '</td><td dir="ltr">' + e(r.hours) + '</td>' +
        '<td>' + e(r.work) + '</td><td>' + e(r.prem) + '</td><td>' + e(r.nalt) + '</td></tr>'
    ).join('');

    printDiv.innerHTML =
        '<div class="print-header">' + e(REPORT_TITLE_PREFIX + data.monthName) + '</div>' +
        '<table class="print-table">' +
            '<thead><tr>' + head + '</tr></thead>' +
            '<tbody>' + body + '</tbody>' +
            '<tfoot><tr class="print-summary-row">' +
                '<td colspan="3" class="print-total-label">סה"כ</td>' +
                '<td class="print-total-val">' + e(data.totals.work) + '</td>' +
                '<td class="print-total-val">' + e(data.totals.prem) + '</td>' +
                '<td class="print-total-val">' + e(data.totals.nalt) + '</td>' +
            '</tr></tfoot>' +
        '</table>';
    return data;
};

// Splits rowCount rows into pages of up to perPage rows: [{start, end}] (end exclusive).
function paginateReportRows(rowCount, perPage) {
    const pages = [];
    const size = Math.max(1, perPage | 0);
    for (let start = 0; start < rowCount; start += size) {
        pages.push({ start: start, end: Math.min(rowCount, start + size) });
    }
    return pages;
}

// Draws the report onto A4 canvases (one per page), mirroring the print stylesheet.
function renderMonthReportPages(data) {
    const SCALE = 3; // canvas pixels per PDF point (~216 dpi)
    const MARGIN_X = 28, MARGIN_TOP = 26, MARGIN_BOTTOM = 26;
    const TITLE_H = 38, HEAD_H = 24, ROW_H = 20, FOOT_H = 24, PAGE_NUM_H = 16;
    const HEB = '"Assistant", "Arial Hebrew", Arial, sans-serif';
    const NUM = '"Inter", "Helvetica Neue", Arial, sans-serif';
    const NAVY = '#132247', GRID = '#cbd5e1', HEAD_BG = '#f1f5f9', ZEBRA = '#f8fafc';

    const contentW = REPORT_PAGE_W - MARGIN_X * 2;
    const colW = [62, 0, 84, 66, 66, 66];
    colW[1] = contentW - colW.reduce((a, b) => a + b, 0);
    const xRight = MARGIN_X + contentW;
    const xLeft = MARGIN_X;
    // Column i spans [colEdges[i + 1], colEdges[i]] (columns run right-to-left).
    const colEdges = [xRight];
    colW.forEach((w, i) => colEdges.push(colEdges[i] - w));

    const perPage = Math.floor((REPORT_PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - TITLE_H - HEAD_H - FOOT_H - PAGE_NUM_H) / ROW_H);
    const pages = paginateReportRows(data.rows.length, perPage);

    function drawText(ctx, text, x, y, maxW, size, weight, family, align, dir, color) {
        let s = size;
        const setFont = () => { ctx.font = weight + ' ' + s + 'px ' + family; };
        ctx.direction = dir;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        setFont();
        while (ctx.measureText(text).width > maxW && s > size * 0.75) {
            s -= 0.5;
            setFont();
        }
        let t = String(text);
        if (ctx.measureText(t).width > maxW) {
            while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
            t += '…';
        }
        ctx.fillText(t, x, y);
    }

    function hLine(ctx, y, x1, x2, width, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
    }

    function vLine(ctx, x, y1, y2, width, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, y1);
        ctx.lineTo(x, y2);
        ctx.stroke();
    }

    return pages.map((page, pageIndex) => {
        const isLast = pageIndex === pages.length - 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(REPORT_PAGE_W * SCALE);
        canvas.height = Math.round(REPORT_PAGE_H * SCALE);
        const ctx = canvas.getContext('2d');
        ctx.scale(SCALE, SCALE);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, REPORT_PAGE_W, REPORT_PAGE_H);

        drawText(ctx, REPORT_TITLE_PREFIX + data.monthName, REPORT_PAGE_W / 2, MARGIN_TOP + 12, contentW, 16, 800, HEB, 'center', 'rtl', NAVY);

        const headTop = MARGIN_TOP + TITLE_H;
        const bodyTop = headTop + HEAD_H;
        const rowCount = page.end - page.start;
        const footTop = bodyTop + rowCount * ROW_H;
        const tableBottom = footTop + (isLast ? FOOT_H : 0);

        // Backgrounds
        ctx.fillStyle = HEAD_BG;
        ctx.fillRect(xLeft, headTop, contentW, HEAD_H);
        for (let i = 0; i < rowCount; i++) {
            if ((page.start + i) % 2 === 1) {
                ctx.fillStyle = ZEBRA;
                ctx.fillRect(xLeft, bodyTop + i * ROW_H, contentW, ROW_H);
            }
        }
        if (isLast) {
            ctx.fillStyle = HEAD_BG;
            ctx.fillRect(xLeft, footTop, contentW, FOOT_H);
        }

        // Thin grid
        for (let i = 1; i < rowCount; i++) hLine(ctx, bodyTop + i * ROW_H, xLeft, xRight, 0.75, GRID);
        if (!isLast) hLine(ctx, footTop, xLeft, xRight, 0.75, GRID);
        colEdges.forEach((x, i) => {
            vLine(ctx, x, headTop, footTop, 0.75, GRID);
            // Footer: first three columns are merged into the "total" label cell
            if (isLast && (i === 0 || i >= 3)) vLine(ctx, x, footTop, tableBottom, 0.75, GRID);
        });

        // Navy accent lines (header top/bottom, footer top/bottom)
        hLine(ctx, headTop, xLeft, xRight, 2, NAVY);
        hLine(ctx, bodyTop, xLeft, xRight, 1.5, NAVY);
        if (isLast) {
            hLine(ctx, footTop, xLeft, xRight, 2, NAVY);
            hLine(ctx, tableBottom, xLeft, xRight, 2, NAVY);
        }

        const PAD = 6;
        const cellCenter = i => (colEdges[i] + colEdges[i + 1]) / 2;
        const cellInner = i => colW[i] - PAD * 2;

        // Header row
        REPORT_COLUMNS.forEach((label, i) => {
            const y = headTop + HEAD_H / 2;
            if (i === 1) drawText(ctx, label, colEdges[i] - PAD, y, cellInner(i), 9, 800, HEB, 'right', 'rtl', NAVY);
            else drawText(ctx, label, cellCenter(i), y, cellInner(i), 9, 800, HEB, 'center', 'rtl', NAVY);
        });

        // Body rows
        for (let i = 0; i < rowCount; i++) {
            const r = data.rows[page.start + i];
            const y = bodyTop + i * ROW_H + ROW_H / 2;
            drawText(ctx, r.date, cellCenter(0), y, cellInner(0), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.siddur, colEdges[1] - PAD, y, cellInner(1), 9, 600, HEB, 'right', 'rtl', '#000000');
            drawText(ctx, r.hours, cellCenter(2), y, cellInner(2), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.work, cellCenter(3), y, cellInner(3), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.prem, cellCenter(4), y, cellInner(4), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.nalt, cellCenter(5), y, cellInner(5), 8.5, 400, NUM, 'center', 'ltr', '#000000');
        }

        // Totals row (last page only)
        if (isLast) {
            const y = footTop + FOOT_H / 2;
            drawText(ctx, 'סה"כ', (colEdges[0] + colEdges[3]) / 2, y, colW[0] + colW[1] + colW[2], 10, 800, HEB, 'center', 'rtl', NAVY);
            drawText(ctx, data.totals.work, cellCenter(3), y, cellInner(3), 9.5, 800, HEB, 'center', 'rtl', NAVY);
            drawText(ctx, data.totals.prem, cellCenter(4), y, cellInner(4), 9.5, 800, HEB, 'center', 'rtl', NAVY);
            drawText(ctx, data.totals.nalt, cellCenter(5), y, cellInner(5), 9.5, 800, HEB, 'center', 'rtl', NAVY);
        }

        if (pages.length > 1) {
            drawText(ctx, 'עמוד ' + (pageIndex + 1) + ' מתוך ' + pages.length, REPORT_PAGE_W / 2, REPORT_PAGE_H - MARGIN_BOTTOM / 2 - 4, contentW, 8, 400, HEB, 'center', 'rtl', '#64748b');
        }

        return canvas;
    });
}

// Builds a minimal PDF (one full-page JPEG image per page). images: [{ bytes: Uint8Array, width, height }]
function buildPdfFromJpegs(images, pageW, pageH) {
    const chunks = [];
    const offsets = [];
    let offset = 0;

    const pushBytes = b => { chunks.push(b); offset += b.length; };
    const pushStr = s => {
        const b = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
        pushBytes(b);
    };
    const beginObj = id => { offsets[id] = offset; pushStr(id + ' 0 obj\n'); };

    const W = pageW.toFixed(2);
    const H = pageH.toFixed(2);
    const totalObjs = 2 + images.length * 3;

    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    beginObj(1);
    pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    beginObj(2);
    pushStr('<< /Type /Pages /Kids [' + images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] /Count ' + images.length + ' >>\nendobj\n');

    images.forEach((img, i) => {
        const pageId = 3 + i * 3;
        const imgId = pageId + 1;
        const contentId = pageId + 2;
        const content = 'q\n' + W + ' 0 0 ' + H + ' 0 0 cm\n/Im0 Do\nQ\n';

        beginObj(pageId);
        pushStr('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + imgId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>\nendobj\n');

        beginObj(imgId);
        pushStr('<< /Type /XObject /Subtype /Image /Width ' + img.width + ' /Height ' + img.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.bytes.length + ' >>\nstream\n');
        pushBytes(img.bytes);
        pushStr('\nendstream\nendobj\n');

        beginObj(contentId);
        pushStr('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
    });

    const xrefOffset = offset;
    let xref = 'xref\n0 ' + (totalObjs + 1) + '\n0000000000 65535 f\r\n';
    for (let id = 1; id <= totalObjs; id++) {
        xref += String(offsets[id]).padStart(10, '0') + ' 00000 n\r\n';
    }
    pushStr(xref + 'trailer\n<< /Size ' + (totalObjs + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n');

    const out = new Uint8Array(offset);
    let pos = 0;
    chunks.forEach(c => { out.set(c, pos); pos += c.length; });
    return out;
}

function dataUrlToBytes(dataUrl) {
    const bin = atob(dataUrl.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function createMonthReportPdfFile(data) {
    const images = renderMonthReportPages(data).map(c => ({
        bytes: dataUrlToBytes(c.toDataURL('image/jpeg', 0.92)),
        width: c.width,
        height: c.height
    }));
    const pdfBytes = buildPdfFromJpegs(images, REPORT_PAGE_W, REPORT_PAGE_H);
    return new File([pdfBytes], 'דוח משמרות ' + data.monthName + '.pdf', { type: 'application/pdf' });
}

function isIOSDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

window.printMonthReport = function(mk) {
    const data = window.buildMonthPrintReport(mk);
    if (!data) {
        showStatusBubbleToast('אין משמרות להפקה בחודש זה');
        return;
    }

    // iOS blocks window.print() in home-screen apps and is very slow in Safari,
    // so on iPhone/iPad we build a real PDF and hand it to the native share sheet.
    // Everything up to navigator.share() is synchronous to keep the tap's user activation.
    if (isIOSDevice()) {
        let file = null;
        try {
            file = createMonthReportPdfFile(data);
        } catch (e) {
            console.warn('[Report] PDF build failed:', e);
        }
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], title: 'דוח משמרות - ' + data.monthName }).catch(err => {
                if (err && err.name === 'AbortError') return;
                console.warn('[Report] Share failed:', err);
                showStatusBubbleToast('לא הצלחתי לפתוח את חלון השיתוף, נסה שוב');
            });
            return;
        }
    }

    try {
        window.print();
    } catch (e) {
        console.warn('[Report] print error:', e);
    }
};

window.sortShiftsByDate = function() {
    autoSortShiftsArray(window.shifts);
    localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
    renderShifts();
};

window.saveManualSorting = function() {
    const container = document.getElementById('shiftsContainer');
    const cardElements = Array.from(container.querySelectorAll('.shift-card'));
    const newOrderedShifts = [];

    cardElements.forEach(card => {
        const shiftId = card.getAttribute('data-id');
        const found = window.shifts.find(s => String(s.id) === String(shiftId));
        if (found) newOrderedShifts.push(found);
    });

    if (newOrderedShifts.length === window.shifts.length) {
        window.shifts = newOrderedShifts;
        localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
    }
    toggleSortingMode();
};

window.handleCardClick = function(event, id) {
    if (window._blockShiftClickUntil && Date.now() < window._blockShiftClickUntil) return;
    if (isSortingMode) return;
    if (event.target.closest('button') || event.target.closest('input') || event.target.closest('.checkbox-label-container')) return;

    const stringId = String(id);
    if (isSelectionMode) {
        if (selectedShiftIds.has(stringId)) {
            selectedShiftIds.delete(stringId);
        } else {
            selectedShiftIds.add(stringId);
        }
        updateSelectionUI();
    } else {
        const cardEl = event.currentTarget.closest('.shift-card');
        const detailsEl = cardEl.querySelector('.shift-details');
        if (!detailsEl) return;

        const isCurrentlyExpanded = detailsEl.classList.contains('expanded');

        if (currentView !== 'history' || !isMultiPanelMode) {
            if (!isCurrentlyExpanded) {
                const activeContainer = cardEl.closest('.shifts-list-inner') || cardEl.closest('.shifts-list');
                if (activeContainer) {
                    activeContainer.querySelectorAll('.shift-details.expanded').forEach(el => {
                        if (el !== detailsEl) el.classList.remove('expanded');
                    });
                }
            }
        }

        detailsEl.classList.toggle('expanded');
        if (detailsEl.classList.contains('expanded')) {
            setTimeout(() => cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 300);
        }
    }
};

function updateSelectionUI() {
    const countText = document.getElementById('selectedCountText');
    if (countText) {
        countText.textContent = selectedShiftIds.size + ' נבחרו';
    }

    const btnToggle = document.getElementById('btnSelectAllToggle');
    if (btnToggle) {
        if (!activeMonthKey || activeMonthKey === 'NONE') {
            activeMonthKey = getInitialMonthKey();
        }
        const mShifts = (window.shifts || []).filter(s => (s.date || '').startsWith(activeMonthKey));
        const allSelected = mShifts.length > 0 && mShifts.every(s => selectedShiftIds.has(String(s.id)));
        btnToggle.textContent = allSelected ? 'בטל בחירה' : 'בחר הכל';
    }

    // Direct DOM class sync to avoid rebuilding entire shift cards list
    document.querySelectorAll('.shift-card').forEach(card => {
        const id = card.getAttribute('data-id');
        if (id) {
            card.classList.toggle('selected-for-delete', selectedShiftIds.has(String(id)));
        }
    });
}

window.selectAllShifts = function() {
    if (!activeMonthKey || activeMonthKey === 'NONE') {
        activeMonthKey = getInitialMonthKey();
    }
    const mShifts = (window.shifts || []).filter(s => (s.date || '').startsWith(activeMonthKey));
    if (mShifts.length === 0) return;

    const allSelectedInMonth = mShifts.every(s => selectedShiftIds.has(String(s.id)));
    if (allSelectedInMonth) {
        mShifts.forEach(s => selectedShiftIds.delete(String(s.id)));
    } else {
        mShifts.forEach(s => selectedShiftIds.add(String(s.id)));
    }
    updateSelectionUI();
};

window.deleteSelectedShifts = function() {
    if (selectedShiftIds.size === 0) {
        showStatusBubbleToast('לא נבחרו משמרות');
        return;
    }
    
    showSmartAlertDialog(
        'מחיקת משמרות',
        'האם אתה בטוח שברצונך למחוק ' + selectedShiftIds.size + ' משמרות שנבחרו? פעולה זו אינה הפיכה.',
        'מחק',
        'ביטול',
        () => {
            const idsToDelete = Array.from(selectedShiftIds);
            window.shifts = window.shifts.filter(s => !selectedShiftIds.has(String(s.id)));
            selectedShiftIds.clear();
            localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
            idsToDelete.forEach(id => deleteShiftFromCloudAndLocal(id));
            if (currentView === 'history') renderShifts();
            updateSelectionUI();
        },
        () => {}
    );
};

function setupDragAndDrop() {
    const lists = document.querySelectorAll('.shifts-list-inner');
    lists.forEach(container => {
        const cards = container.querySelectorAll('.shift-card');
        cards.forEach(card => {
            card.addEventListener('dragstart', (e) => {
                if (!isSortingMode) return;
                draggedElement = card;
                card.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
            });

            card.addEventListener('dragend', () => {
                if (!isSortingMode) return;
                card.classList.remove('dragging');
                cards.forEach(c => c.classList.remove('drag-over'));
                draggedElement = null;
            });

            card.addEventListener('dragover', (e) => {
                if (!isSortingMode || !draggedElement || draggedElement === card) return;
                e.preventDefault();
                card.classList.add('drag-over');
            });

            card.addEventListener('dragleave', () => {
                card.classList.remove('drag-over');
            });

            card.addEventListener('drop', (e) => {
                if (!isSortingMode || !draggedElement || draggedElement === card) return;
                e.preventDefault();
                card.classList.remove('drag-over');

                const allCards = [...container.querySelectorAll('.shift-card')];
                const draggedIdx = allCards.indexOf(draggedElement);
                const targetIdx = allCards.indexOf(card);

                if (draggedIdx < targetIdx) {
                    container.insertBefore(draggedElement, card.nextSibling);
                } else {
                    container.insertBefore(draggedElement, card);
                }
            });

            const handle = card.querySelector('.drag-handle-container');
            if (handle) {
                let activeTouchCard = null;
                handle.addEventListener('touchstart', (e) => {
                    if (!isSortingMode) return;
                    e.stopPropagation();
                    activeTouchCard = card;
                    card.classList.add('dragging');
                }, { passive: false });

                handle.addEventListener('touchmove', (e) => {
                    if (!isSortingMode || !activeTouchCard) return;
                    e.preventDefault();
                    e.stopPropagation();

                    const touch = e.touches[0];
                    const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
                    const targetCard = targetEl ? targetEl.closest('.shift-card') : null;

                    if (targetCard && targetCard !== activeTouchCard && container.contains(targetCard)) {
                        const targetRect = targetCard.getBoundingClientRect();
                        const isAfter = touch.clientY > targetRect.top + targetRect.height / 2;
                        if (isAfter) {
                            container.insertBefore(activeTouchCard, targetCard.nextSibling);
                        } else {
                            container.insertBefore(activeTouchCard, targetCard);
                        }
                    }
                }, { passive: false });

                const stopTouch = (e) => {
                    if (activeTouchCard) {
                        e.stopPropagation();
                        activeTouchCard.classList.remove('dragging');
                        activeTouchCard = null;
                    }
                };
                handle.addEventListener('touchend', stopTouch);
                handle.addEventListener('touchcancel', stopTouch);
            }
        });
    });
}

function timeToMinutes(timeStr) {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
}

// סיווג משמרת לפי שעת כניסה בלבד, על שעון מעגלי של 24 שעות (ללא "חורים"):
// בוקר: 03:00-09:59 | צהריים: 10:00-17:59 | לילה: 18:00-02:59
function getShiftTypeByStart(startTime) {
    if (!startTime || startTime.indexOf(':') === -1) return '';
    const mins = timeToMinutes(startTime);
    if (isNaN(mins)) return '';
    if (mins >= 180 && mins < 600) return 'morning';
    if (mins >= 600 && mins < 1080) return 'noon';
    return 'night';
}

function calculateFullPremTimes(startStr, endStr) {
    if (!startStr) return { start: '', end: '' };
    const sMins = timeToMinutes(startStr);
    
    if (endStr && startStr === endStr) {
        return { start: '', end: '' };
    }

    if (!endStr) {
        const pStartH = String(Math.floor((sMins % 1440) / 60)).padStart(2, '0');
        const pStartM = String((sMins % 1440) % 60).padStart(2, '0');
        return { start: pStartH + ':' + pStartM, end: '' };
    }

    let eMins = timeToMinutes(endStr);
    if (eMins <= sMins) eMins += 1440;

    let duration = eMins - sMins;
    if (duration > 720) {
        eMins = sMins + 720;
    }

    const pStartH = String(Math.floor((sMins % 1440) / 60)).padStart(2, '0');
    const pStartM = String((sMins % 1440) % 60).padStart(2, '0');
    const pEndH = String(Math.floor((eMins % 1440) / 60)).padStart(2, '0');
    const pEndM = String((eMins % 1440) % 60).padStart(2, '0');

    return {
        start: pStartH + ':' + pStartM,
        end: pEndH + ':' + pEndM
    };
}

function applyFullPremToShift(shift) {
    if (shift.startTime && shift.endTime && shift.startTime === shift.endTime) {
        shift.premStartTime = '';
        shift.premEndTime = '';
        return;
    }
    const times = calculateFullPremTimes(shift.startTime, shift.endTime);
    shift.premStartTime = times.start;
    shift.premEndTime = times.end;
}

window.onFullPremCheckboxChange = function(isChecked) {
    const startInput = document.getElementById('fieldStartTime').value;
    const endInput = document.getElementById('fieldEndTime').value;
    if (isChecked && startInput && (!endInput || startInput !== endInput)) {
        const times = calculateFullPremTimes(startInput, endInput);
        document.getElementById('fieldPremStart').value = times.start;
        document.getElementById('fieldPremEnd').value = times.end;
    } else if (!isChecked || (startInput && endInput && startInput === endInput)) {
        document.getElementById('fieldPremStart').value = '';
        document.getElementById('fieldPremEnd').value = '';
    }
    validateModalRealtime(true);
};

window.handleModalTimeChangeForFullPrem = function() {
    const isChecked = document.getElementById('fieldFullPremModal').checked;
    if (isChecked) {
        const startInput = document.getElementById('fieldStartTime').value;
        const endInput = document.getElementById('fieldEndTime').value;
        if (startInput && endInput && startInput !== endInput) {
            const times = calculateFullPremTimes(startInput, endInput);
            document.getElementById('fieldPremStart').value = times.start;
            document.getElementById('fieldPremEnd').value = times.end;
        } else {
            document.getElementById('fieldPremStart').value = startInput || '';
            document.getElementById('fieldPremEnd').value = '';
        }
    }
};

window.handleManualPremChange = function() {
    const checkbox = document.getElementById('fieldFullPremModal');
    if (checkbox && checkbox.checked) {
        checkbox.checked = false;
    }
};

window.handleFullPremClick = function(event, shiftId) {
    event.stopPropagation();
    event.preventDefault(); 

    const shift = window.shifts.find(s => String(s.id) === String(shiftId));
    if (!shift) return;

    const isChecking = !shift.fullPrem; 
    const hasManualPrem = Boolean(shift.premStartTime || shift.premEndTime); 

    if (isChecking && hasManualPrem) {
        showSmartAlertDialog(
            'עדכון נתוני פרמיה',
            'שים לב, קיימות נתוני פרמיה שהוזנו מראש. הפעלת "פרמיה מלאה" תעדכן נתונים אלו ותסנכרן אותם אוטומטית עם שעות המשמרת. האם להמשיך?',
            'עדכן וסנכרן',
            'ביטול',
            () => executeFullPremToggle(shift, true),
            () => {}
        );
    } else if (!isChecking && hasManualPrem) {
        showSmartAlertDialog(
            'מחיקת נתוני פרמיה',
            'ביטול סימון "פרמיה מלאה" יאפס את שעות הפרמיה המוגדרות כרגע. האם ברצונך להמשיך ולנקות את הנתונים?',
            'נקה נתונים',
            'ביטול',
            () => executeFullPremToggle(shift, false),
            () => {}
        );
    } else {
        executeFullPremToggle(shift, isChecking);
    }
};

function executeFullPremToggle(shift, isChecking) {
    shift.fullPrem = isChecking;
    if (isChecking) {
        if (shift.startTime && shift.startTime !== shift.endTime) {
            applyFullPremToShift(shift);
        }
    } else {
        shift.premStartTime = '';
        shift.premEndTime = '';
    }
    
    saveShifts(shift);
    if (currentView === 'history') renderShifts();
}

function buildShiftCardHTML(shift, overlappingIds) {
    const shiftIdStr = String(shift.id);
    const hasStart = Boolean(shift.startTime);
    const hasEnd = Boolean(shift.endTime);
    const isComplete = hasStart && hasEnd;

    const activeShiftObj = typeof getActiveShift === 'function' ? getActiveShift() : null;
    const isActive = Boolean(activeShiftObj && String(activeShiftObj.id) === shiftIdStr);
    const isIncomplete = !isComplete && !isActive;
    const isSelected = selectedShiftIds.has(shiftIdStr);
    const isOverlap = overlappingIds.has(shiftIdStr);

    const naltStart = Number(shift.naltStartMinutes ?? (shift.naltStartHours ? shift.naltStartHours * 60 : 0)) || 0;
    const naltEnd = Number(shift.naltEndMinutes ?? (shift.naltEndHours ? shift.naltEndHours * 60 : 0)) || 0;
    const totalNaltMins = naltStart + naltEnd;
    const hasNalt = totalNaltMins > 0;
    
    const hasPrem = Boolean(shift.premStartTime || shift.premEndTime);
    const hasInstructor = window.isUserInstructor && Boolean(shift.instructorStartTime || shift.instructorEndTime);
    const hasSiddur = Boolean(shift.siddur && shift.siddur.trim());
    const hasNotes = Boolean(shift.notes && shift.notes.trim());

    const { primary: siddurPrimary, secondary: siddurSecondary } = window.parseSiddurDisplay(shift.siddur);

    let secFontSize = '0.78rem';
    if (siddurSecondary.length > 24) {
        secFontSize = '0.62rem';
    } else if (siddurSecondary.length > 15) {
        secFontSize = '0.70rem';
    }

    const premDurationMins = (shift.premStartTime && shift.premEndTime) ? window.calculateDurationMinutes(shift.premStartTime, shift.premEndTime) : 0;
    const instructorDurationMins = (window.isUserInstructor && shift.instructorStartTime && shift.instructorEndTime) ? window.calculateDurationMinutes(shift.instructorStartTime, shift.instructorEndTime) : 0;
    const workDurationMins = (shift.startTime && shift.endTime) ? window.calculateDurationMinutes(shift.startTime, shift.endTime) : 0;

    let shiftHoursHtml = '';
    if (hasStart && hasEnd) {
        shiftHoursHtml = '<span class="sub-label">יציאה</span> <span class="val-time">' + shift.endTime + '</span> <span class="range-dash">–</span> <span class="val-time">' + shift.startTime + '</span> <span class="sub-label">כניסה</span>';
    } else if (hasStart) {
        shiftHoursHtml = '<span class="sub-label">כניסה</span> <span class="val-time">' + shift.startTime + '</span>';
    } else if (hasEnd) {
        shiftHoursHtml = '<span class="sub-label">יציאה</span> <span class="val-time">' + shift.endTime + '</span>';
    } else {
        shiftHoursHtml = '<span class="val-time">לא הוזן</span>';
    }

    const parts = (shift.date || '').split('-');
    const daysArr = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
    const dObj = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
    const dayName = 'יום ' + daysArr[dObj.getDay()];
    const dateFmt = parts.length === 3 ? parts[2] + '/' + parts[1] + '/' + parts[0] : '--/--/----';

    let naltStartRange = '';
    if (hasStart && naltStart > 0) {
        naltStartRange = shift.startTime + ' – ' + addMinutesToTime(shift.startTime, naltStart);
    }

    let naltEndRange = '';
    if (hasEnd && naltEnd > 0) {
        naltEndRange = subtractMinutesFromTime(shift.endTime, naltEnd) + ' – ' + shift.endTime;
    }

    let shiftTypeClass = '';
    if (hasStart) {
        const sType = getShiftTypeByStart(shift.startTime);
        if (sType) shiftTypeClass = 'type-' + sType;
    }

    let morningSvg = '<g fill="none" stroke-width="2" stroke-linecap="round"><path d="M3 14h18M7 14a5 5 0 0 1 10 0" stroke="url(#combined-grad-' + shiftIdStr + ')"/><path d="M12 3v4M6.34 5.34l2.12 2.12M17.66 5.34l-2.12 2.12M3.5 10h3M20.5 10h-3" stroke="url(#sun-grad-' + shiftIdStr + ')"/><path d="M5 18h14M8 21h8" stroke="url(#morning-grad-' + shiftIdStr + ')"/></g>';
    let noonSvg = '<g fill="url(#noon-grad-' + shiftIdStr + ')" stroke="url(#noon-grad-' + shiftIdStr + ')"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" fill="none" stroke-width="2" stroke-linecap="round"/></g>';
    let nightSvg = '<g><circle cx="11.5" cy="12" r="8" fill="url(#night-grad-' + shiftIdStr + ')" mask="url(#moon-mask-' + shiftIdStr + ')"/><path d="M19 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2zM14 10l.5 1 1 .5-1 .5-.5 1-.5-1-1-.5 1-.5.5-1zM18.5 13l.4.8.8.4-.8.4-.4.8-.4-.8-.8-.4.8-.4.4-.8z" fill="url(#night-grad-' + shiftIdStr + ')" stroke="none"/></g>';

    let cornerIconInner = '';
    let shiftTypeTitle = '';
    if (shiftTypeClass === 'type-morning') {
        cornerIconInner = morningSvg;
        shiftTypeTitle = 'משמרת בוקר';
    } else if (shiftTypeClass === 'type-noon') {
        cornerIconInner = noonSvg;
        shiftTypeTitle = 'משמרת צהריים';
    } else if (shiftTypeClass === 'type-night') {
        cornerIconInner = nightSvg;
        shiftTypeTitle = 'משמרת לילה';
    }

    let typeIconHtml = '';
    if (cornerIconInner) {
        typeIconHtml = '\
            <span class="shift-type-icon-inline" title="' + shiftTypeTitle + '">\
                <svg viewBox="0 0 24 24">\
                    <defs>\
                        <linearGradient id="morning-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#38bdf8"/>\
                            <stop offset="100%" stop-color="#0284c7"/>\
                        </linearGradient>\
                        <linearGradient id="combined-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="0%" y2="100%">\
                            <stop offset="0%" stop-color="#fbbf24"/>\
                            <stop offset="100%" stop-color="#38bdf8"/>\
                        </linearGradient>\
                        <linearGradient id="sun-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#fde047"/>\
                            <stop offset="100%" stop-color="#f59e0b"/>\
                        </linearGradient>\
                        <linearGradient id="noon-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#fef08a"/>\
                            <stop offset="50%" stop-color="#f59e0b"/>\
                            <stop offset="100%" stop-color="#d97706"/>\
                        </linearGradient>\
                        <linearGradient id="night-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#e9d5ff"/>\
                            <stop offset="50%" stop-color="#a855f7"/>\
                            <stop offset="100%" stop-color="#818cf8"/>\
                        </linearGradient>\
                        <mask id="moon-mask-' + shiftIdStr + '">\
                            <rect width="24" height="24" fill="white"/>\
                            <circle cx="15.5" cy="11.5" r="7.5" fill="black"/>\
                        </mask>\
                    </defs>\
                    ' + cornerIconInner + '\
                </svg>\
            </span>';
    }

    const naltSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.22.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.85 7h10.29l1.04 3H5.81l1.04-3zM19 17H5v-4.66l.12-.34h13.76l.12.34V17z"/><circle fill="currentColor" cx="7.5" cy="14.5" r="1.5"/><circle fill="currentColor" cx="16.5" cy="14.5" r="1.5"/></svg>';
    const premSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';
    const instructorSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3L1 9l4 2.18v6L12 21l7-3.82v-6l2-1.09V17h2V9L12 3zm6.82 6L12 12.72 5.18 9 12 5.28 18.82 9zM17 15.99l-5 2.73-5-2.73v-3.72L12 15l5-2.73v3.72z"/></svg>';
    const notesSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/></svg>';
    const overlapSvgIcon = '<svg class="svg-icon" width="14" height="14" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M12 1.5L0.8 21.5h22.4L12 1.5z M10.6 7h2.8v6.5h-2.8z M10.6 15.5h2.8v3h-2.8z"/></svg>';
    const clockCheckSvg = '<svg class="svg-icon tag-clock-icon" width="14" height="14" viewBox="0 0 24 24"><path d="M5.7 14.2A8 8 0 1 1 13 19"/><path d="M13 6v5h4.5"/><path d="M4.5 17.2l2.3 2.3 4.3-4.3"/></svg>';
    const clockAlertSvg = '<svg class="svg-icon tag-clock-icon" width="14" height="14" viewBox="0 0 24 24"><path d="M5.3 12.8A8 8 0 1 1 14.2 18.9"/><path d="M13 6v5h4.5"/><path class="triangle-fill" fill-rule="evenodd" d="M7.8 13.5L12 21H3.6ZM7.2 15.8H8.4V18.4H7.2ZM7.2 19.4H8.4V20.6H7.2Z"/></svg>';
    const clockSummarySvg = '<svg class="svg-icon clock-white" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7z"/></svg>';

    return '\
        <div class="shift-card ' + shiftTypeClass + ' ' + (isActive ? 'active-shift' : '') + ' ' + (isOverlap ? 'has-overlap' : '') + ' ' + (isIncomplete && !isActive ? 'incomplete' : '') + ' ' + (isSelected ? 'selected-for-delete' : '') + '" \
             data-id="' + shiftIdStr + '" \
             draggable="' + (isSortingMode ? 'true' : 'false') + '">\
            \
            <div class="shift-header" onclick="handleCardClick(event, \'' + shiftIdStr + '\')">\
                <div class="drag-handle-container">\
                    <svg class="svg-icon" width="20" height="20" viewBox="0 0 24 24" style="color: var(--text-muted);">\
                        <circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/>\
                        <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>\
                        <circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>\
                    </svg>\
                </div>\
                <div class="shift-content-block">\
                    <div class="shift-row-main">\
                        <div class="shift-date-box">\
                            <span class="shift-day-name">' + typeIconHtml + '<span>' + dayName + '</span></span>\
                            <span class="shift-formatted-date">' + dateFmt + '</span>\
                        </div>\
                        <div class="shift-middle-box">\
                            ' + (hasSiddur ? '<span class="shift-siddur-primary" style="' + (siddurPrimary.length > 10 ? 'font-size: 0.85rem;' : '') + '">' + siddurPrimary + '</span>' + (siddurSecondary ? '<span class="shift-siddur-secondary" style="font-size: ' + secFontSize + ';">' + siddurSecondary + '</span>' : '') : '') + '\
                        </div>\
                        <div class="shift-hours-summary">\
                            <div class="shift-time-range">' + (shift.startTime || '--:--') + ' - ' + (shift.endTime || '--:--') + '</div>\
                            <div class="shift-total-duration">' + calculateDuration(shift.startTime, shift.endTime) + '</div>\
                        </div>\
                    </div>\
                    <div class="shift-badges-row">\
                        <div class="badges-group-right">\
                            ' + (hasNalt ? '<span class="tag tag-nalt">' + naltSvgIcon + ' נל״ת</span>' : '') + '\
                            ' + (hasPrem ? '<span class="tag tag-prem">' + premSvgIcon + ' פרמיה</span>' : '') + '\
                            ' + (hasInstructor ? '<span class="tag tag-instructor">' + instructorSvgIcon + ' הדרכה</span>' : '') + '\
                            ' + (hasNotes ? '<span class="tag tag-notes" title="הערות">' + notesSvgIcon + ' הערות</span>' : '') + '\
                            ' + (isOverlap ? '<span class="tag tag-overlap">' + overlapSvgIcon + ' כפילות</span>' : '') + '\
                        </div>\
                        <div class="badges-group-left">\
                            ' + (isComplete ? '<span class="tag tag-complete" title="משמרת סגורה">' + clockCheckSvg + '</span>' : (!isActive ? '<span class="tag tag-alert" title="נתונים חסרים">' + clockAlertSvg + '</span>' : '')) + '\
                            <div class="select-checkbox-container">\
                                <div class="custom-checkbox">\
                                    <svg class="svg-icon" width="14" height="14" viewBox="0 0 24 24">\
                                        <path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/>\
                                    </svg>\
                                </div>\
                            </div>\
                        </div>\
                    </div>\
                </div>\
            </div>\
            \
            <div class="shift-details" id="details_' + shiftIdStr + '">\
                <div>\
                    <div class="details-inner">\
                        ' + (isOverlap ? '\
                        <div class="sub-breakdown">\
                            <div class="breakdown-item breakdown-item-overlap" style="border-bottom: none; padding-bottom: 0;">\
                                <span class="breakdown-label breakdown-label-overlap">\
                                    ' + overlapSvgIcon + '\
                                    שים לב:\
                                </span>\
                                <span class="breakdown-value breakdown-value-overlap">קיימת חפיפת שעות עם משמרת נוספת</span>\
                            </div>\
                        </div>' : '') + '\
                        \
                        <div class="sub-breakdown">\
                            <div class="breakdown-item" style="border-bottom: none; padding-bottom: 0;">\
                                <span class="breakdown-label">' + clockSummarySvg + ' משמרת ' + (workDurationMins > 0 ? '(' + window.formatMinutesToHM(workDurationMins) + ')' : '') + ':</span>\
                                <div class="breakdown-value breakdown-value-work">' + shiftHoursHtml + '</div>\
                            </div>\
                        </div>\
                        \
                        ' + (hasNalt ? '\
                        <div class="sub-breakdown">\
                            ' + (naltStart > 0 ? '\
                            <div class="breakdown-item">\
                                <span class="breakdown-label breakdown-label-nalt">' + naltSvgIcon + ' נל״ת הלוך (' + window.formatMinutesToHM(naltStart) + '):</span>\
                                <span class="breakdown-value breakdown-value-nalt">' + naltStartRange + '</span>\
                            </div>' : '') + '\
                            ' + (naltEnd > 0 ? '\
                            <div class="breakdown-item">\
                                <span class="breakdown-label breakdown-label-nalt">' + naltSvgIcon + ' נל״ת חזור (' + window.formatMinutesToHM(naltEnd) + '):</span>\
                                <span class="breakdown-value breakdown-value-nalt">' + naltEndRange + '</span>\
                            </div>' : '') + '\
                        </div>' : '') + '\
                        \
                        ' + (hasPrem ? '\
                        <div class="sub-breakdown">\
                            <div class="breakdown-item">\
                                <span class="breakdown-label breakdown-label-prem">' + premSvgIcon + ' פרמיה ' + (premDurationMins > 0 ? '(' + window.formatMinutesToHM(premDurationMins) + ')' : '') + ':</span>\
                                <span class="breakdown-value breakdown-value-prem">' + (shift.premStartTime || '---') + ' – ' + (shift.premEndTime || '---') + '</span>\
                            </div>\
                        </div>' : '') + '\
                        \
                        ' + (window.isUserInstructor && hasInstructor ? '\
                        <div class="sub-breakdown">\
                            <div class="breakdown-item">\
                                <span class="breakdown-label breakdown-label-instructor">' + instructorSvgIcon + ' הדרכה ' + (instructorDurationMins > 0 ? '(' + window.formatMinutesToHM(instructorDurationMins) + ')' : '') + ':</span>\
                                <span class="breakdown-value breakdown-value-instructor">' + (shift.instructorStartTime || '---') + ' – ' + (shift.instructorEndTime || '---') + '</span>\
                            </div>\
                        </div>' : '') + '\
                        \
                        ' + (hasNotes ? '\
                        <div class="notes-display-box">\
                            <span class="notes-label">' + notesSvgIcon + ' הערות:</span>\
                            <span class="notes-text">' + shift.notes + '</span>\
                        </div>' : '') + '\
                        \
                        <div class="card-actions-bar">\
                            <button class="btn-secondary btn-card-edit" onclick="event.stopPropagation(); openShiftModal(\'' + shiftIdStr + '\')">עריכה / השלמת חוסר</button>\
                            <button class="btn-secondary btn-danger-outline" onclick="event.stopPropagation(); deleteShift(\'' + shiftIdStr + '\')">מחיקה</button>\
                        </div>\
                    </div>\
                </div>\
            </div>\
        </div>\
    ';
}

function getTodayDateString() {
    const today = new Date();
    return today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
}

function formatCompactDuration(start, end) {
    if (!start || !end) return '(0:00)';
    const mins = calculateDurationMinutes(start, end);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return '(' + h + ':' + String(m).padStart(2, '0') + ')';
}

function formatDurationHoursUnit(start, end) {
    if (!start || !end) return '--';
    const mins = calculateDurationMinutes(start, end);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) {
        return '0:' + String(m).padStart(2, '0') + ' דק׳';
    }
    return h + ':' + String(m).padStart(2, '0') + ' שעות';
}

function buildCompactShiftRowHTML(shift, overlappingIds) {
    const shiftIdStr = String(shift.id);
    const hasStart = Boolean(shift.startTime);
    const hasEnd = Boolean(shift.endTime);
    const isComplete = hasStart && hasEnd;

    const activeShiftObj = typeof getActiveShift === 'function' ? getActiveShift() : null;
    const isActive = Boolean(activeShiftObj && String(activeShiftObj.id) === shiftIdStr);
    const isIncomplete = !isComplete && !isActive;
    const isSelected = selectedShiftIds.has(shiftIdStr);
    const isOverlap = overlappingIds.has(shiftIdStr);

    const naltSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.22.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.85 7h10.29l1.04 3H5.81l1.04-3zM19 17H5v-4.66l.12-.34h13.76l.12.34V17z"/><circle fill="currentColor" cx="7.5" cy="14.5" r="1.5"/><circle fill="currentColor" cx="16.5" cy="14.5" r="1.5"/></svg>';
    const premSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';
    const instructorSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3L1 9l4 2.18v6L12 21l7-3.82v-6l2-1.09V17h2V9L12 3zm6.82 6L12 12.72 5.18 9 12 5.28 18.82 9zM17 15.99l-5 2.73-5-2.73v-3.72L12 15l5-2.73v3.72z"/></svg>';
    const notesSvgIcon = '<svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/></svg>';
    const overlapSvgIcon = '<svg class="svg-icon" width="14" height="14" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M12 1.5L0.8 21.5h22.4L12 1.5z M10.6 7h2.8v6.5h-2.8z M10.6 15.5h2.8v3h-2.8z"/></svg>';
    const clockCheckSvg = '<svg class="svg-icon tag-clock-icon" width="15" height="15" viewBox="0 0 24 24"><path d="M5.7 14.2A8 8 0 1 1 13 19"/><path d="M13 6v5h4.5"/><path d="M4.5 17.2l2.3 2.3 4.3-4.3"/></svg>';
    const clockAlertSvg = '<svg class="svg-icon tag-clock-icon" width="15" height="15" viewBox="0 0 24 24"><path d="M5.3 12.8A8 8 0 1 1 14.2 18.9"/><path d="M13 6v5h4.5"/><path class="triangle-fill" fill-rule="evenodd" d="M7.8 13.5L12 21H3.6ZM7.2 15.8H8.4V18.4H7.2ZM7.2 19.4H8.4V20.6H7.2Z"/></svg>';
    const clockSummarySvg = '<svg class="svg-icon clock-white" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7z"/></svg>';

    const naltStart = Number(shift.naltStartMinutes ?? (shift.naltStartHours ? shift.naltStartHours * 60 : 0)) || 0;
    const naltEnd = Number(shift.naltEndMinutes ?? (shift.naltEndHours ? shift.naltEndHours * 60 : 0)) || 0;
    const totalNaltMins = naltStart + naltEnd;
    const hasNalt = totalNaltMins > 0;
    
    const hasPrem = Boolean(shift.premStartTime || shift.premEndTime);
    const hasInstructor = window.isUserInstructor && Boolean(shift.instructorStartTime || shift.instructorEndTime);
    const hasSiddur = Boolean(shift.siddur && shift.siddur.trim());
    const hasNotes = Boolean(shift.notes && shift.notes.trim());

    const { primary: siddurPrimary, secondary: siddurSecondary } = window.parseSiddurDisplay(shift.siddur);

    const premDurationMins = (shift.premStartTime && shift.premEndTime) ? window.calculateDurationMinutes(shift.premStartTime, shift.premEndTime) : 0;
    const instructorDurationMins = (window.isUserInstructor && shift.instructorStartTime && shift.instructorEndTime) ? window.calculateDurationMinutes(shift.instructorStartTime, shift.instructorEndTime) : 0;
    const workDurationMins = (shift.startTime && shift.endTime) ? window.calculateDurationMinutes(shift.startTime, shift.endTime) : 0;

    let shiftHoursHtml = '';
    if (hasStart && hasEnd) {
        shiftHoursHtml = '<span class="sub-label">יציאה</span> <span class="val-time">' + shift.endTime + '</span> <span class="range-dash">–</span> <span class="val-time">' + shift.startTime + '</span> <span class="sub-label">כניסה</span>';
    } else if (hasStart) {
        shiftHoursHtml = '<span class="sub-label">כניסה</span> <span class="val-time">' + shift.startTime + '</span>';
    } else if (hasEnd) {
        shiftHoursHtml = '<span class="sub-label">יציאה</span> <span class="val-time">' + shift.endTime + '</span>';
    } else {
        shiftHoursHtml = '<span class="val-time">לא הוזן</span>';
    }

    const parts = (shift.date || '').split('-');
    const daysArr = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
    const dObj = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
    const dayName = 'יום ' + daysArr[dObj.getDay()];
    const dateFmt = parts.length === 3 ? parts[2] + '/' + parts[1] + '/' + parts[0] : '--/--/----';

    let naltStartRange = '';
    if (hasStart && naltStart > 0) {
        naltStartRange = shift.startTime + ' – ' + addMinutesToTime(shift.startTime, naltStart);
    }

    let naltEndRange = '';
    if (hasEnd && naltEnd > 0) {
        naltEndRange = subtractMinutesFromTime(shift.endTime, naltEnd) + ' – ' + shift.endTime;
    }

    let naltHtml = '';
    if (naltStart > 0 && naltEnd > 0) {
        naltHtml = '\
            <div class="compact-detail-row nalt-color">\
                <span class="compact-row-icon">' + naltSvgIcon + '</span>\
                <div class="compact-row-box compact-multi-line-box">\
                    <div class="compact-box-line">\
                        <span class="duo-item"><span class="label">נל״ת הלוך (' + window.formatMinutesToHM(naltStart) + '):</span> <span class="val">' + naltStartRange + '</span></span>\
                    </div>\
                    <div class="compact-box-line">\
                        <span class="duo-item"><span class="label">נל״ת חזור (' + window.formatMinutesToHM(naltEnd) + '):</span> <span class="val">' + naltEndRange + '</span></span>\
                    </div>\
                </div>\
            </div>';
    } else if (naltStart > 0) {
        naltHtml = '\
            <div class="compact-detail-row nalt-color">\
                <span class="compact-row-icon">' + naltSvgIcon + '</span>\
                <div class="compact-row-box">\
                    <span class="duo-item"><span class="label">נל״ת הלוך (' + window.formatMinutesToHM(naltStart) + '):</span> <span class="val">' + naltStartRange + '</span></span>\
                </div>\
            </div>';
    } else if (naltEnd > 0) {
        naltHtml = '\
            <div class="compact-detail-row nalt-color">\
                <span class="compact-row-icon">' + naltSvgIcon + '</span>\
                <div class="compact-row-box">\
                    <span class="duo-item"><span class="label">נל״ת חזור (' + window.formatMinutesToHM(naltEnd) + '):</span> <span class="val">' + naltEndRange + '</span></span>\
                </div>\
            </div>';
    }

    let shiftTypeClass = '';
    if (hasStart) {
        const sType = getShiftTypeByStart(shift.startTime);
        if (sType) shiftTypeClass = 'type-' + sType;
    }

    let morningSvg = '<g fill="none" stroke-width="2" stroke-linecap="round"><path d="M3 14h18M7 14a5 5 0 0 1 10 0" stroke="url(#c-comb-grad-' + shiftIdStr + ')"/><path d="M12 3v4M6.34 5.34l2.12 2.12M17.66 5.34l-2.12 2.12M3.5 10h3M20.5 10h-3" stroke="url(#c-sun-grad-' + shiftIdStr + ')"/><path d="M5 18h14M8 21h8" stroke="url(#c-morn-grad-' + shiftIdStr + ')"/></g>';
    let noonSvg = '<g fill="url(#c-noon-grad-' + shiftIdStr + ')" stroke="url(#c-noon-grad-' + shiftIdStr + ')"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" fill="none" stroke-width="2" stroke-linecap="round"/></g>';
    let nightSvg = '<g><circle cx="11.5" cy="12" r="8" fill="url(#c-night-grad-' + shiftIdStr + ')" mask="url(#c-moon-mask-' + shiftIdStr + ')"/><path d="M19 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2zM14 10l.5 1 1 .5-1 .5-.5 1-.5-1-1-.5 1-.5.5-1zM18.5 13l.4.8.8.4-.8.4-.4.8-.4-.8-.8-.4.8-.4.4-.8z" fill="url(#c-night-grad-' + shiftIdStr + ')" stroke="none"/></g>';

    let cornerIconInner = '';
    let shiftTypeTitle = '';
    if (shiftTypeClass === 'type-morning') {
        cornerIconInner = morningSvg;
        shiftTypeTitle = 'משמרת בוקר';
    } else if (shiftTypeClass === 'type-noon') {
        cornerIconInner = noonSvg;
        shiftTypeTitle = 'משמרת צהריים';
    } else if (shiftTypeClass === 'type-night') {
        cornerIconInner = nightSvg;
        shiftTypeTitle = 'משמרת לילה';
    }

    let typeIconHtml = '';
    if (cornerIconInner) {
        typeIconHtml = '\
            <span class="shift-type-icon-inline" title="' + shiftTypeTitle + '">\
                <svg viewBox="0 0 24 24">\
                    <defs>\
                        <linearGradient id="c-morn-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#38bdf8"/>\
                            <stop offset="100%" stop-color="#0284c7"/>\
                        </linearGradient>\
                        <linearGradient id="c-comb-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="0%" y2="100%">\
                            <stop offset="0%" stop-color="#fbbf24"/>\
                            <stop offset="100%" stop-color="#38bdf8"/>\
                        </linearGradient>\
                        <linearGradient id="c-sun-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#fde047"/>\
                            <stop offset="100%" stop-color="#f59e0b"/>\
                        </linearGradient>\
                        <linearGradient id="c-noon-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#fef08a"/>\
                            <stop offset="50%" stop-color="#f59e0b"/>\
                            <stop offset="100%" stop-color="#d97706"/>\
                        </linearGradient>\
                        <linearGradient id="c-night-grad-' + shiftIdStr + '" x1="0%" y1="0%" x2="100%" y2="100%">\
                            <stop offset="0%" stop-color="#e9d5ff"/>\
                            <stop offset="50%" stop-color="#a855f7"/>\
                            <stop offset="100%" stop-color="#818cf8"/>\
                        </linearGradient>\
                        <mask id="c-moon-mask-' + shiftIdStr + '">\
                            <rect width="24" height="24" fill="white"/>\
                            <circle cx="15.5" cy="11.5" r="7.5" fill="black"/>\
                        </mask>\
                    </defs>\
                    ' + cornerIconInner + '\
                </svg>\
            </span>';
    }

    const durationText = formatDurationHoursUnit(shift.startTime, shift.endTime);
    const compactDurationText = formatCompactDuration(shift.startTime, shift.endTime);

    return '\
        <div class="shift-card compact-shift-card ' + shiftTypeClass + ' ' + (isActive ? 'active-shift' : '') + ' ' + (isOverlap ? 'has-overlap' : '') + ' ' + (isIncomplete && !isActive ? 'incomplete' : '') + ' ' + (isSelected ? 'selected-for-delete' : '') + '" \
             data-id="' + shiftIdStr + '" \
             draggable="' + (isSortingMode ? 'true' : 'false') + '">\
            \
            <div class="shift-header compact-shift-header" onclick="handleCardClick(event, \'' + shiftIdStr + '\')">\
                <div class="compact-header-content">\
                    <div class="compact-row-top">\
                        <div class="compact-top-right">\
                            <span class="compact-day-line">' + typeIconHtml + '<span>' + dayName + '</span></span>\
                        </div>\
                        <div class="compact-top-left">\
                            <span class="compact-siddur-title">' + (hasSiddur ? siddurPrimary : 'משמרת') + '</span>\
                        </div>\
                    </div>\
                    <div class="compact-row-bottom">\
                        <div class="compact-bottom-right">\
                            <span class="compact-date-str">' + dateFmt + '</span>\
                            <div class="compact-tags-group">\
                                ' + (hasNalt ? '<span class="tag tag-nalt tag-compact" title="נל״ת">' + naltSvgIcon + '</span>' : '') + '\
                                ' + (hasPrem ? '<span class="tag tag-prem tag-compact" title="פרמיה">' + premSvgIcon + '</span>' : '') + '\
                                ' + (hasInstructor ? '<span class="tag tag-instructor tag-compact" title="הדרכה">' + instructorSvgIcon + '</span>' : '') + '\
                                ' + (hasNotes ? '<span class="tag tag-notes tag-compact" title="הערות">' + notesSvgIcon + '</span>' : '') + '\
                                ' + (isOverlap ? '<span class="tag tag-overlap tag-compact" title="חפיפת שעות">' + overlapSvgIcon + '</span>' : '') + '\
                            </div>\
                        </div>\
                        <div class="compact-bottom-left">\
                            <div class="compact-status-col">\
                                ' + (isComplete ? '<span class="compact-status-icon status-complete" title="משמרת סגורה">' + clockCheckSvg + '</span>' : (!isActive ? '<span class="compact-status-icon status-alert" title="נתונים חסרים">' + clockAlertSvg + '</span>' : '')) + '\
                            </div>\
                            <div class="compact-time-row">\
                                <span class="compact-time-range">' + (shift.startTime || '--:--') + ' - ' + (shift.endTime || '--:--') + '</span> \
                                <span class="compact-total-duration">' + compactDurationText + '</span>\
                            </div>\
                        </div>\
                    </div>\
                </div>\
                <div class="drag-handle-container">\
                    <svg class="svg-icon" width="18" height="18" viewBox="0 0 24 24" style="color: var(--text-muted);">\
                        <circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/>\
                        <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>\
                        <circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>\
                    </svg>\
                </div>\
                <div class="select-checkbox-container">\
                    <div class="custom-checkbox">\
                        <svg class="svg-icon" width="14" height="14" viewBox="0 0 24 24">\
                            <path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/>\
                        </svg>\
                    </div>\
                </div>\
            </div>\
            \
            <div class="shift-details" id="details_' + shiftIdStr + '">\
                <div>\
                    <div class="compact-details-inner">\
                        <div class="compact-expanded-body">\
                            <div class="compact-expanded-info">\
                                ' + (isOverlap ? '\
                                <div class="compact-detail-row overlap-color">\
                                    <span class="compact-row-icon">' + overlapSvgIcon + '</span>\
                                    <div class="compact-row-box">\
                                        <span class="label">שים לב:</span> <span class="val">קיימת חפיפת שעות עם משמרת נוספת</span>\
                                    </div>\
                                </div>' : '') + '\
                                \
                                ' + (hasSiddur && siddurSecondary ? '\
                                <div class="compact-detail-row route-color">\
                                    <span class="compact-row-icon route-icon">↳</span>\
                                    <div class="compact-row-box">\
                                        <span class="label">מסלול:</span> <span class="val">' + siddurSecondary + '</span>\
                                    </div>\
                                </div>' : '') + '\
                                \
                                <div class="compact-detail-row time-summary-color">\
                                    <span class="compact-row-icon">' + clockSummarySvg + '</span>\
                                    <div class="compact-row-box">\
                                        <span class="label">משמרת ' + (workDurationMins > 0 ? '(' + window.formatMinutesToHM(workDurationMins) + ')' : '') + ':</span>\
                                        <div class="val breakdown-value-work">' + shiftHoursHtml + '</div>\
                                    </div>\
                                </div>\
                                \
                                ' + naltHtml + '\
                                \
                                ' + (hasPrem ? '\
                                <div class="compact-detail-row prem-color">\
                                    <span class="compact-row-icon">' + premSvgIcon + '</span>\
                                    <div class="compact-row-box">\
                                        <span class="label">פרמיה ' + (premDurationMins > 0 ? '(' + window.formatMinutesToHM(premDurationMins) + ')' : '') + ':</span>\
                                        <span class="val">' + (shift.premStartTime || '---') + ' – ' + (shift.premEndTime || '---') + '</span>\
                                    </div>\
                                </div>' : '') + '\
                                \
                                ' + (window.isUserInstructor && hasInstructor ? '\
                                <div class="compact-detail-row instructor-color">\
                                    <span class="compact-row-icon">' + instructorSvgIcon + '</span>\
                                    <div class="compact-row-box">\
                                        <span class="label">הדרכה ' + (instructorDurationMins > 0 ? '(' + window.formatMinutesToHM(instructorDurationMins) + ')' : '') + ':</span>\
                                        <span class="val">' + (shift.instructorStartTime || '---') + ' – ' + (shift.instructorEndTime || '---') + '</span>\
                                    </div>\
                                </div>' : '') + '\
                                \
                                ' + (hasNotes ? '\
                                <div class="compact-detail-row notes-color">\
                                    <span class="compact-row-icon">' + notesSvgIcon + '</span>\
                                    <div class="compact-row-box">\
                                        <span class="label">הערות:</span>\
                                        <span class="val">' + shift.notes + '</span>\
                                    </div>\
                                </div>' : '') + '\
                            </div>\
                            \
                            <div class="compact-actions-row">\
                                <button class="compact-action-chip btn-edit" title="עריכה / השלמת חוסר" onclick="event.stopPropagation(); openShiftModal(\'' + shiftIdStr + '\')">\
                                    <svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>\
                                    <span>עריכה</span>\
                                </button>\
                                <button class="compact-action-chip btn-delete" title="מחיקה" onclick="event.stopPropagation(); deleteShift(\'' + shiftIdStr + '\')">\
                                    <svg class="svg-icon" width="13" height="13" viewBox="0 0 24 24"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>\
                                    <span>מחיקה</span>\
                                </button>\
                            </div>\
                        </div>\
                    </div>\
                </div>\
            </div>\
        </div>\
    ';
}

let currentShiftSearchQuery = '';

window.toggleShiftSearch = function() {
    const bar = document.getElementById('monthNavBar');
    const btn = document.getElementById('btnSearchToggle');
    const input = document.getElementById('shiftSearchInput');
    if (!bar) return;
    const isSearching = bar.classList.contains('is-searching');
    if (isSearching) {
        closeShiftSearch();
    } else {
        if (window.closeMonthlySummaryPopover) window.closeMonthlySummaryPopover();
        if (window.closeMonthPickerPopover) window.closeMonthPickerPopover();
        // Open search panel immediately on click
        bar.classList.add('is-searching');
        if (input) {
            input.focus();
        }

        // Show glass in bright blue first, then morph smoothly to red X
        if (btn) {
            btn.classList.remove('search-has-morphed-close');
            btn.classList.add('search-highlight-blue');
            clearTimeout(window._searchMorphTimer);
            window._searchMorphTimer = setTimeout(() => {
                if (bar.classList.contains('is-searching')) {
                    btn.classList.add('search-has-morphed-close');
                }
            }, 260);
        }
    }
};

window.closeShiftSearch = function() {
    const bar = document.getElementById('monthNavBar');
    const btn = document.getElementById('btnSearchToggle');
    const input = document.getElementById('shiftSearchInput');
    const clearBtn = document.getElementById('btnSearchClear');
    clearTimeout(window._searchMorphTimer);
    if (bar) bar.classList.remove('is-searching');
    if (btn) btn.classList.remove('search-highlight-blue', 'search-has-morphed-close');
    if (input) input.value = '';
    if (clearBtn) clearBtn.classList.remove('visible');
    currentShiftSearchQuery = '';
    renderShifts();
};

window.clearShiftSearch = function() {
    const input = document.getElementById('shiftSearchInput');
    const clearBtn = document.getElementById('btnSearchClear');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.classList.remove('visible');
    currentShiftSearchQuery = '';
    renderShifts();
};

window.handleShiftSearchInput = function(val) {
    currentShiftSearchQuery = (val || '').trim().toLowerCase();
    const clearBtn = document.getElementById('btnSearchClear');
    if (clearBtn) {
        clearBtn.classList.toggle('visible', Boolean(currentShiftSearchQuery));
    }
    renderShifts();
};

function normalizeSearchText(str) {
    if (!str) return '';
    return str
        .toLowerCase()
        .replace(/["'״׳`]/g, '')       // מסיר גרשיים וגרשים
        .replace(/[\u0591-\u05C7]/g, '')// מסיר ניקוד
        .trim();
}

function matchesShiftSearch(shift, rawQuery) {
    if (!rawQuery) return true;
    const qTrim = rawQuery.trim();
    const qNorm = normalizeSearchText(qTrim);
    if (!qNorm) return true;

    // 1. חיפוש תגיות בזמן אמת (Prefix Matching תוך כדי הקלדה)
    // פרמיה / פרימיה (פ, פר, פרי, פרמ, פרמי, פרימיה, פרמיה)
    const isPremMatch = ['פרמיה', 'פרימיה'].some(w => w.startsWith(qNorm) || qNorm.startsWith(w));
    if (isPremMatch) {
        if (shift.premStartTime && shift.premEndTime) return true;
    }

    // נל"ת / נלת (נ, נל, נלת)
    const isNaltMatch = ['נלת', 'נל"ת'].some(w => normalizeSearchText(w).startsWith(qNorm));
    if (isNaltMatch && qNorm.length >= 2) {
        const nalt = (Number(shift.naltStartMinutes) || 0) + (Number(shift.naltEndMinutes) || 0);
        if (nalt > 0) return true;
    }

    // הדרכה (הד, הדר, הדרכ, הדרכה)
    if ('הדרכה'.startsWith(qNorm) && qNorm.length >= 2) {
        if (shift.instructorStartTime && shift.instructorEndTime) return true;
    }

    // הערות (ה, הע, הער, הערה, הערות)
    const isNotesMatch = ['הערות', 'הערה'].some(w => w.startsWith(qNorm) || qNorm.startsWith(w));
    if (isNotesMatch) {
        if (shift.notes && shift.notes.trim()) return true;
    }

    // 2. חיפוש סוגי משמרות בזמן אמת (בוקר / צהריים / לילה)
    let isMorning = 'בוקר'.startsWith(qNorm) && qNorm.length >= 2;
    let isNoon = ('צהרים'.startsWith(qNorm) || 'צהריים'.startsWith(qNorm)) && qNorm.length >= 2;
    let isNight = 'לילה'.startsWith(qNorm) && qNorm.length >= 2;

    if (shift.startTime && (isMorning || isNoon || isNight)) {
        const sType = getShiftTypeByStart(shift.startTime);
        if (isMorning && sType === 'morning') return true;
        if (isNoon && sType === 'noon') return true;
        if (isNight && sType === 'night') return true;
    }

    // 3. חיפוש תאריכים מתמשך בזמן אמת (2, 2., 2.9, 02/09, 2/9/26, 2026-09-02)
    if (shift.date) {
        const [sYear, sMonth, sDay] = shift.date.split('-'); // 2026, 09, 02
        const sDayNum = parseInt(sDay, 10);                  // 2
        const sMonthNum = parseInt(sMonth, 10);              // 9
        const sYearShort = sYear ? sYear.slice(-2) : '';     // 26

        // בדיקה לפי שם יום תוך כדי הקלדה (ר, רא, ראש, ראשו, ראשון)
        const dayNames = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
        const dayIdx = new Date(Number(sYear), sMonthNum - 1, sDayNum).getDay();
        const dayName = dayNames[dayIdx] || '';
        if (dayName.startsWith(qNorm) || dayName.includes(qNorm) || ('יום ' + dayName).includes(qNorm)) {
            return true;
        }

        // אם המשתמש מקליד תאריך עם מפריד (. או / או -)
        const dateQueryParts = qTrim.split(/[./\-]/).map(p => p.trim());
        if (dateQueryParts.length > 1) {
            const qD = parseInt(dateQueryParts[0], 10);
            const rawM = dateQueryParts[1];
            const qM = rawM ? parseInt(rawM, 10) : null;
            const qY = dateQueryParts[2] ? dateQueryParts[2].trim() : null;

            if (!isNaN(qD) && qD === sDayNum) {
                // הקליד למשל "2." או "2/" (עוד לא סיים להקליד חודש)
                if (!rawM) return true;
                // הקליד חודש למשל "2.9"
                if (!isNaN(qM) && qM === sMonthNum) {
                    if (!qY) return true;
                    if (qY === sYear || qY === sYearShort || sYear.startsWith(qY)) return true;
                }
            }
        } else if (!isNaN(Number(qTrim)) && Number(qTrim) > 0 && Number(qTrim) <= 31) {
            // הקליד רק מספר בודד (למשל "2" או "02") - התאמת יום בחודש
            if (parseInt(qTrim, 10) === sDayNum) {
                return true;
            }
        }
    }

    // 4. בדיקת טקסט חופשי: סידור והערות תוך כדי הקלדה
    if (shift.siddur) {
        const sNorm = normalizeSearchText(shift.siddur);
        if (sNorm.includes(qNorm)) return true;
    }

    if (shift.notes) {
        const nNorm = normalizeSearchText(shift.notes);
        if (nNorm.includes(qNorm)) return true;
    }

    // 5. בדיקת שעות ישירה (08, 08:, 08:00 וכו')
    if (shift.startTime && shift.startTime.includes(qTrim)) return true;
    if (shift.endTime && shift.endTime.includes(qTrim)) return true;

    return false;
}

function renderShifts() {
    const container = document.getElementById('shiftsContainer');
    if (!container) return;

    if (!activeMonthKey || activeMonthKey === 'NONE') {
        activeMonthKey = getInitialMonthKey();
    }

    const expandedIds = Array.from(container.querySelectorAll('.shift-details.expanded'))
                            .map(el => el.closest('.shift-card').getAttribute('data-id'));

    // Filter shifts for the active month
    let mShifts = (window.shifts || []).filter(s => (s.date || '').startsWith(activeMonthKey));

    if (currentShiftSearchQuery) {
        mShifts = mShifts.filter(s => matchesShiftSearch(s, currentShiftSearchQuery));
    }

    // Update navigation bar labels and buttons state
    const titleEl = document.getElementById('monthNavTitle');
    const countEl = document.getElementById('monthNavCount');
    if (titleEl) titleEl.textContent = formatMonthName(activeMonthKey);
    if (countEl) countEl.textContent = '(' + mShifts.length + ')';
    updateMonthNavButtonsState();

    if (mShifts.length === 0) {
        if (currentShiftSearchQuery) {
            container.innerHTML = '\
                <div class="empty-state">\
                    <p>לא נמצאו משמרות התואמות לחיפוש "' + currentShiftSearchQuery + '".<br><span style="font-size:0.85rem; color: var(--accent-cyan); cursor:pointer;" onclick="clearShiftSearch()">נקה חיפוש</span></p>\
                </div>\
            ';
        } else {
            container.innerHTML = '\
                <div class="empty-state">\
                    <p>אין משמרות מתועדות לחודש ' + formatMonthName(activeMonthKey) + '.<br>לחץ על "כניסה למשמרת" או "+" כדי להוסיף.</p>\
                </div>\
            ';
        }
        return;
    }

    const overlappingIds = calculateOverlaps();

    if (isCompactShiftView) {
        container.innerHTML = '\
            <div class="shifts-list-inner shifts-compact-mode">\
                ' + mShifts.map(shift => buildCompactShiftRowHTML(shift, overlappingIds)).join('') + '\
            </div>\
        ';
    } else {
        container.innerHTML = '\
            <div class="shifts-list-inner">\
                ' + mShifts.map(shift => buildShiftCardHTML(shift, overlappingIds)).join('') + '\
            </div>\
        ';
    }

    if (isMultiPanelMode) {
        container.querySelectorAll('.shift-details').forEach(details => {
            details.classList.add('expanded');
        });
    } else {
        expandedIds.forEach(id => {
            const card = container.querySelector('.shift-card[data-id="' + id + '"]');
            if (card) {
                const details = card.querySelector('.shift-details');
                if (details) details.classList.add('expanded');
            }
        });
    }

    setupDragAndDrop();
    setupGlobalInteractions();
}

function getValidationState() {
    const shiftStart = document.getElementById('fieldStartTime').value || '';
    const shiftEnd = document.getElementById('fieldEndTime').value || '';
    const premStart = document.getElementById('fieldPremStart').value || '';
    const premEnd = document.getElementById('fieldPremEnd').value || '';

    let startInvalid = false;
    let endInvalid = false;
    let bothEmptyInvalid = false;
    let premStartInvalid = false;
    let premEndInvalid = false;
    let shiftErrorMsg = '';
    let premErrorMsg = '';

    if (!shiftStart && !shiftEnd) {
        startInvalid = true;
        endInvalid = true;
        bothEmptyInvalid = true;
        shiftErrorMsg = 'חסרה שעת כניסה או יציאה';
    } else if (shiftStart && shiftEnd && shiftStart === shiftEnd) {
        startInvalid = true;
        endInvalid = true;
        shiftErrorMsg = 'שעות כניסה ויציאה זהות';
    } else if (shiftStart && shiftEnd) {
        let sStartMins = timeToMinutes(shiftStart);
        let sEndMins = timeToMinutes(shiftEnd);
        if (sEndMins <= sStartMins) sEndMins += 1440;
        if (sEndMins - sStartMins > 780) {
            startInvalid = true;
            endInvalid = true;
            shiftErrorMsg = 'חריגה מ-13 שעות';
        }
    }

    let sStartMins = timeToMinutes(shiftStart);
    let sEndMins = shiftEnd ? timeToMinutes(shiftEnd) : sStartMins + 1440;
    if (shiftStart && shiftEnd && sEndMins <= sStartMins) sEndMins += 1440;
    if (!shiftStart && shiftEnd) sStartMins = sEndMins - 1440;
    
    let adjustedSStart = sStartMins;
    let adjustedSEnd = sEndMins;

    if (premStart && (shiftStart || shiftEnd)) {
        let pStartMins = timeToMinutes(premStart);
        while (pStartMins < adjustedSStart) pStartMins += 1440;
        if (pStartMins < adjustedSStart || pStartMins > adjustedSEnd) {
            premStartInvalid = true;
            premErrorMsg = 'תחילת הפרמיה חורגת מהמשמרת';
        }
    }

    if (premEnd && (shiftEnd || shiftStart)) {
        let pEndMins = timeToMinutes(premEnd);
        while (pEndMins < adjustedSStart) pEndMins += 1440;
        if (pEndMins > adjustedSEnd) {
            premEndInvalid = true;
            premErrorMsg = 'סיום הפרמיה חורג מהמשמרת';
        }
    }

    if (premStart && premEnd) {
        let pStartMins = timeToMinutes(premStart);
        while (pStartMins < adjustedSStart) pStartMins += 1440;
        let pEndMins = timeToMinutes(premEnd);
        while (pEndMins < adjustedSStart) pEndMins += 1440;
        
        let premDuration = pEndMins - pStartMins;
        if (premDuration < 0) premDuration += 1440;
        let shiftDuration = adjustedSEnd - adjustedSStart;
        
        if (premDuration > shiftDuration + 2 || premDuration === 0) {
            premStartInvalid = true;
            premEndInvalid = true;
            premErrorMsg = 'זמני הפרמיה שגויים';
        }
    }

    return {
        valid: !startInvalid && !endInvalid && !premStartInvalid && !premEndInvalid,
        startInvalid,
        endInvalid,
        bothEmptyInvalid,
        premStartInvalid,
        premEndInvalid,
        shiftError: shiftErrorMsg,
        premError: premErrorMsg
    };
}

window.saveShiftDirect = function() {
    const editId = document.getElementById('editShiftId').value;
    const siddurVal = document.getElementById('fieldSiddur').value.trim();
    let dateVal = document.getElementById('fieldDate').value;
    if (!dateVal) {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        dateVal = y + '-' + m + '-' + d;
    }

    const startVal = document.getElementById('fieldStartTime').value || null;
    const endVal = document.getElementById('fieldEndTime').value || null;
    const naltStartVal = window.getNaltFieldValue('Start');
    const naltEndVal = window.getNaltFieldValue('End');
    const fullPremVal = document.getElementById('fieldFullPremModal').checked;
    const premStartVal = document.getElementById('fieldPremStart').value || '';
    const premEndVal = document.getElementById('fieldPremEnd').value || '';
    const instructorStartVal = window.isUserInstructor ? (document.getElementById('fieldInstructorStart').value || '') : '';
    const instructorEndVal = window.isUserInstructor ? (document.getElementById('fieldInstructorEnd').value || '') : '';
    const notesVal = document.getElementById('fieldNotes').value.trim();

    const validation = getValidationState();
    
    if (!validation.valid) {
        window.validateModalRealtime(true);
        let errorMsg = 'לא ניתן לשמור את המשמרת – יש לתקן את השדות המסומנים באדום.';
        let errorTitle = 'שגיאה בנתוני המשמרת';
        
        if (validation.bothEmptyInvalid) errorTitle = 'נתונים חסרים';
        else if (validation.shiftError && validation.shiftError.includes('13')) errorTitle = 'חריגת משך משמרת';
        else if (validation.premStartInvalid || validation.premEndInvalid) errorTitle = 'שגיאה בשמירת נתוני הפרמיה';
        
        showErrorDialog(errorMsg, errorTitle);
        return;
    }

    let savedShiftObj = null;

    if (editId) {
        const index = window.shifts.findIndex(s => String(s.id) === String(editId));
        if (index !== -1) {
            window.shifts[index] = {
                ...window.shifts[index],
                siddur: siddurVal,
                date: dateVal,
                startTime: startVal,
                endTime: endVal,
                naltStartMinutes: naltStartVal,
                naltEndMinutes: naltEndVal,
                fullPrem: fullPremVal,
                premStartTime: premStartVal,
                premEndTime: premEndVal,
                instructorStartTime: instructorStartVal,
                instructorEndTime: instructorEndVal,
                notes: notesVal
            };
            if (fullPremVal && startVal && startVal !== endVal) {
                applyFullPremToShift(window.shifts[index]);
            }
            savedShiftObj = window.shifts[index];
        }
    } else {
        const newShift = {
            id: 'shift_' + Date.now(),
            siddur: siddurVal,
            date: dateVal,
            startTime: startVal,
            endTime: endVal,
            naltStartMinutes: naltStartVal,
            naltEndMinutes: naltEndVal,
            fullPrem: fullPremVal,
            premStartTime: premStartVal,
            premEndTime: premEndVal,
            instructorStartTime: instructorStartVal,
            instructorEndTime: instructorEndVal,
            notes: notesVal
        };
        if (fullPremVal && startVal && startVal !== endVal) {
            applyFullPremToShift(newShift);
        }
        window.shifts.unshift(newShift);
        savedShiftObj = newShift;
    }
    
    activeMonthKey = dateVal.substring(0, 7);

    autoSortShiftsArray(window.shifts);
    saveShifts(savedShiftObj);
    if (currentView === 'history') renderShifts();
    closeModal();
};

window.deleteShift = function(id) {
    showSmartAlertDialog(
        'מחיקת משמרת',
        'האם אתה בטוח שברצונך למחוק משמרת זו מהיומן? פעולה זו אינה הפיכה.',
        'מחק משמרת',
        'ביטול',
        () => {
            window.shifts = window.shifts.filter(s => !selectedShiftIds.has(String(s.id)) && String(s.id) !== String(id));
            localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));
            deleteShiftFromCloudAndLocal(id);
            if (currentView === 'history') renderShifts();
        },
        () => {}
    );
};

window.openShiftModal = function(shiftId) {
    const modal = document.getElementById('shiftModal');
    const title = document.getElementById('modalTitle');
    const instructorSection = document.getElementById('instructorSectionModal');

    if (window.isUserInstructor) {
        instructorSection.style.display = 'block';
    } else {
        instructorSection.style.display = 'none';
    }

    if (shiftId) {
        const shift = window.shifts.find(s => String(s.id) === String(shiftId));
        if (!shift) return;
        title.textContent = 'עריכת משמרת';
        document.getElementById('editShiftId').value = String(shift.id);
        document.getElementById('fieldSiddur').value = shift.siddur || '';
        document.getElementById('fieldDate').value = shift.date || '';
        document.getElementById('fieldStartTime').value = shift.startTime || '';
        document.getElementById('fieldEndTime').value = shift.endTime || '';
        document.getElementById('fieldFullPremModal').checked = Boolean(shift.fullPrem);
        document.getElementById('fieldNotes').value = shift.notes || '';
        
        const nStartMins = shift.naltStartMinutes ?? (shift.naltStartHours ? shift.naltStartHours * 60 : 0);
        const nEndMins = shift.naltEndMinutes ?? (shift.naltEndHours ? shift.naltEndHours * 60 : 0);
        
        window.setNaltFieldUI('Start', nStartMins);
        window.setNaltFieldUI('End', nEndMins);
        document.getElementById('fieldPremStart').value = shift.premStartTime || '';
        document.getElementById('fieldPremEnd').value = shift.premEndTime || '';
        if (window.isUserInstructor) {
            document.getElementById('fieldInstructorStart').value = shift.instructorStartTime || '';
            document.getElementById('fieldInstructorEnd').value = shift.instructorEndTime || '';
        }
    } else {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');

        title.textContent = 'הוספת משמרת ידנית';
        document.getElementById('editShiftId').value = '';
        document.getElementById('fieldSiddur').value = '';
        document.getElementById('fieldDate').value = y + '-' + m + '-' + d;
        document.getElementById('fieldStartTime').value = '';
        document.getElementById('fieldEndTime').value = '';
        document.getElementById('fieldFullPremModal').checked = false;
        document.getElementById('fieldNotes').value = '';
        window.setNaltFieldUI('Start', 0);
        window.setNaltFieldUI('End', 0);
        document.getElementById('fieldPremStart').value = '';
        document.getElementById('fieldPremEnd').value = '';
        if (window.isUserInstructor) {
            document.getElementById('fieldInstructorStart').value = '';
            document.getElementById('fieldInstructorEnd').value = '';
        }
    }

    modal.classList.add('open');
    window.validateModalRealtime(false);
};

window.closeModal = function() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
    }
    document.getElementById('shiftModal').classList.remove('open');
};

function initBackdropScrollPrevention() {
    const overlays = document.querySelectorAll(
        '.modal-overlay, .error-dialog-overlay, .perm-modal-overlay, .menu-backdrop, .tools-drawer-backdrop'
    );
    overlays.forEach(overlay => {
        overlay.addEventListener('touchmove', (e) => {
            if (e.target === overlay) {
                e.preventDefault();
            }
        }, { passive: false });
    });

    const nonScrollableCards = document.querySelectorAll(
        '.error-dialog-card, .perm-modal-card, .user-dropdown-menu, .tools-popup-drawer'
    );
    nonScrollableCards.forEach(card => {
        card.addEventListener('touchmove', (e) => {
            e.preventDefault();
        }, { passive: false });
    });

    const observer = new MutationObserver(() => {
        if (window.updateBodyScrollLock) window.updateBodyScrollLock();
    });
    overlays.forEach(overlay => {
        observer.observe(overlay, { attributes: true, attributeFilter: ['class'] });
    });

    document.addEventListener('click', (e) => {
        const wrap = document.getElementById('toolsDrawerWrap');
        if (wrap && wrap.classList.contains('open')) {
            if (!wrap.contains(e.target)) {
                window.toggleToolsDrawer(false);
                e.stopPropagation();
                e.preventDefault();
            }
        }
    }, true);
}

initBackdropScrollPrevention();
setupGlobalInteractions();
setupNaltCustomInputHandlers('Start');
setupNaltCustomInputHandlers('End');
setupDesktop24hTimeInputs();
updateCompactPreviewButtonUI();
window.navigateTo(currentView, false);

// Silent post-launch layout flush for iPadOS / WebKit standalone PWAs (dismisses initial system launch blur)
function triggerPostLaunchCompositorFlush() {
    const hdr = document.getElementById('mainHeader') || document.querySelector('header');
    if (hdr) {
        hdr.style.webkitTransform = 'translateZ(0)';
        hdr.style.transform = 'translateZ(0)';
        void hdr.offsetHeight;
    }
    if (typeof updateActiveShiftUI === 'function') {
        updateActiveShiftUI();
    }
}

setTimeout(triggerPostLaunchCompositorFlush, 350);
setTimeout(triggerPostLaunchCompositorFlush, 750);

