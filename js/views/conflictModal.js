// Smart Sync Conflict Resolution Modal
// Handles both:
//  - Per-shift conflicts (same date/ID with differing times/details) -> side-by-side comparison
//  - Count/set differences (different number of shifts in cloud vs local) -> clear summary & merge/keep choice
import { formatDateDMY, escapeReportHtml } from '../logic.js';

function summarizeShift(shift) {
    const date = formatDateDMY(shift.date);
    const hours = (shift.startTime || '--:--') + ' - ' + (shift.endTime || 'פעילה');
    const siddur = shift.siddur ? shift.siddur : 'ללא סידור';
    return { date, hours, siddur };
}

export function resolveSyncConflictsUI(analysis, cloudShifts, localShifts) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'modal-backdrop center-modal';
        document.body.appendChild(overlay);
        document.body.classList.add('no-scroll');

        const finish = (resultShifts, shouldUpdateCloud) => {
            overlay.classList.remove('open');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.remove(), 220);
            resolve({ finalShifts: resultShifts, shouldUpdateCloud });
        };

        // Case A: Specific shift-level conflicts (resolve one by one)
        if (analysis.type === 'shift_conflicts') {
            const resolvedShifts = [...analysis.common, ...analysis.onlyCloud, ...analysis.onlyLocal];
            let idx = 0;

            const renderConflictStep = () => {
                const pair = analysis.conflicts[idx];
                const l = summarizeShift(pair.local);
                const c = summarizeShift(pair.cloud);
                const stepText = analysis.conflicts.length > 1
                    ? `התנגשות ${idx + 1} מתוך ${analysis.conflicts.length}`
                    : 'נמצאה משמרת עם נתונים שונים';

                overlay.innerHTML = `
                    <div class="dialog-card" role="dialog" aria-modal="true">
                        <div class="modal-head">
                            <h2 class="modal-head-title">${stepText}</h2>
                        </div>
                        <div class="modal-body">
                            <p class="conflict-intro">בתאריך <strong class="num">${escapeReportHtml(l.date)}</strong> קיימים פרטים שונים במכשיר ובענן. איזו גרסה לשמור?</p>
                            <div class="conflict-compare-grid">
                                <button type="button" class="conflict-option-card" id="btnPickLocal">
                                    <span class="conflict-option-tag">במכשיר (מקומי)</span>
                                    <span class="conflict-option-main num">${escapeReportHtml(l.hours)}</span>
                                    <span class="conflict-option-sub">${escapeReportHtml(l.siddur)}</span>
                                </button>
                                <button type="button" class="conflict-option-card" id="btnPickCloud">
                                    <span class="conflict-option-tag">בענן (בחשבון)</span>
                                    <span class="conflict-option-main num">${escapeReportHtml(c.hours)}</span>
                                    <span class="conflict-option-sub">${escapeReportHtml(c.siddur)}</span>
                                </button>
                            </div>
                            <div class="conflict-actions">
                                <button type="button" class="btn btn-secondary btn-sm" id="btnPickBoth" style="width:100%;">שמור את שתיהן</button>
                            </div>
                        </div>
                    </div>
                `;

                const next = (picked) => {
                    resolvedShifts.push(...picked);
                    idx++;
                    if (idx < analysis.conflicts.length) {
                        renderConflictStep();
                    } else {
                        finish(resolvedShifts, true);
                    }
                };

                overlay.querySelector('#btnPickLocal').addEventListener('click', () => next([pair.local]));
                overlay.querySelector('#btnPickCloud').addEventListener('click', () => next([pair.cloud]));
                overlay.querySelector('#btnPickBoth').addEventListener('click', () => next([pair.cloud, pair.local]));
            };

            renderConflictStep();
            requestAnimationFrame(() => overlay.classList.add('open'));
            return;
        }

        // Case B: Different count of shifts (cloud vs local / local_only)
        const cloudCount = cloudShifts.length;
        const localCount = localShifts.length;
        const mergedAll = [...analysis.common, ...analysis.onlyCloud, ...analysis.onlyLocal];
        const lastCloud = cloudShifts[0] ? summarizeShift(cloudShifts[0]) : null;
        const lastLocal = localShifts[0] ? summarizeShift(localShifts[0]) : null;

        const isLocalOnly = analysis.type === 'local_only';
        const intro = isLocalOnly
            ? `נמצאו ${localCount} משמרות שמורות במכשיר זה ואין עדיין משמרות בענן. האם לגבות אותן לחשבון שלך?`
            : `יש הבדל במספר המשמרות בין המכשיר לענן. בחר כיצד להמשיך:`;

        overlay.innerHTML = `
            <div class="dialog-card" role="dialog" aria-modal="true">
                <div class="modal-head">
                    <h2 class="modal-head-title">${isLocalOnly ? 'גיבוי משמרות לענן' : 'סנכרון נתונים'}</h2>
                </div>
                <div class="modal-body">
                    <p class="conflict-intro">${intro}</p>
                    <div class="conflict-compare-grid">
                        <div class="conflict-option-card">
                            <span class="conflict-option-tag">במכשיר</span>
                            <span class="conflict-option-main">${localCount} משמרות</span>
                            <span class="conflict-option-sub">${lastLocal ? `אחרונה: ${escapeReportHtml(lastLocal.date)}` : 'ללא משמרות'}</span>
                        </div>
                        <div class="conflict-option-card">
                            <span class="conflict-option-tag">בענן</span>
                            <span class="conflict-option-main">${cloudCount} משמרות</span>
                            <span class="conflict-option-sub">${lastCloud ? `אחרונה: ${escapeReportHtml(lastCloud.date)}` : 'ללא משמרות'}</span>
                        </div>
                    </div>
                    <div class="conflict-actions">
                        ${!isLocalOnly ? `<button type="button" class="btn btn-primary" id="btnMergeAll">אחד את כולן (${mergedAll.length} משמרות)</button>` : `<button type="button" class="btn btn-primary" id="btnKeepLocal">גבה לענן (${localCount} משמרות)</button>`}
                        ${cloudCount > 0 ? `<button type="button" class="btn btn-secondary" id="btnKeepCloud">השתמש רק בענן (${cloudCount})</button>` : ''}
                        ${!isLocalOnly ? `<button type="button" class="btn btn-ghost" id="btnKeepLocal">השתמש רק במכשיר (${localCount})</button>` : `<button type="button" class="btn btn-ghost" id="btnSkipLocal">התחל מחשבון ריק</button>`}
                    </div>
                </div>
            </div>
        `;

        const mergeBtn = overlay.querySelector('#btnMergeAll');
        const cloudBtn = overlay.querySelector('#btnKeepCloud');
        const localBtn = overlay.querySelector('#btnKeepLocal');
        const skipBtn = overlay.querySelector('#btnSkipLocal');

        if (mergeBtn) mergeBtn.addEventListener('click', () => finish(mergedAll, true));
        if (cloudBtn) cloudBtn.addEventListener('click', () => finish([...cloudShifts], false));
        if (localBtn) localBtn.addEventListener('click', () => finish([...localShifts], true));
        if (skipBtn) skipBtn.addEventListener('click', () => finish([], false));

        requestAnimationFrame(() => overlay.classList.add('open'));
    });
}
