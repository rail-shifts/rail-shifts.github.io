// RailShift v2 — Full-Screen Avatar Picker (4-Col LTR Mosaic), Fullscreen Lightbox & Frame Cropper
import { ICONS } from '../icons.js';
import { escapeReportHtml } from '../logic.js';

export const PRESET_AVATARS = [
    { id: 'driver_cab', label: 'נהג קטר', src: 'assets/avatars/driver_cab.jpg?v=1' },
    { id: 'shunter', label: 'עתק', src: 'assets/avatars/shunter.jpg?v=4' },
    { id: 'instructor', label: 'מדריך', src: 'assets/avatars/instructor.jpg?v=4' },
    { id: 'watchman', label: 'משגיח בטיחות', src: 'assets/avatars/watchman.jpg?v=4' },
    { id: 'car_inspector', label: 'בודק קרונות', src: 'assets/avatars/car_inspector.jpg?v=1' },
    { id: 'shift_manager', label: 'מנהל משמרת', src: 'assets/avatars/shift_manager.jpg?v=1' },
    { id: 'scheduler', label: 'סדרן', src: 'assets/avatars/scheduler.jpg?v=1' },
    { id: 'hr_manager', label: 'משאבי אנוש', src: 'assets/avatars/hr_manager.jpg?v=1' },
    { id: 'dispatcher', label: 'בקר תנועה', src: 'assets/avatars/dispatcher.jpg?v=1' },
    { id: 'mechanic', label: 'מכונאי', src: 'assets/avatars/mechanic.jpg?v=1' },
    { id: 'conductor', label: 'פקח', src: 'assets/avatars/conductor.jpg?v=1' },
    { id: 'night_coffee', label: 'עוזר נהג', src: 'assets/avatars/night_coffee.jpg?v=2' },
    { id: 'simnor', label: 'סימנור ירוק', src: 'assets/avatars/simnor.jpg?v=2' },
    { id: 'train_night', label: 'קטר לילה', src: 'assets/avatars/train_night.jpg?v=1' },
    { id: 'train_steam', label: 'קטר קיטור', src: 'assets/avatars/train_steam.jpg?v=1' }
];

export const GUEST_AVATAR_SRC = 'assets/avatars/guest.jpg?v=1';

