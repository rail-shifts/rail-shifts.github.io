// =========================================================================
// test-sync.js - כלי סנכרון חד-כיווני בלעדי לסביבת הבדיקות (Test Environment)
// קובץ זה לא ימוזג לעולם ל-main (מוגן בכללי הפרויקט).
// =========================================================================

(function initTestSyncModule() {
    const isTestEnvironment = window.location.hostname.includes('vercel.app') || window.location.hostname === 'localhost';
    if (!isTestEnvironment) {
        console.log('[TestSync] Not running in test environment. Module deactivated.');
        return;
    }

    // Clean up any residual experiment keys / elements
    try {
        localStorage.removeItem('railway_header_experiment');
        const oldSt = document.getElementById('headerExperimentStyle');
        if (oldSt) oldSt.remove();
    } catch(e) {}

    const OWNER_UID = 'ShasTZArs9Uqddy973BmlW4oP7T2';
    const STORAGE_KEY = 'railway_test_sync_enabled';

    function getActiveUid() {
        const user = window.currentUser || (window.auth && window.auth.currentUser);
        return user ? user.uid : null;
    }

    function isOwnerUser() {
        return getActiveUid() === OWNER_UID;
    }

    function isSyncEnabled() {
        return localStorage.getItem(STORAGE_KEY) === 'true';
    }

    function setSyncEnabled(enabled) {
        localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
    }

    // Pull shifts from cloud into local shifts non-destructively (Owner only)
    async function pullCloudShifts(isSilent = false) {
        if (!isOwnerUser()) return;
        const statusEl = document.getElementById('testSyncStatus');
        const btn = document.getElementById('btnPullCloudTest');

        const uid = getActiveUid();

        if (!uid || !window.db || !window.collection || !window.getDocs) {
            if (!isSilent) {
                if (typeof showStatusBubbleToast === 'function') {
                    showStatusBubbleToast('יש להתחבר לחשבון Google כדי למשוך משמרות');
                }
            }
            if (statusEl) statusEl.textContent = 'נדרשת התחברות לחשבון Google';
            return;
        }

        if (btn) {
            btn.disabled = true;
            btn.textContent = 'מושך נתונים מהענן...';
        }
        if (statusEl) statusEl.textContent = 'טוען נתונים מהענן...';

        try {
            const shiftsRef = window.collection(window.db, 'users', uid, 'shifts');
            const snapshot = await window.getDocs(shiftsRef);
            const cloudShifts = [];
            snapshot.forEach(docSnap => {
                cloudShifts.push(docSnap.data());
            });

            if (cloudShifts.length === 0) {
                if (statusEl) statusEl.textContent = 'לא נמצאו משמרות שמורות בענן';
                if (!isSilent && typeof showStatusBubbleToast === 'function') {
                    showStatusBubbleToast('לא נמצאו משמרות בענן עבור משתמש זה');
                }
                return;
            }

            // Read current local shifts
            let localShifts = JSON.parse(localStorage.getItem('railway_shifts') || '[]');
            if (!Array.isArray(window.shifts)) {
                window.shifts = localShifts;
            }

            const existingIds = new Set(window.shifts.map(s => String(s.id)));
            let addedCount = 0;

            for (const cs of cloudShifts) {
                if (!cs || !cs.id) continue;
                if (!existingIds.has(String(cs.id))) {
                    window.shifts.push(cs);
                    existingIds.add(String(cs.id));
                    addedCount++;
                }
            }

            window.shifts.sort((a, b) => {
                const dateA = a.date || '';
                const dateB = b.date || '';
                if (dateA !== dateB) return dateB.localeCompare(dateA);
                const timeA = a.startTime || '00:00';
                const timeB = b.startTime || '00:00';
                return timeB.localeCompare(timeA);
            });

            localStorage.setItem('railway_shifts', JSON.stringify(window.shifts));

            if (typeof renderShifts === 'function') renderShifts();
            if (typeof updateActiveShiftUI === 'function') updateActiveShiftUI();
            if (typeof updateMonthlySummary === 'function') updateMonthlySummary();
            if (typeof updateMonthStatsBadge === 'function') updateMonthStatsBadge();
            if (typeof window.onTestSyncCompleted === 'function') window.onTestSyncCompleted(window.shifts);

            const msg = `נמשכו ${cloudShifts.length} משמרות (נוספו ${addedCount} חדשות)`;
            if (statusEl) statusEl.textContent = msg;
            if (!isSilent && typeof showStatusBubbleToast === 'function') {
                showStatusBubbleToast(msg);
            }
        } catch (err) {
            console.error('[TestSync] Error pulling cloud shifts:', err);
            if (statusEl) statusEl.textContent = 'שגיאה במשיכת נתונים: ' + (err.message || 'שגיאת רשת');
            if (!isSilent && typeof showStatusBubbleToast === 'function') {
                showStatusBubbleToast('שגיאה במשיכת נתונים מהענן');
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'משוך משמרות מהענן עכשיו';
            }
        }
    }

    // Expose globally for Test environment
    window.pullCloudShiftsForTest = pullCloudShifts;

    // Inject UI into v2 #testSyncMount (Owner only)
    function injectSettingsUI() {
        const existingCard = document.getElementById('testSyncCard');
        if (!isOwnerUser()) {
            if (existingCard) existingCard.remove();
            return;
        }
        if (existingCard) return;

        const v2Mount = document.getElementById('testSyncMount');
        if (!v2Mount) return;
        const contentContainer = v2Mount;

        const card = document.createElement('div');
        card.id = 'testSyncCard';
        card.className = v2Mount ? 'card' : 'card-sub-section';
        card.style.cssText = 'border: 1.5px dashed var(--brand-border, rgba(0, 210, 255, 0.45)); background: var(--brand-soft, rgba(0, 210, 255, 0.05)); border-radius: 16px; padding: 14px; box-sizing: border-box;';

        const enabled = isSyncEnabled();

        card.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px;">
                <div style="text-align: right;">
                    <div style="font-weight: 800; font-size: 0.94rem; color: var(--brand, var(--accent-cyan)); display: flex; align-items: center; gap: 6px;">
                        <span>🧪 סנכרון ענן (טסטר בלבד)</span>
                    </div>
                    <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 3px;">
                        משיכה חד-כיוונית ללא כתיבה לענן (Append)
                    </div>
                </div>
                <label class="toggle-switch" style="position: relative; display: inline-block; width: 48px; height: 28px; flex-shrink: 0; cursor: pointer;">
                    <input type="checkbox" id="testSyncToggle" ${enabled ? 'checked' : ''} style="opacity: 0; width: 0; height: 0; position: absolute;">
                    <span class="toggle-track" id="testSyncSlider"></span>
                </label>
            </div>
            <div id="testSyncActions" style="margin-top: 12px; display: flex; flex-direction: column; gap: 8px;">
                <button id="btnPullCloudTest" type="button" class="btn btn-primary btn-sm" style="width: 100%;">
                    משוך משמרות מהענן עכשיו
                </button>
                <div id="testSyncStatus" style="font-size: 0.78rem; color: var(--text-muted); text-align: center; min-height: 14px;"></div>
            </div>
        `;

        contentContainer.appendChild(card);

        const toggle = document.getElementById('testSyncToggle');
        const pullBtn = document.getElementById('btnPullCloudTest');

        if (toggle) {
            toggle.addEventListener('change', (e) => {
                const isChecked = e.target.checked;
                setSyncEnabled(isChecked);
                if (isChecked) {
                    pullCloudShifts(false);
                } else {
                    const statusEl = document.getElementById('testSyncStatus');
                    if (statusEl) statusEl.textContent = 'סנכרון ענן כבוי – עובד במצב מקומי מבודד';
                    if (typeof showStatusBubbleToast === 'function') {
                        showStatusBubbleToast('סנכרון ענן כבוי בטסטר');
                    }
                }
            });
        }

        if (pullBtn) {
            pullBtn.addEventListener('click', () => {
                pullCloudShifts(false);
            });
        }
    }
    window.mountTestSyncCard = injectSettingsUI;

    // Intercept window.openSettingsModal seamlessly even if script.js sets it later
    let _openSettingsModal = window.openSettingsModal;
    try {
        Object.defineProperty(window, 'openSettingsModal', {
            configurable: true,
            enumerable: true,
            get() {
                return function() {
                    if (typeof _openSettingsModal === 'function') {
                        _openSettingsModal();
                    }
                    injectSettingsUI();
                };
            },
            set(fn) {
                _openSettingsModal = fn;
            }
        });
    } catch(e) {
        console.warn('[TestSync] Could not define property on window.openSettingsModal', e);
    }

    // Listen to clicks on settings button in user dropdown
    document.addEventListener('click', (e) => {
        if (e.target && (e.target.closest('[onclick*="openSettingsModal"]') || e.target.closest('#userDropdownMenu button'))) {
            setTimeout(injectSettingsUI, 30);
            setTimeout(injectSettingsUI, 200);
        }
    }, true);

    // Initial and periodic injection attempts to guarantee mounting
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectSettingsUI);
    } else {
        injectSettingsUI();
    }
    window.addEventListener('load', injectSettingsUI);
    [100, 400, 1000, 2500].forEach(ms => setTimeout(injectSettingsUI, ms));

    // Auto-run if enabled upon authentication (Owner only)
    let hasAutoSynced = false;
    function checkAndAutoSync() {
        if (hasAutoSynced || !isSyncEnabled() || !isOwnerUser()) return;
        const uid = getActiveUid();
        if (uid && window.db && window.collection && window.getDocs) {
            hasAutoSynced = true;
            console.log('[TestSync] Auto-pulling cloud shifts for test environment...');
            pullCloudShifts(true);
        }
    }

    // Check periodically during initial 5 seconds for auth readiness
    const interval = setInterval(() => {
        if (hasAutoSynced) {
            clearInterval(interval);
            return;
        }
        checkAndAutoSync();
    }, 500);
    setTimeout(() => clearInterval(interval), 6000);

    console.log('[TestSync] Test sync module loaded successfully (enabled: ' + isSyncEnabled() + ')');
})();
