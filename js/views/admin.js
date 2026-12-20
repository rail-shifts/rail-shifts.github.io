// RailShift v2 — Owner Admin Permissions Screen (Manage Instructor Permissions)
import { ICONS } from '../icons.js';
import { escapeReportHtml } from '../logic.js';
import { showDialog } from '../dialog.js';
import { resolveAvatarSrc } from './avatarModal.js';
import { OWNER_UID, fetchAdminUsersData, setUserInstructorPermission } from '../firebase.js';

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

export async function renderAdminView(root, { onBack, onNotify }) {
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

    const drawList = () => {
        const q = query.trim().toLowerCase();
        const filtered = q
            ? allUsers.filter(u => (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
            : allUsers;

        const listContainer = root.querySelector('#adminUsersContainer');
        if (!listContainer) return;

        if (filtered.length === 0) {
            listContainer.innerHTML = `<div class="card card-tight" style="text-align:center; color:var(--text-muted);">לא נמצאו משתמשים מתאימים.</div>`;
            return;
        }

        listContainer.innerHTML = filtered.map(u => {
            const isOwnerRow = u.uid === OWNER_UID;
            const initial = (u.name || u.email || '?').charAt(0).toUpperCase();
            const avatarSrc = resolveAvatarSrc(u, u);
            const avatar = avatarSrc
                ? `<img src="${escapeReportHtml(avatarSrc)}" alt="" referrerpolicy="no-referrer">`
                : `<span>${escapeReportHtml(initial)}</span>`;

            return `
                <div class="card card-tight admin-user-row">
                    <div class="admin-user-left">
                        <div class="admin-user-avatar">${avatar}</div>
                        <div class="admin-user-info">
                            <div class="admin-user-name-row">
                                <span class="admin-user-name">${escapeReportHtml(u.name)}</span>
                                ${isOwnerRow ? '<span class="badge badge-brand">בעלים</span>' : ''}
                                ${!isOwnerRow && u.isInstructor ? '<span class="badge badge-brand">מדריך</span>' : ''}
                            </div>
                            <div class="admin-user-email">${escapeReportHtml(u.email || u.uid)}</div>
                            <div class="admin-user-date">כניסה אחרונה: <span class="num">${formatShortLoginDate(u.lastLogin)}</span></div>
                        </div>
                    </div>
                    ${!isOwnerRow ? `
                    <label class="toggle-switch" title="הרשאת מדריך">
                        <input type="checkbox" data-admin-uid="${escapeReportHtml(u.uid)}" ${u.isInstructor ? 'checked' : ''}>
                        <span class="toggle-track"></span>
                    </label>` : ''}
                </div>
            `;
        }).join('');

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
    };

    root.innerHTML = `
        <section class="view-section">
            <div class="subpage-header">
                <button type="button" class="icon-btn" id="btnAdminBack" aria-label="חזרה">
                    <span class="icon icon-md">${ICONS.arrowRight}</span>
                </button>
                <h1 class="subpage-title">ניהול מערכת הרשאות</h1>
            </div>

            <div class="admin-search-wrap">
                <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.search}</span>
                <input type="text" id="adminSearchInput" class="admin-search-input" placeholder="חיפוש לפי שם או אימייל...">
                <span class="badge badge-muted num">${allUsers.length}</span>
            </div>

            <div id="adminUsersContainer" class="admin-users-list"></div>
        </section>
    `;

    root.querySelector('#btnAdminBack').addEventListener('click', onBack);
    root.querySelector('#adminSearchInput').addEventListener('input', (e) => {
        query = e.target.value;
        drawList();
    });

    drawList();
}