const PENCIL_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`;
const CORNER_CHECK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

export function resolveAvatarSrc(user, profile) {
    if (!user) return GUEST_AVATAR_SRC;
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
    onRequestLogin,
    onNotify
} = {}) {
    const existing = document.getElementById('avatarPickerModal');
    if (existing) existing.remove();

    const isGuest = !user;
    const initialType = isGuest ? 'guest' : (profile.avatarType || 'google');
    const initialValue = isGuest ? '' : (profile.avatarValue || '');
    let draftType = initialType;
    let draftValue = initialValue;

    const getDraftSrc = () => isGuest ? GUEST_AVATAR_SRC : resolveAvatarSrc(user, { avatarType: draftType, avatarValue: draftValue });
    const hasChanges = () => !isGuest && (draftType !== initialType || draftValue !== initialValue);
    const isSavedPreset = (id) => !isGuest && initialType === 'preset' && initialValue === id;

    const overlay = document.createElement('div');
    overlay.id = 'avatarPickerModal';
    overlay.className = 'avatar-fullscreen-overlay';

    const buildUploadTileInner = () => {
        if (isGuest) {
            return `
                <span class="avatar-upload-plus-ico" aria-hidden="true">${ICONS.plus}</span>
                <span class="avatar-tile-disabled-veil" aria-hidden="true"></span>
            `;
        }
        if (draftType === 'custom' && draftValue && draftValue.startsWith('data:image/')) {
            return `
                <img src="${escapeReportHtml(draftValue)}" alt="תמונה אישית">
                <span class="avatar-upload-cam-overlay" aria-hidden="true">
                    <span class="icon icon-md">${ICONS.camera}</span>
                </span>
            `;
        }
        return `<span class="avatar-upload-plus-ico" aria-hidden="true">${ICONS.plus}</span>`;
    };

    const presetsHtml = PRESET_AVATARS.map(av => {
        const savedCurrent = isSavedPreset(av.id);
        const isSelected = !isGuest && draftType === 'preset' && draftValue === av.id;
        const classes = ['avatar-mosaic-cell'];
        if (isGuest) classes.push('is-locked-guest');
        if (savedCurrent) classes.push('is-current-saved');
        if (isSelected) classes.push('is-selected');
        const veilHtml = (isGuest || savedCurrent)
            ? `<span class="avatar-tile-disabled-veil" aria-hidden="true"></span>`
            : '';
        const cornerCheckHtml = savedCurrent
            ? `<span class="avatar-saved-corner-check" aria-hidden="true">${CORNER_CHECK_ICON}</span>`
            : '';

        return `
            <button type="button" class="${classes.join(' ')}" data-preset-id="${escapeReportHtml(av.id)}" aria-label="${escapeReportHtml(av.label)}">
                <img src="${escapeReportHtml(av.src)}" alt="${escapeReportHtml(av.label)}" loading="eager">
                ${veilHtml}
                ${cornerCheckHtml}
            </button>
        `;
    }).join('');

    overlay.innerHTML = `
        <div class="avatar-fullscreen-panel" role="dialog" aria-modal="true" aria-labelledby="avatarPickerTitle">
            <div class="avatar-fs-head shell-inner">
                <div class="avatar-fs-head-main">
                    <button type="button" class="icon-btn" id="btnCloseAvatarPicker" aria-label="חזרה וביטול">
                        <span class="icon icon-md">${ICONS.arrowRight}</span>
                    </button>
                    <h2 class="subpage-title" id="avatarPickerTitle">בחירת תמונת פרופיל</h2>
                </div>
                ${!isGuest ? `<button type="button" class="avatar-fs-reset-btn ${draftType === 'google' ? 'hidden' : ''}" id="btnUseGoogleAvatar">איפוס</button>` : ''}
            </div>

            <div class="avatar-fs-body ${isGuest ? 'is-guest' : 'has-float-save'}">
                <div class="shell-inner avatar-fs-preview-zone">
                    <div class="avatar-picker-preview-wrap">
                        <div class="avatar-picker-preview-square" id="avatarPickerPreview">
                            ${isGuest
                                ? `<img src="${escapeReportHtml(GUEST_AVATAR_SRC)}" alt="" class="avatar-preview-xfade is-visible" id="guestXfadeA" referrerpolicy="no-referrer"><img src="" alt="" class="avatar-preview-xfade" id="guestXfadeB" referrerpolicy="no-referrer">`
                                : buildPreviewInnerHtml(getDraftSrc(), displayName)
                            }
                            <span class="avatar-square-circle-guide is-large" aria-hidden="true"></span>
                        </div>
                    </div>

                    <input type="file" id="avatarFileInput" accept="image/*" class="hidden">
                </div>

                <div class="avatar-grid-scroll">
                <div class="shell-inner">
                    <div class="avatar-mosaic-frame ${isGuest ? 'is-guest-locked' : ''}">
                        ${isGuest ? `
                        <div class="avatar-guest-header-bar" aria-hidden="true">
                            <span class="icon icon-xs">${ICONS.lock}</span>
                            <span>בחירת אווטאר והעלאת תמונה נפתחים לאחר התחברות</span>
                        </div>
                        ` : ''}
                        <div class="avatar-mosaic-grid" id="avatarPresetGrid">
                            <button type="button" class="avatar-mosaic-cell avatar-upload-tile ${isGuest ? 'is-locked-guest' : (draftType === 'custom' ? 'is-selected' : '')}" id="btnUploadAvatar" aria-label="העלאה או צילום תמונה">
                                ${buildUploadTileInner()}
                            </button>
                            ${presetsHtml}
                        </div>
                    </div>
                </div>
                </div>

                ${!isGuest ? `
                <div class="avatar-fs-float-save" id="avatarFloatSave">
                    <div class="shell-inner">
                        <button type="button" class="btn btn-primary" id="btnSaveAvatar" disabled>שמור תמונה</button>
                    </div>
                </div>
                ` : ''}
            </div>

            ${isGuest ? `
            <div class="avatar-fs-foot">
                <div class="shell-inner">
                    <button type="button" class="btn btn-primary" id="btnGuestLoginFromAvatar"><span class="icon icon-md">${ICONS.login}</span><span>התחברות</span></button>
                </div>
            </div>
            ` : ''}
        </div>
    `;

    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    let closed = false;
    let guestShowcaseTimer = null;
    const clearGuestTimer = () => {
        if (guestShowcaseTimer) {
            clearTimeout(guestShowcaseTimer);
            guestShowcaseTimer = null;
        }
    };
    const close = () => {
        if (closed) return;
        closed = true;
        clearGuestTimer();
        overlay.classList.remove('open');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 220);
    };

    const saveBtn = overlay.querySelector('#btnSaveAvatar');
    const floatSaveWrap = overlay.querySelector('#avatarFloatSave');

    const refreshSelectionUI = () => {
        const previewEl = overlay.querySelector('#avatarPickerPreview');
        if (previewEl) {
            previewEl.innerHTML = `${buildPreviewInnerHtml(getDraftSrc(), displayName)}<span class="avatar-square-circle-guide is-large" aria-hidden="true"></span>`;
        }

        const uploadTile = overlay.querySelector('#btnUploadAvatar');
        if (uploadTile) {
            uploadTile.innerHTML = buildUploadTileInner();
            uploadTile.classList.toggle('is-selected', !isGuest && draftType === 'custom');
        }

        const resetBtn = overlay.querySelector('#btnUseGoogleAvatar');
        if (resetBtn) {
            resetBtn.classList.toggle('hidden', draftType === 'google');
        }

        overlay.querySelectorAll('.avatar-mosaic-cell[data-preset-id]').forEach(btn => {
            const id = btn.dataset.presetId;
            btn.classList.toggle('is-selected', draftType === 'preset' && draftValue === id);
        });

        const dirty = hasChanges();
        if (saveBtn) {
            saveBtn.disabled = !dirty;
        }
        if (floatSaveWrap) {
            floatSaveWrap.classList.toggle('is-visible', dirty);
        }
    };

    overlay.querySelector('#btnCloseAvatarPicker').addEventListener('click', close);

    if (isGuest) {
        const layerA = overlay.querySelector('#guestXfadeA');
        const layerB = overlay.querySelector('#guestXfadeB');
        let showingA = true;
        let currentGuestPresetId = '';
        let shuffledQueue = [];

        const refillQueue = (excludeId) => {
            const ids = PRESET_AVATARS.map(a => a.id).filter(id => id !== excludeId);
            for (let i = ids.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [ids[i], ids[j]] = [ids[j], ids[i]];
            }
            shuffledQueue = ids;
        };

        const setGuestSpotlight = (presetId) => {
            if (closed) return;
            const av = PRESET_AVATARS.find(a => a.id === presetId);
            if (!av) return;
            currentGuestPresetId = presetId;

            const incoming = showingA ? layerB : layerA;
            const outgoing = showingA ? layerA : layerB;
            if (incoming && outgoing) {
                const doSwap = () => {
                    if (closed) return;
                    incoming.classList.add('is-visible');
                    outgoing.classList.remove('is-visible');
                    showingA = !showingA;
                };
                if (incoming.getAttribute('src') === av.src && incoming.complete) {
                    doSwap();
                } else {
                    incoming.onload = () => {
                        incoming.onload = null;
                        requestAnimationFrame(doSwap);
                    };
                    incoming.src = av.src;
                    if (incoming.complete) {
                        incoming.onload = null;
                        requestAnimationFrame(doSwap);
                    }
                }
            }

            overlay.querySelectorAll('.avatar-mosaic-cell[data-preset-id]').forEach(btn => {
                btn.classList.toggle('is-guest-spotlight', btn.dataset.presetId === presetId);
            });
        };

        const scheduleNextShowcase = (delayMs) => {
            clearGuestTimer();
            guestShowcaseTimer = setTimeout(() => {
                if (closed) return;
                if (!shuffledQueue.length) refillQueue(currentGuestPresetId);
                const nextId = shuffledQueue.shift();
                if (nextId) setGuestSpotlight(nextId);
                scheduleNextShowcase(3500);
            }, delayMs);
        };

        scheduleNextShowcase(1600);

        overlay.querySelector('#btnUploadAvatar').addEventListener('click', () => {
            if (typeof onNotify === 'function') onNotify('יש להתחבר לחשבון כדי להעלות תמונה');
        });
        overlay.querySelectorAll('.avatar-mosaic-cell[data-preset-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.presetId;
                if (id && id !== currentGuestPresetId) {
                    setGuestSpotlight(id);
                }
                scheduleNextShowcase(6000);
            });
        });
        const guestLoginBtn = overlay.querySelector('#btnGuestLoginFromAvatar');
        if (guestLoginBtn) {
            guestLoginBtn.addEventListener('click', () => {
                close();
                if (typeof onRequestLogin === 'function') onRequestLogin();
            });
        }
    } else {
        overlay.querySelectorAll('.avatar-mosaic-cell[data-preset-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.presetId;
                if (draftType === 'preset' && draftValue === id) return;
                draftType = 'preset';
                draftValue = id;
                refreshSelectionUI();
            });
        });

        const resetBtn = overlay.querySelector('#btnUseGoogleAvatar');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                draftType = 'google';
                draftValue = '';
                refreshSelectionUI();
            });
        }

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
                refreshSelectionUI();
            }, onNotify);
        });

        if (saveBtn) {
            saveBtn.addEventListener('click', async () => {
                if (!hasChanges()) return;
                close();
                if (typeof onSave === 'function') {
                    await onSave({ avatarType: draftType, avatarValue: draftValue });
                }
            });
        }
    }

    requestAnimationFrame(() => overlay.classList.add('open'));
}

// Full-Screen Photo Lightbox with Smart Width (no upscaling tiny images), Pinch-to-Zoom & Right-Bottom Icon Button
export function openAvatarLightbox({ src = '', fallbackInitial = '', onChangePhoto } = {}) {
    const existing = document.getElementById('avatarLightboxModal');
    if (existing) existing.remove();

    const hasImage = Boolean(src);
    const stageInnerHtml = hasImage
        ? `<img src="${escapeReportHtml(src)}" alt="תמונת פרופיל" id="avatarLightboxImg" referrerpolicy="no-referrer" draggable="false">`
        : `<div class="avatar-lightbox-empty" id="avatarLightboxImg">${fallbackInitial ? `<span>${escapeReportHtml(fallbackInitial)}</span>` : `<span class="icon" style="width:72px; height:72px;">${ICONS.user}</span>`}</div>`;

    const overlay = document.createElement('div');
    overlay.id = 'avatarLightboxModal';
    overlay.className = 'avatar-lightbox-overlay';
    overlay.innerHTML = `
        <div class="avatar-lightbox-top">
            <button type="button" class="avatar-lb-icon-btn" id="btnCloseLightbox" aria-label="סגירה">
                <span class="icon icon-md">${ICONS.x}</span>
            </button>
        </div>

        <div class="avatar-lightbox-stage" id="avatarLightboxStage">
            ${stageInnerHtml}
        </div>

        <div class="avatar-lightbox-bottom">
            <button type="button" class="avatar-lb-change-pill" id="btnLightboxChange" aria-label="שינוי תמונת פרופיל">
                <span class="icon icon-sm">${PENCIL_ICON}</span>
                <span>שינוי תמונה</span>
            </button>
        </div>
    `;

    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    const stage = overlay.querySelector('#avatarLightboxStage');
    const imgEl = overlay.querySelector('#avatarLightboxImg');

    // Smart sizing: expand up to screen width ONLY if image has enough native pixels (never upscale small images)
    if (hasImage && imgEl && imgEl.tagName === 'IMG') {
        const applySmartBaseSize = () => {
            const natW = imgEl.naturalWidth || 0;
            const natH = imgEl.naturalHeight || 0;
            if (!natW || !natH) return;
            const maxDisplayW = Math.min(window.innerWidth - 12, 520);
            const maxDisplayH = Math.min(window.innerHeight * 0.76, 640);
            if (natW >= maxDisplayW || natH >= maxDisplayH) {
                const fit = Math.min(maxDisplayW / natW, maxDisplayH / natH);
                imgEl.style.width = Math.round(natW * fit) + 'px';
                imgEl.style.height = Math.round(natH * fit) + 'px';
            } else {
                // Keep native size to avoid blurry upscaling (user can still pinch-zoom manually)
                imgEl.style.width = natW + 'px';
                imgEl.style.height = natH + 'px';
            }
        };
        if (imgEl.complete && imgEl.naturalWidth) {
            applySmartBaseSize();
        } else {
            imgEl.addEventListener('load', applySmartBaseSize, { once: true });
        }
    }

    let scale = 1;
    let tx = 0;
    let ty = 0;
    const MIN_SCALE = 1;
    const MAX_SCALE = 4;

    const applyTransform = (animate = false) => {
        if (scale <= 1.01) {
            scale = 1;
            tx = 0;
            ty = 0;
        } else {
            const rect = stage.getBoundingClientRect();
            const maxX = (rect.width * (scale - 1)) / 2;
            const maxY = (rect.height * (scale - 1)) / 2;
            tx = Math.max(-maxX, Math.min(maxX, tx));
            ty = Math.max(-maxY, Math.min(maxY, ty));
        }
        imgEl.style.transition = animate ? 'transform 0.2s ease' : 'none';
        imgEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    };

    let mode = 'none';
    let lastX = 0;
    let lastY = 0;
    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let lastTapTime = 0;

    const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    stage.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
            const now = Date.now();
            if (now - lastTapTime < 280) {
                // Double-tap toggles zoom
                scale = scale > 1.2 ? 1 : 2.3;
                tx = 0;
                ty = 0;
                applyTransform(true);
                lastTapTime = 0;
                return;
            }
            lastTapTime = now;
            mode = 'drag';
            lastX = e.touches[0].clientX;
            lastY = e.touches[0].clientY;
        } else if (e.touches.length === 2) {
            if (e.cancelable) e.preventDefault();
            mode = 'pinch';
            pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
            pinchStartScale = scale;
            lastX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            lastY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        }
    }, { passive: false });

    stage.addEventListener('touchmove', (e) => {
        if (e.cancelable) e.preventDefault();
        if (mode === 'drag' && e.touches.length === 1 && scale > 1) {
            tx += e.touches[0].clientX - lastX;
            ty += e.touches[0].clientY - lastY;
            lastX = e.touches[0].clientX;
            lastY = e.touches[0].clientY;
            applyTransform(false);
        } else if (e.touches.length === 2 && pinchStartDist > 0) {
            mode = 'pinch';
            const dist = getTouchDist(e.touches[0], e.touches[1]);
            const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, pinchStartScale * (dist / pinchStartDist)));
            tx += midX - lastX;
            ty += midY - lastY;
            lastX = midX;
            lastY = midY;
            applyTransform(false);
        }
    }, { passive: false });

    stage.addEventListener('touchend', (e) => {
        if (e.touches.length === 0) {
            mode = 'none';
            if (scale <= 1.05) applyTransform(true);
        } else if (e.touches.length === 1) {
            mode = 'drag';
            lastX = e.touches[0].clientX;
            lastY = e.touches[0].clientY;
        }
    }, { passive: true });

    // Desktop mouse pan & wheel zoom
    let mouseDown = false;
    stage.addEventListener('mousedown', (e) => {
        if (scale <= 1) return;
        mouseDown = true;
        lastX = e.clientX;
        lastY = e.clientY;
    });
    const onMouseMove = (e) => {
        if (!mouseDown) return;
        tx += e.clientX - lastX;
        ty += e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        applyTransform(false);
    };
    const onMouseUp = () => { mouseDown = false; };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.88;
        scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale * factor));
        applyTransform(false);
    }, { passive: false });

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        overlay.classList.remove('open');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 200);
    };

    overlay.querySelector('#btnCloseLightbox').addEventListener('click', close);
    overlay.querySelector('#btnLightboxChange').addEventListener('click', () => {
        close();
        if (typeof onChangePhoto === 'function') onChangePhoto();
    });

    requestAnimationFrame(() => overlay.classList.add('open'));
}

// Inverted Cropper: Full image stays fixed; user drags & resizes the square/circle frame over it
function openImageCropperModal(file, onCropped, onNotify) {
    const existing = document.getElementById('imageCropperModal');
    if (existing) existing.remove();

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        const OUTPUT_SIZE = 384;
        const maxW = Math.min(window.innerWidth - 36, 360);
        const maxH = Math.min(window.innerHeight * 0.56, 380);
        const fitScale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
        const dispW = Math.max(120, Math.round(img.naturalWidth * fitScale));
        const dispH = Math.max(120, Math.round(img.naturalHeight * fitScale));

        const maxSize = Math.min(dispW, dispH);
        const minSize = Math.min(72, maxSize);
        let size = Math.round(maxSize * 0.82);
        let boxX = Math.round((dispW - size) / 2);
        let boxY = Math.round((dispH - size) / 2);

        const clampBox = () => {
            size = Math.max(minSize, Math.min(maxSize, size));
            boxX = Math.max(0, Math.min(dispW - size, boxX));
            boxY = Math.max(0, Math.min(dispH - size, boxY));
        };

        const overlay = document.createElement('div');
        overlay.id = 'imageCropperModal';
        overlay.className = 'modal-backdrop center-modal';
        overlay.style.zIndex = 'calc(var(--z-dialog) + 5)';

        overlay.innerHTML = `
            <div class="dialog-card cropper-dialog" role="dialog" aria-modal="true" aria-labelledby="cropperTitle">
                <div class="modal-head">
                    <h2 class="modal-head-title" id="cropperTitle">בחירת אזור חיתוך</h2>
                    <button type="button" class="icon-btn" id="btnCloseCropper" aria-label="ביטול" style="width:36px; height:36px;">
                        <span class="icon icon-md">${ICONS.x}</span>
                    </button>
                </div>
                <div class="cropper-body">
                    <div class="cropper-img-stage" id="cropperStage" style="width:${dispW}px; height:${dispH}px;">
                        <img src="${objectUrl}" alt="" draggable="false">
                        <div class="crop-frame" id="cropFrame">
                            <div class="crop-frame-circle" aria-hidden="true"></div>
                            <div class="crop-handle is-nw" data-corner="nw"></div>
                            <div class="crop-handle is-ne" data-corner="ne"></div>
                            <div class="crop-handle is-sw" data-corner="sw"></div>
                            <div class="crop-handle is-se" data-corner="se"></div>
                        </div>
                    </div>
                    <div class="cropper-hint">גרור את המסגרת למיקום • משוך פינה או צבוט להגדלה/הקטנה</div>
                </div>
                <div class="modal-foot">
                    <button type="button" class="btn btn-secondary btn-sm" id="btnCancelCrop" style="flex:1;">ביטול</button>
                    <button type="button" class="btn btn-primary btn-sm" id="btnApplyCrop" style="flex:1.3;">אישור</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const stage = overlay.querySelector('#cropperStage');
        const frame = overlay.querySelector('#cropFrame');

        const syncFrame = () => {
            clampBox();
            frame.style.left = boxX + 'px';
            frame.style.top = boxY + 'px';
            frame.style.width = size + 'px';
            frame.style.height = size + 'px';
        };
        syncFrame();

        // Interaction state: move frame, resize from corner, or pinch to resize
        let action = 'none'; // 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'pinch'
        let startClientX = 0;
        let startClientY = 0;
        let startBoxX = 0;
        let startBoxY = 0;
        let startSize = 0;
        let pinchStartDist = 0;
        let pinchCenterX = 0;
        let pinchCenterY = 0;

        const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

        const beginPointer = (clientX, clientY, target) => {
            const handle = target && target.closest ? target.closest('.crop-handle') : null;
            if (handle) {
                action = handle.dataset.corner;
            } else if (target && target.closest && target.closest('#cropFrame')) {
                action = 'move';
            } else {
                // Tapping outside frame moves center towards tap
                const rect = stage.getBoundingClientRect();
                boxX = (clientX - rect.left) - size / 2;
                boxY = (clientY - rect.top) - size / 2;
                syncFrame();
                action = 'move';
            }
            startClientX = clientX;
            startClientY = clientY;
            startBoxX = boxX;
            startBoxY = boxY;
            startSize = size;
        };

        const applyPointerMove = (clientX, clientY) => {
            const dx = clientX - startClientX;
            const dy = clientY - startClientY;

            if (action === 'move') {
                boxX = startBoxX + dx;
                boxY = startBoxY + dy;
                syncFrame();
                return;
            }

            if (action === 'se') {
                const maxAllowed = Math.min(dispW - startBoxX, dispH - startBoxY);
                const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
                size = Math.max(minSize, Math.min(maxAllowed, startSize + delta));
                boxX = startBoxX;
                boxY = startBoxY;
                syncFrame();
            } else if (action === 'nw') {
                const anchorX = startBoxX + startSize;
                const anchorY = startBoxY + startSize;
                const maxAllowed = Math.min(anchorX, anchorY);
                const delta = Math.abs(dx) > Math.abs(dy) ? -dx : -dy;
                size = Math.max(minSize, Math.min(maxAllowed, startSize + delta));
                boxX = anchorX - size;
                boxY = anchorY - size;
                syncFrame();
            } else if (action === 'ne') {
                const anchorX = startBoxX;
                const anchorY = startBoxY + startSize;
                const maxAllowed = Math.min(dispW - anchorX, anchorY);
                const delta = Math.abs(dx) > Math.abs(dy) ? dx : -dy;
                size = Math.max(minSize, Math.min(maxAllowed, startSize + delta));
                boxX = anchorX;
                boxY = anchorY - size;
                syncFrame();
            } else if (action === 'sw') {
                const anchorX = startBoxX + startSize;
                const anchorY = startBoxY;
                const maxAllowed = Math.min(anchorX, dispH - anchorY);
                const delta = Math.abs(dx) > Math.abs(dy) ? -dx : dy;
                size = Math.max(minSize, Math.min(maxAllowed, startSize + delta));
                boxX = anchorX - size;
                boxY = anchorY;
                syncFrame();
            }
        };

        stage.addEventListener('touchstart', (e) => {
            if (e.cancelable) e.preventDefault();
            if (e.touches.length === 1) {
                beginPointer(e.touches[0].clientX, e.touches[0].clientY, e.target);
            } else if (e.touches.length === 2) {
                action = 'pinch';
                pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
                startSize = size;
                pinchCenterX = boxX + size / 2;
                pinchCenterY = boxY + size / 2;
            }
        }, { passive: false });

        stage.addEventListener('touchmove', (e) => {
            if (e.cancelable) e.preventDefault();
            if (action === 'pinch' && e.touches.length === 2) {
                if (pinchStartDist > 0) {
                    const dist = getTouchDist(e.touches[0], e.touches[1]);
                    const nextSize = Math.max(minSize, Math.min(maxSize, startSize * (dist / pinchStartDist)));
                    size = nextSize;
                    boxX = pinchCenterX - size / 2;
                    boxY = pinchCenterY - size / 2;
                    syncFrame();
                }
            } else if (e.touches.length === 1 && action !== 'none' && action !== 'pinch') {
                applyPointerMove(e.touches[0].clientX, e.touches[0].clientY);
            }
        }, { passive: false });

        stage.addEventListener('touchend', (e) => {
            if (e.touches.length === 0) action = 'none';
        }, { passive: true });

        // Desktop mouse support
        stage.addEventListener('mousedown', (e) => {
            e.preventDefault();
            beginPointer(e.clientX, e.clientY, e.target);
        });
        const onMouseMove = (e) => {
            if (action === 'none' || action === 'pinch') return;
            applyPointerMove(e.clientX, e.clientY);
        };
        const onMouseUp = () => { action = 'none'; };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        let closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            URL.revokeObjectURL(objectUrl);
            overlay.classList.remove('open');
            overlay.classList.add('closing');
            setTimeout(() => overlay.remove(), 200);
        };

        overlay.querySelector('#btnCloseCropper').addEventListener('click', close);
        overlay.querySelector('#btnCancelCrop').addEventListener('click', close);
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

        overlay.querySelector('#btnApplyCrop').addEventListener('click', () => {
            clampBox();
            const scaleToNat = img.naturalWidth / dispW;
            const sx = boxX * scaleToNat;
            const sy = boxY * scaleToNat;
            const sSize = size * scaleToNat;

            const outCanvas = document.createElement('canvas');
            outCanvas.width = OUTPUT_SIZE;
            outCanvas.height = OUTPUT_SIZE;
            const outCtx = outCanvas.getContext('2d');
            outCtx.fillStyle = '#FFFFFF';
            outCtx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
            outCtx.drawImage(img, sx, sy, sSize, sSize, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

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
