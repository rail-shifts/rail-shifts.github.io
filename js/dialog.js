// Clean reusable modal dialog (Alert / Confirm) matching RailShift v2 tokens
import { escapeReportHtml } from './logic.js';
import { refreshStatusBarColor } from './theme.js';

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
            document.body.classList.remove('no-scroll');
            setTimeout(() => { overlay.remove(); refreshStatusBarColor(); }, 210);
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
