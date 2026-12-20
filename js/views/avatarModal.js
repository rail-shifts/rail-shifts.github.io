// RailShift v2 — Avatar Picker Bottom Sheet & Pinch-to-Zoom Circular Image Cropper
import { ICONS } from '../icons.js';
import { escapeReportHtml } from '../logic.js';
import { attachSheetSwipeToClose } from '../dialog.js';

export const PRESET_AVATARS = [
    { id: 'watchman', label: 'משגיח בטיחות', src: 'assets/avatars/watchman.jpg?v=2' },
    { id: 'shunter', label: 'עתק', src: 'assets/avatars/shunter.jpg?v=2' },
    { id: 'instructor', label: 'מדריך', src: 'assets/avatars/instructor.jpg?v=2' }
];

function getLastCustomKey(uid) {
    return uid ? `railshift_last_custom_avatar_${uid}` : '';
}

function loadLastCustomAvatar(uid, profile) {
    if (profile && profile.avatarType === 'custom' && profile.avatarValue && profile.avatarValue.startsWith('data:image/')) {
        return profile.avatarValue;
    }
    if (!uid) return '';
    try {
        const saved = localStorage.getItem(getLastCustomKey(uid)) || '';
        return saved.startsWith('data:image/') ? saved : '';
    } catch {
        return '';
    }
}

function saveLastCustomAvatar(uid, dataUrl) {
    if (!uid || !dataUrl) return;
    try {
        localStorage.setItem(getLastCustomKey(uid), dataUrl);
    } catch { /* noop */ }
}

export function resolveAvatarSrc(user, profile) {
    if (!user) return '';
    const type = (profile && profile.avatarType) || 'google';
    const val = (profile && profile.avatarValue) || '';
    if (type === 'custom' && val && val.startsWith('data:image/')) {
        return val;
    }
    if (type === 'preset' && val) {
        const found = PRESET_AVATARS.find(a => a.id === val);
        if (found) return found.src;
    }
    return user.photoURL || '';
}

function buildPreviewInnerHtml(src, fallbackName) {
    if (src) {
        return `<img src="${escapeReportHtml(src)}" alt="" referrerpolicy="no-referrer">`;
    }
    const initial = (fallbackName || '').trim().charAt(0).toUpperCase();
    if (initial) {
        return `<span>${escapeReportHtml(initial)}</span>`;
    }
    return `<span class="icon icon-lg">${ICONS.user}</span>`;
}

