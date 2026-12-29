// RailShift v2 — Owner Admin Permissions Screen (Compact Single-Open Cards + Archive/Restore)
import { ICONS } from '../icons.js';
import { escapeReportHtml } from '../logic.js';
import { showDialog } from '../dialog.js';
import { resolveAvatarSrc } from './avatarModal.js';
import {
    OWNER_UID,
    fetchAdminUsersData,
    setUserInstructorPermission,
    setUserHiddenFromAdmin
} from '../firebase.js';
import {
    hasPinConfigured,
    hasBiometricEnrolled,
    isAdminLockEnabled,
    isAdminSettingsLockEnabled,
    enableAdminLockStorage,
    disableAdminLockStorage,
    enableAdminSettingsLockStorage,
    disableAdminSettingsLockStorage,
    enrollBiometricCredential,
    openAdminLockSetupModal
} from './adminLock.js';

function formatShortLoginDate(iso) {
    if (!iso) return 'לא ידוע';
    try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return 'לא ידוע';
        return d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' });
    } catch {
        return 'לא ידוע';
    }
}

function buildAvatarHtml(u) {
    const initial = (u.name || u.email || '?').charAt(0).toUpperCase();
    const avatarSrc = resolveAvatarSrc(u, u);
    return avatarSrc
        ? `<img src="${escapeReportHtml(avatarSrc)}" alt="" referrerpolicy="no-referrer">`
        : `<span>${escapeReportHtml(initial)}</span>`;
}

