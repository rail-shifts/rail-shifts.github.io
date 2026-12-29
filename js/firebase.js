// Firebase integration (Auth: Google + Email/Password + Guest, Firestore shifts & instructor permissions)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import {
    initializeAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    updateProfile,
    sendPasswordResetEmail,
    sendEmailVerification,
    reload,
    browserLocalPersistence,
    indexedDBLocalPersistence,
    browserPopupRedirectResolver,
    signOut,
    onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import {
    getFirestore,
    collection,
    doc,
    setDoc,
    getDocs,
    deleteDoc,
    getDoc,
    enableIndexedDbPersistence,
    waitForPendingWrites
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import {
    getMessaging,
    getToken,
    isSupported as isMessagingSupported
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging.js';

export const OWNER_UID = 'ShasTZArs9Uqddy973BmlW4oP7T2';
export const isTestEnvironment = window.location.hostname.includes('vercel.app') || window.location.hostname === 'localhost';

const firebaseConfig = {
    apiKey: 'AIzaSyDNq260cSPIXAgbLdYAAU1pvpB-mnHRiZw',
    authDomain: 'railway-shifts.firebaseapp.com',
    projectId: 'railway-shifts',
    storageBucket: 'railway-shifts.firebasestorage.app',
    messagingSenderId: '604151596005',
    appId: '1:604151596005:web:e77d55a4fbc56ea63d650c'
};

const app = initializeApp(firebaseConfig);
export const auth = initializeAuth(app, {
    persistence: [browserLocalPersistence, indexedDBLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver
});
auth.useDeviceLanguage();
export const db = getFirestore(app);

// Keep globals exposed for test-sync.js compatibility in Test environment
window.db = db;
window.auth = auth;
window.collection = collection;
window.getDocs = getDocs;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

enableIndexedDbPersistence(db).catch(err => console.log('[Firestore] Offline persistence notice:', err.code || err));

export function waitForAuthReady() {
    if (typeof auth.authStateReady === 'function') {
        return auth.authStateReady();
    }
    return Promise.resolve();
}

export function observeAuth(callback) {
    return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
    return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmail(email, password) {
    return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUpWithEmail(name, email, password) {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = (name || '').trim();
    if (cleanName && cred.user) {
        await updateProfile(cred.user, { displayName: cleanName });
    }
    if (cred.user && !cred.user.emailVerified) {
        sendEmailVerification(cred.user).catch(e => console.warn('[Auth] Verification email notice:', e));
    }
    return cred;
}

export async function sendVerificationEmail(user) {
    if (!user) return;
    return sendEmailVerification(user);
}

export async function reloadAuthUser(user) {
    if (!user) return;
    try {
        await reload(user);
    } catch (e) {
        console.warn('[Auth] User reload notice:', e);
    }
}

export async function sendResetEmail(email) {
    return sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser() {
    return signOut(auth);
}

export async function flushPendingCloudWrites(timeoutMs = 8000) {
    if (isTestEnvironment) return true;
    let timerId = null;
    try {
        await Promise.race([
            waitForPendingWrites(db),
            new Promise((_, reject) => {
                timerId = setTimeout(() => reject(new Error('cloud-flush-timeout')), timeoutMs);
            })
        ]);
        return true;
    } finally {
        if (timerId) clearTimeout(timerId);
    }
}

export function translateAuthError(error) {
    const code = (error && error.code) || '';
    switch (code) {
        case 'auth/invalid-email':
            return 'כתובת האימייל אינה תקינה.';
        case 'auth/user-disabled':
            return 'חשבון זה הושבת. פנה למנהל המערכת.';
        case 'auth/user-not-found':
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
            return 'אימייל או סיסמה שגויים. בדוק ונסה שוב.';
        case 'auth/email-already-in-use':
            return 'כבר קיים חשבון עם כתובת האימייל הזו.';
        case 'auth/weak-password':
            return 'הסיסמה חלשה מדי — יש לבחור לפחות 6 תווים.';
        case 'auth/too-many-requests':
            return 'בוצעו יותר מדי ניסיונות. המתן מעט ונסה שוב.';
        case 'auth/network-request-failed':
            return 'אין חיבור לאינטרנט. בדוק את הרשת ונסה שוב.';
        case 'auth/popup-closed-by-user':
        case 'auth/cancelled-popup-request':
            return '';
        case 'auth/popup-blocked':
            return 'הדפדפן חסם את חלון ההתחברות של Google. אפשר חלונות קופצים ונסה שוב.';
        default:
            return 'אירעה שגיאה בהתחברות. נסה שוב בעוד רגע.';
    }
}

export async function checkInstructorPermission(uid) {
    if (!uid) return false;
    if (uid === OWNER_UID) {
        const override = localStorage.getItem('owner_instructor_override');
        return override !== null ? override === 'true' : true;
    }
    try {
        const snap = await getDoc(doc(db, 'instructors', uid));
        return snap.exists() && snap.data().active === true;
    } catch (e) {
        console.warn('[Auth] Instructor check error:', e);
        return false;
    }
}

export async function recordAppUser(user) {
    if (!user || isTestEnvironment) return;
    try {
        await setDoc(doc(db, 'app_users', user.uid), {
            email: user.email || 'לא ידוע',
            name: user.displayName || 'משתמש',
            photoURL: user.photoURL || '',
            lastLogin: new Date().toISOString()
        }, { merge: true });
    } catch (e) {
        console.warn('[Firestore] Failed to log user:', e);
    }
}

export async function fetchCloudShifts(uid) {
    const snap = await getDocs(collection(db, 'users', uid, 'shifts'));
    const list = [];
    snap.forEach(d => list.push(d.data()));
    return list;
}

export async function saveShiftToCloud(uid, shiftObj) {
    if (!uid || isTestEnvironment) return;
    await setDoc(doc(db, 'users', uid, 'shifts', String(shiftObj.id)), shiftObj);
}

export async function deleteShiftFromCloud(uid, shiftId) {
    if (!uid || isTestEnvironment) return;
    await deleteDoc(doc(db, 'users', uid, 'shifts', String(shiftId)));
}

export async function replaceCloudShifts(uid, finalShifts, existingCloudIds = []) {
    if (!uid || isTestEnvironment) return;
    const finalIds = new Set(finalShifts.map(s => String(s.id)));
    for (const oldId of existingCloudIds) {
        if (!finalIds.has(String(oldId))) {
            try { await deleteDoc(doc(db, 'users', uid, 'shifts', String(oldId))); } catch (e) { /* noop */ }
        }
    }
    for (const shift of finalShifts) {
        try { await setDoc(doc(db, 'users', uid, 'shifts', String(shift.id)), shift); } catch (e) { /* noop */ }
    }
}

export async function fetchUserProfile(uid) {
    if (!uid) return null;
    try {
        const snap = await getDoc(doc(db, 'app_users', uid));
        if (!snap.exists()) return null;
        const d = snap.data() || {};
        return {
            customName: typeof d.customName === 'string' ? d.customName : '',
            role: typeof d.role === 'string' ? d.role : '',
            homeStation: typeof d.homeStation === 'string' ? d.homeStation : '',
            avatarType: typeof d.avatarType === 'string' ? d.avatarType : 'google',
            avatarValue: typeof d.avatarValue === 'string' ? d.avatarValue : ''
        };
    } catch (e) {
        console.warn('[Firestore] Failed to fetch profile:', e);
        return null;
    }
}

export async function saveUserProfile(uid, profile) {
    if (!uid || isTestEnvironment) return;
    const payload = {
        customName: (profile.customName || '').trim(),
        role: (profile.role || '').trim(),
        homeStation: (profile.homeStation || '').trim()
    };
    if (typeof profile.avatarType === 'string') {
        payload.avatarType = profile.avatarType;
        payload.avatarValue = typeof profile.avatarValue === 'string' ? profile.avatarValue : '';
    }
    await setDoc(doc(db, 'app_users', uid), payload, { merge: true });
}

const TEST_HIDDEN_USERS_KEY = 'railshift_test_hidden_admin_uids';

function loadTestHiddenOverrides() {
    try {
        return JSON.parse(localStorage.getItem(TEST_HIDDEN_USERS_KEY) || '{}');
    } catch {
        return {};
    }
}

export async function fetchAdminUsersData() {
    const [usersSnap, instructorsSnap] = await Promise.all([
        getDocs(collection(db, 'app_users')),
        getDocs(collection(db, 'instructors'))
    ]);
    const instructorSet = new Set();
    instructorsSnap.forEach(d => {
        if (d.data() && d.data().active === true) instructorSet.add(d.id);
    });
    const testHiddenOverrides = isTestEnvironment ? loadTestHiddenOverrides() : {};
    const users = [];
    usersSnap.forEach(d => {
        const data = d.data() || {};
        const email = data.email || '';
        const customName = (data.customName || '').trim();
        const baseName = (data.name || '').trim();
        const fallbackName = email ? email.split('@')[0] : 'משתמש';
        const hiddenVal = Object.prototype.hasOwnProperty.call(testHiddenOverrides, d.id)
            ? Boolean(testHiddenOverrides[d.id])
            : Boolean(data.hiddenFromAdmin);
        users.push({
            uid: d.id,
            name: customName || baseName || fallbackName,
            email,
            photoURL: data.photoURL || '',
            avatarType: data.avatarType || 'google',
            avatarValue: data.avatarValue || '',
            lastLogin: data.lastLogin || '',
            isInstructor: instructorSet.has(d.id),
            hiddenFromAdmin: hiddenVal
        });
    });
    users.sort((a, b) => (b.lastLogin || '').localeCompare(a.lastLogin || ''));
    return users;
}

export async function setUserHiddenFromAdmin(uid, hidden) {
    if (!uid) return;
    if (isTestEnvironment) {
        const overrides = loadTestHiddenOverrides();
        overrides[uid] = Boolean(hidden);
        localStorage.setItem(TEST_HIDDEN_USERS_KEY, JSON.stringify(overrides));
        return;
    }
    await setDoc(doc(db, 'app_users', uid), { hiddenFromAdmin: Boolean(hidden) }, { merge: true });
}

export async function setUserInstructorPermission(uid, active) {
    await setDoc(doc(db, 'instructors', uid), { active: Boolean(active) }, { merge: true });
}

// Paste the Web Push VAPID public key from Firebase Console -> Project Settings -> Cloud Messaging
export const FCM_VAPID_KEY = 'BIudt1MzRsZp2EbEHNFFMqqui7igCUflzE_5U9f5vGKh03oUiNQ45b3HcRUS_X4Zuf7GH9JykMrxi32UMNektXg';

export async function registerPushToken() {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
        return { ok: false, reason: 'unsupported' };
    }
    const supported = await isMessagingSupported().catch(() => false);
    if (!supported) {
        return { ok: false, reason: 'unsupported' };
    }

    let permission = Notification.permission;
    if (permission === 'default') {
        permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
        return { ok: false, reason: 'denied' };
    }

    if (!FCM_VAPID_KEY) {
        return { ok: true, token: '', needsVapidKey: true };
    }

    const swReg = await navigator.serviceWorker.ready;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
        vapidKey: FCM_VAPID_KEY,
        serviceWorkerRegistration: swReg
    });
    return { ok: true, token: token || '' };
}

export async function saveUserNotificationSettings(uid, payload) {
    if (!uid) return;
    await setDoc(doc(db, 'app_users', uid), {
        notifications: {
            ...payload,
            updatedAt: Date.now()
        }
    }, { merge: true });
}