export function openAvatarPickerModal({
    user,
    profile = {},
    displayName = '',
    onSave,
    onNotify
} = {}) {
    if (!user) {
        if (typeof onNotify === 'function') onNotify('יש להתחבר לחשבון כדי לשנות תמונת פרופיל');
        return;
    }

    const existing = document.getElementById('avatarPickerModal');
    if (existing) existing.remove();

    let draftType = profile.avatarType || 'google';
    let draftValue = profile.avatarValue || '';
    let lastCustomUrl = loadLastCustomAvatar(user.uid, profile);

    const getDraftSrc = () => resolveAvatarSrc(user, { avatarType: draftType, avatarValue: draftValue });

    const RESET_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`;

    const overlay = document.createElement('div');
    overlay.id = 'avatarPickerModal';
    overlay.className = 'modal-backdrop';

    const buildUploadTileInner = () => {
        if (lastCustomUrl) {
            return `
                <img src="${escapeReportHtml(lastCustomUrl)}" alt="תמונה אישית">
                <span class="avatar-square-circle-guide" aria-hidden="true"></span>
                <span class="avatar-upload-cam-overlay" aria-hidden="true">
                    <span class="icon icon-md">${ICONS.camera}</span>
                </span>
            `;
        }
        return `
            <span class="avatar-upload-empty-art" aria-hidden="true">
                <span class="avatar-upload-user-ico">${ICONS.user}</span>
                <span class="avatar-upload-cam-pill"><span class="icon icon-xs">${ICONS.camera}</span></span>
            </span>
            <span class="avatar-square-circle-guide" aria-hidden="true"></span>
        `;
    };

    const presetsHtml = PRESET_AVATARS.map(av => `
        <div class="avatar-tile-wrap">
            <button type="button" class="avatar-square-tile ${draftType === 'preset' && draftValue === av.id ? 'is-selected' : ''}" data-preset-id="${escapeReportHtml(av.id)}" aria-label="${escapeReportHtml(av.label)}">
                <img src="${escapeReportHtml(av.src)}" alt="${escapeReportHtml(av.label)}" loading="eager">
                <span class="avatar-square-circle-guide" aria-hidden="true"></span>
            </button>
            <span class="avatar-preset-label">${escapeReportHtml(av.label)}</span>
        </div>
    `).join('');

    overlay.innerHTML = `
        <div class="sheet-panel shift-form-sheet" role="dialog" aria-modal="true" aria-labelledby="avatarPickerTitle">
            <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
            <div class="modal-head">
                <h2 class="modal-head-title" id="avatarPickerTitle">בחירת תמונת פרופיל</h2>
                <button type="button" class="icon-btn" id="btnCloseAvatarPicker" aria-label="סגירה" style="width:36px; height:36px;">
                    <span class="icon icon-md">${ICONS.x}</span>
                </button>
            </div>

            <div class="modal-body shift-form-body">
                <div class="avatar-picker-preview-wrap">
                    <div class="avatar-preview-stage">
                        <div class="avatar-picker-preview-square" id="avatarPickerPreview">
                            ${buildPreviewInnerHtml(getDraftSrc(), displayName)}
                            <span class="avatar-square-circle-guide is-large" aria-hidden="true"></span>
                        </div>
                        <button type="button" class="avatar-reset-icon-btn ${draftType === 'google' ? 'is-active' : ''}" id="btnUseGoogleAvatar" aria-label="איפוס לתמונת Google" title="איפוס לתמונת Google / ברירת מחדל">
                            <span class="icon icon-sm">${user.photoURL ? ICONS.google : RESET_ICON}</span>
                        </button>
                    </div>
                </div>

                <input type="file" id="avatarFileInput" accept="image/*" class="hidden">

                <div>
                    <div class="section-label" style="margin-bottom: 10px;">בחר אווטאר או העלה תמונה</div>
                    <div class="avatar-preset-grid" id="avatarPresetGrid">
                        <div class="avatar-tile-wrap">
                            <button type="button" class="avatar-square-tile avatar-upload-tile ${draftType === 'custom' ? 'is-selected' : ''}" id="btnUploadAvatar" aria-label="העלאת תמונה מהטלפון">
                                ${buildUploadTileInner()}
                            </button>
                            <span class="avatar-preset-label">מהטלפון</span>
                        </div>
                        ${presetsHtml}
                    </div>
                </div>
            </div>

            <div class="modal-foot shift-form-foot">
                <button type="button" class="btn btn-primary" id="btnSaveAvatar">שמור תמונה</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        overlay.classList.remove('open');
        overlay.classList.add('closing');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 220);
    };

    const refreshSelectionUI = () => {
        const previewEl = overlay.querySelector('#avatarPickerPreview');
        if (previewEl) {
            previewEl.innerHTML = `${buildPreviewInnerHtml(getDraftSrc(), displayName)}<span class="avatar-square-circle-guide is-large" aria-hidden="true"></span>`;
        }

        const uploadTile = overlay.querySelector('#btnUploadAvatar');
        if (uploadTile) {
            uploadTile.innerHTML = buildUploadTileInner();
            uploadTile.classList.toggle('is-selected', draftType === 'custom');
        }

        overlay.querySelectorAll('.avatar-square-tile[data-preset-id]').forEach(btn => {
            btn.classList.toggle('is-selected', draftType === 'preset' && draftValue === btn.dataset.presetId);
        });
        const googleBtn = overlay.querySelector('#btnUseGoogleAvatar');
        if (googleBtn) googleBtn.classList.toggle('is-active', draftType === 'google');
    };

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    overlay.querySelector('#btnCloseAvatarPicker').addEventListener('click', close);
    attachSheetSwipeToClose(overlay.querySelector('.sheet-panel'), close, overlay);

    overlay.querySelectorAll('.avatar-square-tile[data-preset-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            draftType = 'preset';
            draftValue = btn.dataset.presetId;
            refreshSelectionUI();
        });
    });

    overlay.querySelector('#btnUseGoogleAvatar').addEventListener('click', () => {
        draftType = 'google';
        draftValue = '';
        refreshSelectionUI();
    });

    const fileInput = overlay.querySelector('#avatarFileInput');
    overlay.querySelector('#btnUploadAvatar').addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
    });

    fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        openImageCropperModal(file, (croppedDataUrl) => {
            draftType = 'custom';
            draftValue = croppedDataUrl;
            lastCustomUrl = croppedDataUrl;
            saveLastCustomAvatar(user.uid, croppedDataUrl);
            refreshSelectionUI();
        }, onNotify);
    });

    overlay.querySelector('#btnSaveAvatar').addEventListener('click', async () => {
        close();
        if (typeof onSave === 'function') {
            await onSave({ avatarType: draftType, avatarValue: draftValue });
        }
    });

    requestAnimationFrame(() => overlay.classList.add('open'));
}