export async function renderAdminView(root, { userId = 'owner', onBack, onNotify }) {
    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header">
                <button type="button" class="icon-btn" id="btnAdminBack" aria-label="חזרה">
                    <span class="icon icon-md">${ICONS.arrowRight}</span>
                </button>
                <h1 class="subpage-title">ניהול מערכת הרשאות</h1>
            </div>

            <div class="card admin-loading-box">
                <span class="spinner" style="color:var(--brand)"></span>
                <span>טוען משתמשים...</span>
            </div>
        </section>
    `;

    root.querySelector('#btnAdminBack').addEventListener('click', onBack);

    let allUsers = [];
    try {
        allUsers = await fetchAdminUsersData();
    } catch (e) {
        console.error('[Admin] load users failed:', e);
        root.querySelector('.admin-loading-box').innerHTML = `
            <span style="color:var(--danger); font-weight:700;">לא ניתן לטעון את רשימת המשתמשים כרגע.</span>
        `;
        return;
    }

    let query = '';
    let expandedUid = null;

    const getVisibleUsers = () => allUsers.filter(u => !u.hiddenFromAdmin);
    const getHiddenUsers = () => allUsers.filter(u => Boolean(u.hiddenFromAdmin));

    const updateCounters = () => {
        const activeCountEl = root.querySelector('#adminActiveCount');
        if (activeCountEl) activeCountEl.textContent = String(getVisibleUsers().length);

        const archiveBtn = root.querySelector('#btnOpenAdminArchive');
        if (archiveBtn) {
            const hiddenCount = getHiddenUsers().length;
            archiveBtn.innerHTML = `
                <span class="icon icon-md">${ICONS.archive}</span>
                ${hiddenCount > 0 ? `<span class="admin-archive-badge num">${hiddenCount}</span>` : ''}
            `;
            archiveBtn.classList.toggle('has-items', hiddenCount > 0);
            archiveBtn.setAttribute('aria-label', hiddenCount > 0 ? `ארכיון (${hiddenCount})` : 'ארכיון');
        }
    };

    const drawList = () => {
        updateCounters();
        const visibleUsers = getVisibleUsers();
        const q = query.trim().toLowerCase();
        const filtered = q
            ? visibleUsers.filter(u => (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
            : visibleUsers;

        const listContainer = root.querySelector('#adminUsersContainer');
        if (!listContainer) return;

        if (filtered.length === 0) {
            listContainer.innerHTML = `<div class="card card-tight" style="text-align:center; color:var(--text-muted);">לא נמצאו משתמשים מתאימים.</div>`;
            return;
        }

        listContainer.innerHTML = filtered.map(u => {
            const isOwnerRow = u.uid === OWNER_UID;
            const isOpen = expandedUid === u.uid;

            return `
                <div class="card card-tight admin-user-card ${isOpen ? 'is-open' : ''}" data-user-card="${escapeReportHtml(u.uid)}" role="button" tabindex="0" aria-expanded="${isOpen}">
                    <div class="admin-user-left">
                        <div class="admin-user-avatar">${buildAvatarHtml(u)}</div>
                        <div class="admin-user-info">
                            <div class="admin-user-name-row">
                                <span class="admin-user-name">${escapeReportHtml(u.name)}</span>
                                ${isOwnerRow ? '<span class="badge badge-brand">בעלים</span>' : ''}
                                ${!isOwnerRow && u.isInstructor ? '<span class="badge badge-brand">מדריך</span>' : ''}
                            </div>
                            <div class="admin-user-extra">
                                <div class="admin-user-email">${escapeReportHtml(u.email || u.uid)}</div>
                                <div class="admin-user-date">כניסה אחרונה: <span class="num">${formatShortLoginDate(u.lastLogin)}</span></div>
                            </div>
                        </div>
                    </div>

                    <div class="admin-user-right-slot">
                        <span class="icon icon-sm admin-user-chevron ${!isOwnerRow ? 'hide-when-open' : ''}">${ICONS.chevronDown}</span>
                        ${!isOwnerRow ? `
                        <div class="admin-user-controls">
                            <label class="toggle-switch" title="הרשאת מדריך">
                                <input type="checkbox" data-admin-uid="${escapeReportHtml(u.uid)}" ${u.isInstructor ? 'checked' : ''}>
                                <span class="toggle-track"></span>
                            </label>
                            <button type="button" class="admin-trash-icon-btn" data-hide-uid="${escapeReportHtml(u.uid)}" aria-label="הסתרה מהרשימה" title="הסתרה מהרשימה">
                                <span class="icon icon-xs">${ICONS.trash}</span>
                            </button>
                        </div>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');

        listContainer.querySelectorAll('.admin-user-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.toggle-switch, .admin-trash-icon-btn')) return;
                const uid = card.dataset.userCard;
                if (!uid) return;
                const nextOpenUid = expandedUid === uid ? null : uid;
                expandedUid = nextOpenUid;

                listContainer.querySelectorAll('.admin-user-card').forEach(c => {
                    const open = c.dataset.userCard === nextOpenUid;
                    c.classList.toggle('is-open', open);
                    c.setAttribute('aria-expanded', open ? 'true' : 'false');
                });
            });
        });

        listContainer.querySelectorAll('input[data-admin-uid]').forEach(toggle => {
            toggle.addEventListener('change', async (e) => {
                const uid = e.target.dataset.adminUid;
                const nextState = e.target.checked;
                const target = allUsers.find(u => u.uid === uid);
                const userLabel = target
                    ? (target.email && target.name && target.name !== target.email
                        ? `${target.name} (${target.email})`
                        : (target.email || target.name || uid))
                    : uid;

                const confirmed = await showDialog({
                    title: nextState ? 'הפעלת הרשאת מדריך' : 'הסרת הרשאת מדריך',
                    message: nextState
                        ? `האם להפעיל הרשאת מדריך עבור ${userLabel}? המשתמש יקבל גישה לשדות פרמיית הדרכה.`
                        : `האם להסיר את הרשאת המדריך מ-${userLabel}?`,
                    confirmText: nextState ? 'הפעל הרשאה' : 'הסר הרשאה',
                    cancelText: 'ביטול',
                    danger: !nextState
                });

                if (!confirmed) {
                    e.target.checked = !nextState;
                    return;
                }

                e.target.disabled = true;
                try {
                    await setUserInstructorPermission(uid, nextState);
                    if (target) target.isInstructor = nextState;
                    onNotify(nextState ? 'הרשאת מדריך הופעלה למשתמש' : 'הרשאת מדריך בוטלה');
                    drawList();
                } catch (err) {
                    console.error('[Admin] permission save failed:', err);
                    e.target.checked = !nextState;
                    e.target.disabled = false;
                    onNotify('שגיאה בעדכון ההרשאה');
                }
            });
        });

        listContainer.querySelectorAll('button[data-hide-uid]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const uid = btn.dataset.hideUid;
                const target = allUsers.find(u => u.uid === uid);
                if (!target) return;

                const userLabel = target.email && target.name !== target.email
                    ? `${target.name} (${target.email})`
                    : (target.email || target.name || uid);

                const confirmed = await showDialog({
                    title: 'הסתרת משתמש מהרשימה',
                    message: `להעביר את ${userLabel} לארכיון? החשבון והנתונים של המשתמש לא יימחקו, ותוכל לשחזר אותו בכל רגע מהארכיון.`,
                    confirmText: 'הסתר',
                    cancelText: 'ביטול',
                    danger: true
                });

                if (!confirmed) return;

                btn.disabled = true;
                try {
                    await setUserHiddenFromAdmin(uid, true);
                    target.hiddenFromAdmin = true;
                    if (expandedUid === uid) expandedUid = null;
                    onNotify('המשתמש הועבר לארכיון');
                    drawList();
                } catch (err) {
                    console.error('[Admin] hide user failed:', err);
                    btn.disabled = false;
                    onNotify('שגיאה בהסתרת המשתמש');
                }
            });
        });
    };

    const openArchiveModal = () => {
        const existing = document.getElementById('adminArchiveModal');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'adminArchiveModal';
        overlay.className = 'modal-backdrop center-modal';

        const close = () => {
            overlay.classList.remove('open');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.remove(), 200);
        };

        const renderArchiveBody = () => {
            const hiddenUsers = getHiddenUsers();
            const listEl = overlay.querySelector('#adminArchiveList');
            if (!listEl) return;

            if (hiddenUsers.length === 0) {
                listEl.innerHTML = `<div class="admin-archive-empty">אין משתמשים מוסתרים בארכיון.</div>`;
                return;
            }

            listEl.innerHTML = hiddenUsers.map(u => `
                <div class="admin-archive-item">
                    <div class="admin-user-left">
                        <div class="admin-user-avatar">${buildAvatarHtml(u)}</div>
                        <div class="admin-user-info">
                            <span class="admin-user-name">${escapeReportHtml(u.name)}</span>
                            <span class="admin-user-email">${escapeReportHtml(u.email || u.uid)}</span>
                        </div>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm admin-restore-btn" data-restore-uid="${escapeReportHtml(u.uid)}">שחזור</button>
                </div>
            `).join('');

            listEl.querySelectorAll('button[data-restore-uid]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const uid = btn.dataset.restoreUid;
                    const target = allUsers.find(u => u.uid === uid);
                    if (!target) return;
                    btn.disabled = true;
                    try {
                        await setUserHiddenFromAdmin(uid, false);
                        target.hiddenFromAdmin = false;
                        onNotify('המשתמש שוחזר לרשימה');
                        drawList();
                        renderArchiveBody();
                    } catch (err) {
                        console.error('[Admin] restore user failed:', err);
                        btn.disabled = false;
                        onNotify('שגיאה בשחזור המשתמש');
                    }
                });
            });
        };

        overlay.innerHTML = `
            <div class="dialog-card admin-archive-dialog" role="dialog" aria-modal="true" aria-labelledby="adminArchiveTitle">
                <div class="modal-head">
                    <h3 class="modal-head-title" id="adminArchiveTitle">ארכיון משתמשים</h3>
                    <button type="button" class="icon-btn" id="btnCloseAdminArchive" aria-label="סגירה">
                        <span class="icon icon-md">${ICONS.x}</span>
                    </button>
                </div>
                <div class="admin-archive-body" id="adminArchiveList"></div>
            </div>
        `;

        document.body.appendChild(overlay);
        document.body.classList.add('no-scroll');

        overlay.querySelector('#btnCloseAdminArchive').addEventListener('click', close);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });

        renderArchiveBody();
        requestAnimationFrame(() => overlay.classList.add('open'));
    };

    const openAdminLockSettingsModal = () => {
        const existing = document.getElementById('adminLockSettingsModal');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'adminLockSettingsModal';
        overlay.className = 'modal-backdrop center-modal';

        const close = () => {
            overlay.classList.remove('open');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.remove(), 200);
        };

        const renderBody = () => {
            const bioReady = hasBiometricEnrolled();
            const pinReady = hasPinConfigured();

            overlay.innerHTML = `
                <div class="dialog-card admin-archive-dialog" role="dialog" aria-modal="true" aria-labelledby="adminLockSettingsTitle">
                    <div class="modal-head">
                        <h3 class="modal-head-title" id="adminLockSettingsTitle">הגדרות נעילה</h3>
                        <button type="button" class="icon-btn" id="btnCloseAdminLockSettings" aria-label="סגירה">
                            <span class="icon icon-md">${ICONS.x}</span>
                        </button>
                    </div>
                    <div class="admin-lock-settings-body">
                        <div class="toggle-row" style="padding: 6px 0;">
                            <div class="list-row-main">
                                <span class="list-row-icon"><span class="icon icon-md">${ICONS.settings}</span></span>
                                <div>
                                    <div class="list-row-title">נעילת הגדרות מנהל</div>
                                    <div class="list-row-sub">Face ID או PIN בכניסה להגדרות מנהל</div>
                                </div>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="toggleAdminSettingsLockInModal" ${isAdminSettingsLockEnabled() ? 'checked' : ''}>
                                <span class="toggle-track"></span>
                            </label>
                        </div>
                        <div class="toggle-row admin-divider-row" style="padding: 12px 0 6px; margin-top: 6px;">
                            <div class="list-row-main">
                                <span class="list-row-icon"><span class="icon icon-md">${ICONS.lock}</span></span>
                                <div>
                                    <div class="list-row-title">נעילת ניהול הרשאות</div>
                                    <div class="list-row-sub">שכבה שנייה בכניסה לפאנל הרשאות</div>
                                </div>
                            </div>
                            <label class="toggle-switch">
                                <input type="checkbox" id="toggleAdminLockInModal" ${isAdminLockEnabled() ? 'checked' : ''}>
                                <span class="toggle-track"></span>
                            </label>
                        </div>
                        ${pinReady ? `
                        <div class="toggle-row admin-divider-row" style="padding: 12px 0 2px; margin-top: 6px;">
                            <div class="list-row-main">
                                <span class="list-row-icon"><span class="icon icon-md">${ICONS.shield}</span></span>
                                <div>
                                    <div class="list-row-title">זיהוי פנים (Face ID)</div>
                                    <div class="list-row-sub">${bioReady ? 'מחובר — קוד PIN יופיע רק אם יכשל' : 'לא מופעל — כרגע מבקש PIN בלבד'}</div>
                                </div>
                            </div>
                            <button type="button" class="btn btn-secondary" id="btnReconnectFaceId" style="height: 32px; padding: 0 12px; font-size: 0.78rem;">
                                ${bioReady ? 'חבר מחדש' : 'הפעל'}
                            </button>
                        </div>
                        ` : ''}
                    </div>
                </div>
            `;

            overlay.querySelector('#btnCloseAdminLockSettings').addEventListener('click', close);

            const settingsLockToggle = overlay.querySelector('#toggleAdminSettingsLockInModal');
            if (settingsLockToggle) {
                settingsLockToggle.addEventListener('change', async (e) => {
                    const wantEnable = e.target.checked;
                    if (wantEnable) {
                        if (hasPinConfigured()) {
                            enableAdminSettingsLockStorage();
                            onNotify('נעילת הגדרות מנהל הופעלה');
                        } else {
                            close();
                            await openAdminLockSetupModal({ userId, targetLock: 'settings', onNotify });
                        }
                    } else {
                        disableAdminSettingsLockStorage();
                        onNotify('נעילת הגדרות מנהל כובתה');
                    }
                });
            }

            const permLockToggle = overlay.querySelector('#toggleAdminLockInModal');
            if (permLockToggle) {
                permLockToggle.addEventListener('change', async (e) => {
                    const wantEnable = e.target.checked;
                    if (wantEnable) {
                        if (hasPinConfigured()) {
                            enableAdminLockStorage();
                            onNotify('נעילת ניהול הרשאות הופעלה');
                        } else {
                            close();
                            await openAdminLockSetupModal({ userId, targetLock: 'permissions', onNotify });
                        }
                    } else {
                        disableAdminLockStorage();
                        onNotify('נעילת ניהול הרשאות כובתה');
                    }
                });
            }

            const bioReconnectBtn = overlay.querySelector('#btnReconnectFaceId');
            if (bioReconnectBtn) {
                bioReconnectBtn.addEventListener('click', async () => {
                    bioReconnectBtn.disabled = true;
                    const ok = await enrollBiometricCredential(userId);
                    if (ok) {
                        onNotify('Face ID חובר בהצלחה');
                        renderBody();
                    } else {
                        bioReconnectBtn.disabled = false;
                        onNotify('הפעלת Face ID בוטלה או נכשלה');
                    }
                });
            }
        };

        document.body.appendChild(overlay);
        document.body.classList.add('no-scroll');
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });

        renderBody();
        requestAnimationFrame(() => overlay.classList.add('open'));
    };

    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header admin-header-split">
                <div class="admin-header-main">
                    <button type="button" class="icon-btn" id="btnAdminBack" aria-label="חזרה">
                        <span class="icon icon-md">${ICONS.arrowRight}</span>
                    </button>
                    <h1 class="subpage-title">ניהול מערכת הרשאות</h1>
                </div>
                <div class="admin-header-actions">
                    <button type="button" class="icon-btn admin-archive-icon-btn" id="btnOpenAdminArchive" aria-label="ארכיון" title="ארכיון">
                        <span class="icon icon-md">${ICONS.archive}</span>
                    </button>
                    <button type="button" class="icon-btn" id="btnOpenAdminLockSettings" aria-label="הגדרות הרשאות" title="הגדרות הרשאות">
                        <span class="icon icon-md">${ICONS.settings}</span>
                    </button>
                </div>
            </div>

            <div class="admin-search-wrap">
                <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.search}</span>
                <input type="text" id="adminSearchInput" class="admin-search-input" placeholder="חיפוש לפי שם או אימייל...">
                <span class="badge badge-muted num" id="adminActiveCount">${getVisibleUsers().length}</span>
            </div>

            <div id="adminUsersContainer" class="admin-users-list"></div>
        </section>
    `;

    root.querySelector('#btnAdminBack').addEventListener('click', onBack);
    root.querySelector('#btnOpenAdminArchive').addEventListener('click', openArchiveModal);
    root.querySelector('#btnOpenAdminLockSettings').addEventListener('click', openAdminLockSettingsModal);
    root.querySelector('#adminSearchInput').addEventListener('input', (e) => {
        query = e.target.value;
        drawList();
    });

    drawList();
}
