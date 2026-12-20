// Clean reusable modal dialog (Alert / Confirm) matching RailShift v2 tokens
import { escapeReportHtml } from './logic.js';

export function showDialog({
    title = 'שים לב',
    message = '',
    confirmText = 'הבנתי',
    cancelText = '',
    danger = false
} = {}) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'modal-backdrop center-modal';
        overlay.innerHTML = `
            <div class="dialog-card" role="dialog" aria-modal="true">
                <div class="modal-head">
                    <h2 class="modal-head-title">${escapeReportHtml(title)}</h2>
                </div>
                <div class="modal-body">
                    <p style="font-size:0.95rem; color:var(--text-secondary); line-height:1.55;">${escapeReportHtml(message)}</p>
                </div>
                <div class="modal-foot">
                    ${cancelText ? `<button type="button" class="btn btn-secondary btn-sm" id="dlgCancel" style="flex:1;">${escapeReportHtml(cancelText)}</button>` : ''}
                    <button type="button" class="btn ${danger ? 'btn-danger-soft' : 'btn-primary'} btn-sm" id="dlgConfirm" style="flex:1;">${escapeReportHtml(confirmText)}</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        document.body.classList.add('no-scroll');

        const close = (result) => {
            overlay.classList.remove('open');
            overlay.classList.add('closing');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.remove(), 220);
            resolve(result);
        };

        overlay.querySelector('#dlgConfirm').addEventListener('click', () => close(true));
        const cancelBtn = overlay.querySelector('#dlgCancel');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => close(false));
            overlay.addEventListener('click', e => { if (e.target === overlay) close(false); });
        } else {
            overlay.addEventListener('click', e => { if (e.target === overlay) close(true); });
        }

        requestAnimationFrame(() => overlay.classList.add('open'));
    });
}

// Reusable iOS-style swipe-down-to-dismiss for Bottom Sheets
export function attachSheetSwipeToClose(sheetEl, onClose, overlayEl = null) {
    if (!sheetEl || typeof onClose !== 'function') return;
    const zones = [
        sheetEl.querySelector('.sheet-handle-zone'),
        sheetEl.querySelector('.modal-head')
    ].filter(Boolean);
    if (zones.length === 0) return;

    let startY = 0;
    let deltaY = 0;
    let startTime = 0;
    let dragging = false;

    const onTouchStart = (e) => {
        if (!e.touches || e.touches.length !== 1) return;
        if (e.target && e.target.closest('button, a, input, select, textarea, label')) return;
        startY = e.touches[0].clientY;
        deltaY = 0;
        startTime = Date.now();
        dragging = true;
        sheetEl.style.transition = 'none';
        if (overlayEl) overlayEl.style.transition = 'none';
    };

    const onTouchMove = (e) => {
        if (!dragging || !e.touches || e.touches.length !== 1) return;
        deltaY = e.touches[0].clientY - startY;
        if (deltaY > 0) {
            if (e.cancelable) e.preventDefault();
            sheetEl.style.transform = `translateY(${deltaY}px)`;
            if (overlayEl) {
                const progress = Math.min(1, deltaY / 320);
                overlayEl.style.opacity = String(Math.max(0.25, 1 - progress * 0.75));
            }
        }
    };

    const onTouchEnd = () => {
        if (!dragging) return;
        dragging = false;
        const elapsed = Math.max(1, Date.now() - startTime);
        const velocity = deltaY / elapsed; // px/ms

        sheetEl.style.transition = '';
        if (overlayEl) {
            overlayEl.style.transition = '';
            overlayEl.style.opacity = '';
        }

        if (deltaY > 85 || (deltaY > 36 && velocity > 0.5)) {
            sheetEl.style.transform = '';
            onClose();
        } else {
            sheetEl.style.transform = '';
        }
        deltaY = 0;
    };

    zones.forEach(zone => {
        zone.addEventListener('touchstart', onTouchStart, { passive: true });
        zone.addEventListener('touchmove', onTouchMove, { passive: false });
        zone.addEventListener('touchend', onTouchEnd, { passive: true });
        zone.addEventListener('touchcancel', onTouchEnd, { passive: true });
    });
}