function openImageCropperModal(file, onCropped, onNotify) {
    const existing = document.getElementById('imageCropperModal');
    if (existing) existing.remove();

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        URL.revokeObjectURL(objectUrl);

        const STAGE_SIZE = 280;
        const OUTPUT_SIZE = 192;

        // Base scale so the shorter side fills the entire circular stage (no empty edges)
        const minScale = Math.max(STAGE_SIZE / img.naturalWidth, STAGE_SIZE / img.naturalHeight);
        const maxScale = minScale * 4;
        let scale = minScale;
        let offsetX = 0;
        let offsetY = 0;

        const clampOffsets = () => {
            const halfW = (img.naturalWidth * scale) / 2;
            const halfH = (img.naturalHeight * scale) / 2;
            const maxX = Math.max(0, halfW - STAGE_SIZE / 2);
            const maxY = Math.max(0, halfH - STAGE_SIZE / 2);
            offsetX = Math.max(-maxX, Math.min(maxX, offsetX));
            offsetY = Math.max(-maxY, Math.min(maxY, offsetY));
        };

        const overlay = document.createElement('div');
        overlay.id = 'imageCropperModal';
        overlay.className = 'modal-backdrop center-modal';
        overlay.style.zIndex = 'calc(var(--z-dialog) + 5)';

        overlay.innerHTML = `
            <div class="dialog-card cropper-dialog" role="dialog" aria-modal="true" aria-labelledby="cropperTitle">
                <div class="modal-head">
                    <h2 class="modal-head-title" id="cropperTitle">מיקום וחיתוך תמונה</h2>
                    <button type="button" class="icon-btn" id="btnCloseCropper" aria-label="ביטול" style="width:36px; height:36px;">
                        <span class="icon icon-md">${ICONS.x}</span>
                    </button>
                </div>
                <div class="cropper-body">
                    <div class="cropper-stage" id="cropperStage">
                        <canvas id="cropperCanvas" width="${STAGE_SIZE}" height="${STAGE_SIZE}"></canvas>
                        <div class="cropper-circle-mask" aria-hidden="true"></div>
                    </div>
                    <div class="cropper-hint">גרור באצבע למיקום • זום בשתי אצבעות</div>
                </div>
                <div class="modal-foot">
                    <button type="button" class="btn btn-secondary btn-sm" id="btnCancelCrop" style="flex:1;">ביטול</button>
                    <button type="button" class="btn btn-primary btn-sm" id="btnApplyCrop" style="flex:1.3;">אישור</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const stage = overlay.querySelector('#cropperStage');
        const canvas = overlay.querySelector('#cropperCanvas');
        const ctx = canvas.getContext('2d');

        // Use DPR for crisp preview on Retina displays
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = STAGE_SIZE * dpr;
        canvas.height = STAGE_SIZE * dpr;
        canvas.style.width = STAGE_SIZE + 'px';
        canvas.style.height = STAGE_SIZE + 'px';
        ctx.scale(dpr, dpr);

        const draw = () => {
            clampOffsets();
            ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);
            ctx.fillStyle = '#0F172A';
            ctx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);

            const drawW = img.naturalWidth * scale;
            const drawH = img.naturalHeight * scale;
            const x = (STAGE_SIZE - drawW) / 2 + offsetX;
            const y = (STAGE_SIZE - drawH) / 2 + offsetY;
            ctx.drawImage(img, x, y, drawW, drawH);
        };

        draw();

        // Touch drag & pinch-to-zoom (no slider)
        let mode = 'none'; // 'drag' | 'pinch'
        let lastX = 0;
        let lastY = 0;
        let pinchStartDist = 0;
        let pinchStartScale = scale;

        const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

        stage.addEventListener('touchstart', (e) => {
            if (e.cancelable) e.preventDefault();
            if (e.touches.length === 1) {
                mode = 'drag';
                lastX = e.touches[0].clientX;
                lastY = e.touches[0].clientY;
            } else if (e.touches.length === 2) {
                mode = 'pinch';
                pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
                pinchStartScale = scale;
                lastX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                lastY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            }
        }, { passive: false });

        stage.addEventListener('touchmove', (e) => {
            if (e.cancelable) e.preventDefault();
            if (mode === 'drag' && e.touches.length === 1) {
                const dx = e.touches[0].clientX - lastX;
                const dy = e.touches[0].clientY - lastY;
                lastX = e.touches[0].clientX;
                lastY = e.touches[0].clientY;
                offsetX += dx;
                offsetY += dy;
                draw();
            } else if (e.touches.length === 2) {
                mode = 'pinch';
                const dist = getTouchDist(e.touches[0], e.touches[1]);
                const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                if (pinchStartDist > 0) {
                    const nextScale = Math.max(minScale, Math.min(maxScale, pinchStartScale * (dist / pinchStartDist)));
                    const ratio = nextScale / scale;
                    scale = nextScale;
                    offsetX = offsetX * ratio + (midX - lastX);
                    offsetY = offsetY * ratio + (midY - lastY);
                    lastX = midX;
                    lastY = midY;
                    draw();
                }
            }
        }, { passive: false });

        stage.addEventListener('touchend', (e) => {
            if (e.touches.length === 1) {
                mode = 'drag';
                lastX = e.touches[0].clientX;
                lastY = e.touches[0].clientY;
            } else if (e.touches.length === 0) {
                mode = 'none';
            }
        }, { passive: true });

        // Desktop mouse drag & wheel zoom support
        let mouseDown = false;
        stage.addEventListener('mousedown', (e) => {
            mouseDown = true;
            lastX = e.clientX;
            lastY = e.clientY;
        });
        const onMouseMove = (e) => {
            if (!mouseDown) return;
            offsetX += e.clientX - lastX;
            offsetY += e.clientY - lastY;
            lastX = e.clientX;
            lastY = e.clientY;
            draw();
        };
        const onMouseUp = () => { mouseDown = false; };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        stage.addEventListener('wheel', (e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.08 : 0.92;
            const nextScale = Math.max(minScale, Math.min(maxScale, scale * factor));
            const ratio = nextScale / scale;
            scale = nextScale;
            offsetX *= ratio;
            offsetY *= ratio;
            draw();
        }, { passive: false });

        let closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            overlay.classList.remove('open');
            overlay.classList.add('closing');
            setTimeout(() => overlay.remove(), 200);
        };

        overlay.querySelector('#btnCloseCropper').addEventListener('click', close);
        overlay.querySelector('#btnCancelCrop').addEventListener('click', close);
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

        overlay.querySelector('#btnApplyCrop').addEventListener('click', () => {
            clampOffsets();
            const outCanvas = document.createElement('canvas');
            outCanvas.width = OUTPUT_SIZE;
            outCanvas.height = OUTPUT_SIZE;
            const outCtx = outCanvas.getContext('2d');
            outCtx.fillStyle = '#FFFFFF';
            outCtx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

            const ratio = OUTPUT_SIZE / STAGE_SIZE;
            const drawW = img.naturalWidth * scale * ratio;
            const drawH = img.naturalHeight * scale * ratio;
            const x = (OUTPUT_SIZE - drawW) / 2 + offsetX * ratio;
            const y = (OUTPUT_SIZE - drawH) / 2 + offsetY * ratio;
            outCtx.drawImage(img, x, y, drawW, drawH);

            const dataUrl = outCanvas.toDataURL('image/jpeg', 0.82);
            close();
            if (typeof onCropped === 'function') onCropped(dataUrl);
        });

        requestAnimationFrame(() => overlay.classList.add('open'));
    };

    img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        if (typeof onNotify === 'function') onNotify('לא ניתן לקרוא את קובץ התמונה');
    };

    img.src = objectUrl;
}
