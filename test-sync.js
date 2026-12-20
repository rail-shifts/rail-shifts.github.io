// =========================================================================
// test-sync.js - כלי משיכת נתוני ענן ואיפוס מקומי בלעדי לסביבת הבדיקות (Test)
// קובץ זה לא ימוזג לעולם ל-main (מוגן בכללי הפרויקט).
// =========================================================================

(function initTestSyncModule() {
    const isTestEnvironment = window.location.hostname.includes('vercel.app') || window.location.hostname === 'localhost';
    if (!isTestEnvironment) {
        console.log('[TestSync] Not running in test environment. Module deactivated.');
        return;
    }

    const OWNER_UID = 'ShasTZArs9Uqddy973BmlW4oP7T2';

    function getActiveUid() {
        const user = window.currentUser || (window.auth && window.auth.currentUser);
        return user ? user.uid : null;
    }

    function isOwnerUser() {
        return getActiveUid() === OWNER_UID;
    }

    // Pull shifts from cloud into local shifts non-destructively (Owner only)
    async function pullCloudShifts() {
        if (!isOwnerUser()) return;
        const statusEl = document.getElementById('testSyncStatus');
        const btn = document.getElementById('btnPullCloudTest');

        const uid = getActiveUid();
        if (!uid || !window.db || !window.collection || !window.getDocs) {
            if (typeof showStatusBubbleToast === 'function') {
                showStatusBubbleToast('יש להתחבר לחשבון Google כדי למשוך משמרות');
            }
            if (statusEl) statusEl.textContent = 'נדרשת התחברות לחשבון';
            return;
        }

        const PULL_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner" style="width:16px; height:16px; border-width:2px;"></span>';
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
                if (typeof showStatusBubbleToast === 'function') {
                    showStatusBubbleToast('לא נמצאו משמרות בענן');
                }
                return;
            }

            let localShifts = [];
            try {
                localShifts = JSON.parse(localStorage.getItem('railway_shifts') || '[]');
            } catch { localShifts = []; }
            if (!Array.isArray(window.shifts)) {
                window.shifts = Array.isArray(localShifts) ? localShifts : [];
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

            if (typeof window.onTestSyncCompleted === 'function') {
                window.onTestSyncCompleted(window.shifts);
            }

            const msg = `נמשכו ${cloudShifts.length} משמרות (${addedCount} חדשות)`;
            if (statusEl) statusEl.textContent = msg;
            if (typeof showStatusBubbleToast === 'function') {
                showStatusBubbleToast(msg);
            }
        } catch (err) {
            console.error('[TestSync] Error pulling cloud shifts:', err);
            if (statusEl) statusEl.textContent = 'שגיאה במשיכת נתונים: ' + (err.message || 'שגיאת רשת');
            if (typeof showStatusBubbleToast === 'function') {
                showStatusBubbleToast('שגיאה במשיכת נתונים מהענן');
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = `<span class="icon icon-sm">${PULL_ICON}</span>`;
            }
        }
    }

    // Clear all local shifts in Test environment without touching Cloud
    async function clearLocalTestCalendar() {
        if (!isOwnerUser()) return;
        let confirmed = false;
        if (typeof window.showAppDialog === 'function') {
            confirmed = await window.showAppDialog({
                title: 'איפוס לוח שנה (טסטר)',
                message: 'פעולה זו תנקה את כל המשמרות המקומיות בסביבת הבדיקות בלבד. הנתונים בענן לא ייפגעו.',
                confirmText: 'אפס לוח שנה',
                cancelText: 'ביטול',
                danger: true
            });
        } else {
            confirmed = window.confirm('לנקות את כל המשמרות המקומיות בסביבת הטסטר?');
        }
        if (!confirmed) return;

        window.shifts = [];
        localStorage.setItem('railway_shifts', '[]');
        if (typeof window.onTestSyncCompleted === 'function') {
            window.onTestSyncCompleted([]);
        }
        const statusEl = document.getElementById('testSyncStatus');
        if (statusEl) statusEl.textContent = 'לוח השנה המקומי אופס';
        if (typeof showStatusBubbleToast === 'function') {
            showStatusBubbleToast('לוח השנה המקומי אופס');
        }
    }

    window.pullCloudShiftsForTest = pullCloudShifts;

    // Inject unified section inside Owner Admin card (#testSyncMount)
    function injectSettingsUI() {
        const existingCard = document.getElementById('testSyncCard');
        if (!isOwnerUser()) {
            if (existingCard) existingCard.remove();
            return;
        }
        if (existingCard) return;

        const v2Mount = document.getElementById('testSyncMount');
        if (!v2Mount) return;

        const block = document.createElement('div');
        block.id = 'testSyncCard';
        block.className = 'admin-sync-block';

        block.innerHTML = `
            <div class="admin-sync-row">
                <div class="list-row-main">
                    <span class="list-row-icon">
                        <span class="icon icon-md">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>
                                <polyline points="8 15 12 19 16 15"/>
                                <line x1="12" y1="11" x2="12" y2="19"/>
                            </svg>
                        </span>
                    </span>
                    <div style="min-width:0;">
                        <div class="list-row-title">משיכת נתוני ענן לטסטר</div>
                        <div class="list-row-sub">משיכה ללא כתיבה או איפוס מקומי</div>
                    </div>
                </div>
                <div class="admin-sync-icon-actions">
                    <button id="btnPullCloudTest" type="button" class="admin-sync-icon-btn is-pull" aria-label="משיכת נתונים מהענן" title="משיכת נתונים">
                        <span class="icon icon-sm">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                                <polyline points="7 10 12 15 17 10"/>
                                <line x1="12" y1="15" x2="12" y2="3"/>
                            </svg>
                        </span>
                    </button>
                    <button id="btnClearTestShifts" type="button" class="admin-sync-icon-btn is-reset" aria-label="איפוס לוח שנה מקומי" title="איפוס לוח שנה">
                        <span class="icon icon-sm">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <polyline points="3 6 5 6 21 6"/>
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                                <path d="M10 11v6"/>
                                <path d="M14 11v6"/>
                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                            </svg>
                        </span>
                    </button>
                </div>
            </div>
            <div id="testSyncStatus" class="admin-sync-status"></div>
        `;

        v2Mount.appendChild(block);

        const pullBtn = document.getElementById('btnPullCloudTest');
        const clearBtn = document.getElementById('btnClearTestShifts');

        if (pullBtn) pullBtn.addEventListener('click', pullCloudShifts);
        if (clearBtn) clearBtn.addEventListener('click', clearLocalTestCalendar);
    }

    window.mountTestSyncCard = injectSettingsUI;
    console.log('[TestSync] Test sync module ready (Owner-only)');
})();
