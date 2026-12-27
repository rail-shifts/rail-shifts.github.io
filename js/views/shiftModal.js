// RailShift v2 — Add / Edit Shift Bottom Sheet with Collapsible Optional Sections
import { ICONS } from '../icons.js';
import { playSound } from '../sound.js';
import { attachSheetSwipeToClose } from '../dialog.js';
import {
    calculateFullPremTimes,
    validateShiftInput,
    parseInputToMinutes,
    formatMinutesToDisplay,
    escapeReportHtml
} from '../logic.js';

const PRESET_NALT_MINUTES = [0, 40, 45, 60, 90, 120, 270];

function getTodayYMD() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function buildNaltOptionsHtml(currentMins) {
    const mins = Number(currentMins) || 0;
    const isCustom = mins > 0 && !PRESET_NALT_MINUTES.includes(mins);
    const presets = [
        { v: 0, l: 'ללא' },
        { v: 40, l: '0:40 (40 דק׳)' },
        { v: 45, l: '0:45 (45 דק׳)' },
        { v: 60, l: '1:00 (60 דק׳)' },
        { v: 90, l: '1:30 (90 דק׳)' },
        { v: 120, l: '2:00 (120 דק׳)' },
        { v: 270, l: '4:30 (270 דק׳)' }
    ];
    let html = presets.map(p => `<option value="${p.v}" ${!isCustom && mins === p.v ? 'selected' : ''}>${p.l}</option>`).join('');
    if (isCustom) {
        html += `<option value="custom_val" selected>${formatMinutesToDisplay(mins)} (${mins} דק׳)</option>`;
    }
    html += `<option value="custom">אחר...</option>`;
    return html;
}

let isShiftModalClosing = false;

export function openShiftModal({
    shift = null,
    prefillDate = '',
    isInstructor = false,
    onSave,
    onNotify
} = {}) {
    if (isShiftModalClosing) return;
    const existing = document.getElementById('shiftFormModal');
    if (existing) existing.remove();

    const isEdit = Boolean(shift);
    const dateVal = (shift && shift.date) ? shift.date : (prefillDate || getTodayYMD());
    const naltStartMins = shift ? (Number(shift.naltStartMinutes ?? (shift.naltStartHours ? shift.naltStartHours * 60 : 0)) || 0) : 0;
    const naltEndMins = shift ? (Number(shift.naltEndMinutes ?? (shift.naltEndHours ? shift.naltEndHours * 60 : 0)) || 0) : 0;

    const hasNalt = naltStartMins > 0 || naltEndMins > 0;
    const hasPrem = Boolean(shift && (shift.premStartTime || shift.premEndTime || shift.fullPrem));
    const hasInst = Boolean(shift && (shift.instructorStartTime || shift.instructorEndTime));
    const hasNotes = Boolean(shift && shift.notes && shift.notes.trim());
    const hasAnyOptional = hasNalt || hasPrem || hasNotes;

    const overlay = document.createElement('div');
    overlay.id = 'shiftFormModal';
    overlay.className = 'modal-backdrop';

    overlay.innerHTML = `
        <div class="sheet-panel shift-form-sheet" role="dialog" aria-modal="true" aria-labelledby="shiftModalTitle">
            <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
            <div class="modal-head">
                <h2 class="modal-head-title" id="shiftModalTitle">${isEdit ? 'עריכת משמרת' : 'הוספת משמרת'}</h2>
                <button type="button" class="icon-btn" id="btnCloseShiftModal" aria-label="סגירה" style="width:36px; height:36px;">
                    <span class="icon icon-md">${ICONS.x}</span>
                </button>
            </div>

            <form id="shiftModalForm" class="modal-body shift-form-body" novalidate>
                <!-- Core Fields (Always visible) -->
                <div class="form-card">
                    <div class="field">
                        <div class="field-label-row">
                            <label class="field-label" for="sfSiddur">סידור / רכבת</label>
                            <label class="full-prem-check">
                                <input type="checkbox" id="sfFullPrem" ${shift && shift.fullPrem ? 'checked' : ''}>
                                <span>פרמיה מלאה</span>
                            </label>
                        </div>
                        <input type="text" id="sfSiddur" class="input" placeholder="לדוגמה: 4422 דימונה - בני ברק" value="${escapeReportHtml((shift && shift.siddur) || '')}">
                    </div>

                    <div class="field">
                        <label class="field-label" for="sfDate">תאריך</label>
                        <input type="date" id="sfDate" class="input num" value="${escapeReportHtml(dateVal)}">
                    </div>

                    <div class="form-two-col">
                        <div class="field">
                            <label class="field-label" for="sfStart">שעת כניסה</label>
                            <input type="time" id="sfStart" class="input num" value="${escapeReportHtml((shift && shift.startTime) || '')}">
                        </div>
                        <div class="field">
                            <label class="field-label" for="sfEnd">שעת יציאה</label>
                            <input type="time" id="sfEnd" class="input num" value="${escapeReportHtml((shift && shift.endTime) || '')}">
                        </div>
                    </div>
                    <div id="sfShiftError" class="field-error"></div>
                </div>

                <!-- Unified Optional Section: NALT, Premium, Notes -->
                <div class="collapsible-card ${hasAnyOptional ? 'is-open' : ''}" id="secOptional">
                    <button type="button" class="collapsible-head" data-toggle-sec="secOptional">
                        <span class="collapsible-title">
                            <span class="detail-icon is-optional" style="width:28px; height:28px;"><span class="icon icon-sm">${ICONS.plus}</span></span>
                            <span class="collapsible-title-text">אופציונלי (נל״ת, פרמיה, הערות)</span>
                            <span class="collapsible-badge" id="badgeOptional"></span>
                        </span>
                        <span class="icon icon-sm collapsible-chevron">${ICONS.chevronDown}</span>
                    </button>
                    <div class="collapsible-body optional-group-body">
                        <!-- NALT -->
                        <div class="optional-subblock">
                            <div class="optional-subhead">
                                <span class="detail-icon is-nalt" style="width:24px; height:24px;"><span class="icon icon-xs">${ICONS.car}</span></span>
                                <span>נל״ת</span>
                            </div>
                            <div class="form-two-col">
                                <div class="field">
                                    <label class="field-label" for="sfNaltStart">נל״ת הלוך</label>
                                    <select id="sfNaltStart" class="input">${buildNaltOptionsHtml(naltStartMins)}</select>
                                    <input type="text" id="sfNaltStartCustom" class="input num hidden" placeholder="למשל 01:15" inputmode="numeric" value="${naltStartMins > 0 && !PRESET_NALT_MINUTES.includes(naltStartMins) ? formatMinutesToDisplay(naltStartMins) : ''}">
                                </div>
                                <div class="field">
                                    <label class="field-label" for="sfNaltEnd">נל״ת חזור</label>
                                    <select id="sfNaltEnd" class="input">${buildNaltOptionsHtml(naltEndMins)}</select>
                                    <input type="text" id="sfNaltEndCustom" class="input num hidden" placeholder="למשל 01:15" inputmode="numeric" value="${naltEndMins > 0 && !PRESET_NALT_MINUTES.includes(naltEndMins) ? formatMinutesToDisplay(naltEndMins) : ''}">
                                </div>
                            </div>
                        </div>

                        <!-- Premium -->
                        <div class="optional-subblock">
                            <div class="optional-subhead-row">
                                <div class="optional-subhead">
                                    <span class="detail-icon is-prem" style="width:24px; height:24px;"><span class="icon icon-xs">${ICONS.star}</span></span>
                                    <span>פרמיה</span>
                                </div>
                                <button type="button" class="auth-link-btn" id="btnClearPrem">נקה פרמיה</button>
                            </div>
                            <div class="form-two-col">
                                <div class="field">
                                    <label class="field-label" for="sfPremStart">משעה</label>
                                    <input type="time" id="sfPremStart" class="input num" value="${escapeReportHtml((shift && shift.premStartTime) || '')}">
                                </div>
                                <div class="field">
                                    <label class="field-label" for="sfPremEnd">עד שעה</label>
                                    <input type="time" id="sfPremEnd" class="input num" value="${escapeReportHtml((shift && shift.premEndTime) || '')}">
                                </div>
                            </div>
                            <div id="sfPremError" class="field-error"></div>
                        </div>

                        <!-- Notes -->
                        <div class="optional-subblock">
                            <div class="optional-subhead">
                                <span class="detail-icon is-muted" style="width:24px; height:24px;"><span class="icon icon-xs">${ICONS.messageSquare}</span></span>
                                <span>הערות</span>
                            </div>
                            <textarea id="sfNotes" class="input shift-notes-area" rows="3" placeholder="לדוגמה: עיכוב בגלל תקלה, החלפת משמרת...">${escapeReportHtml((shift && shift.notes) || '')}</textarea>
                        </div>
                    </div>
                </div>

                <!-- Separate Optional: Instructor Premium (Instructors & Owner only) -->
                ${isInstructor ? `
                <div class="collapsible-card ${hasInst ? 'is-open' : ''}" id="secInst">
                    <button type="button" class="collapsible-head" data-toggle-sec="secInst">
                        <span class="collapsible-title">
                            <span class="detail-icon is-inst" style="width:28px; height:28px;"><span class="icon icon-sm">${ICONS.graduationCap}</span></span>
                            <span class="collapsible-title-text">פרמיית הדרכה (אופציונלי)</span>
                            <span class="collapsible-badge" id="badgeInst"></span>
                        </span>
                        <span class="icon icon-sm collapsible-chevron">${ICONS.chevronDown}</span>
                    </button>
                    <div class="collapsible-body">
                        <div class="form-two-col">
                            <div class="field">
                                <label class="field-label" for="sfInstStart">משעה</label>
                                <input type="time" id="sfInstStart" class="input num" value="${escapeReportHtml((shift && shift.instructorStartTime) || '')}">
                            </div>
                            <div class="field">
                                <label class="field-label" for="sfInstEnd">עד שעה</label>
                                <input type="time" id="sfInstEnd" class="input num" value="${escapeReportHtml((shift && shift.instructorEndTime) || '')}">
                            </div>
                        </div>
                        <div class="form-sub-footer">
                            <div id="sfInstError" class="field-error"></div>
                            <button type="button" class="auth-link-btn" id="btnClearInst">נקה הדרכה</button>
                        </div>
                    </div>
                </div>
                ` : ''}
            </form>

            <div class="modal-foot shift-form-foot">
                <button type="submit" form="shiftModalForm" class="btn btn-primary" id="btnSaveShift">${isEdit ? 'שמור שינויים' : 'שמור משמרת'}</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        isShiftModalClosing = true;
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
            document.activeElement.blur();
        }
        overlay.classList.remove('open');
        overlay.classList.add('closing');
        document.body.classList.remove('no-scroll');
        setTimeout(() => {
            overlay.remove();
            isShiftModalClosing = false;
        }, 235);
    };

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    overlay.querySelector('#btnCloseShiftModal').addEventListener('click', close);
    attachSheetSwipeToClose(overlay.querySelector('.sheet-panel'), close, overlay);

    // Collapsible toggles
    overlay.querySelectorAll('[data-toggle-sec]').forEach(btn => {
        btn.addEventListener('click', () => {
            const card = overlay.querySelector('#' + btn.dataset.toggleSec);
            if (card) card.classList.toggle('is-open');
        });
    });

    const elStart = overlay.querySelector('#sfStart');
    const elEnd = overlay.querySelector('#sfEnd');
    const elFullPrem = overlay.querySelector('#sfFullPrem');
    const elPremStart = overlay.querySelector('#sfPremStart');
    const elPremEnd = overlay.querySelector('#sfPremEnd');
    const elInstStart = overlay.querySelector('#sfInstStart');
    const elInstEnd = overlay.querySelector('#sfInstEnd');
    const elNaltStart = overlay.querySelector('#sfNaltStart');
    const elNaltStartCustom = overlay.querySelector('#sfNaltStartCustom');
    const elNaltEnd = overlay.querySelector('#sfNaltEnd');
    const elNaltEndCustom = overlay.querySelector('#sfNaltEndCustom');
    const elNotes = overlay.querySelector('#sfNotes');

    function getNaltMinutes(sel, customEl) {
        if (!sel) return 0;
        if (sel.value === 'custom' || sel.value === 'custom_val') {
            return parseInputToMinutes(customEl ? customEl.value : '');
        }
        return Number(sel.value) || 0;
    }

    function wireNaltSelect(sel, customEl) {
        sel.addEventListener('change', () => {
            if (sel.value === 'custom') {
                customEl.classList.remove('hidden');
                customEl.focus();
            } else {
                customEl.classList.add('hidden');
            }
            updateBadges();
        });
        customEl.addEventListener('input', updateBadges);
    }
    wireNaltSelect(elNaltStart, elNaltStartCustom);
    wireNaltSelect(elNaltEnd, elNaltEndCustom);

    function updateBadges() {
        const ns = getNaltMinutes(elNaltStart, elNaltStartCustom);
        const ne = getNaltMinutes(elNaltEnd, elNaltEndCustom);
        const hasPremFilled = Boolean((elPremStart.value && elPremEnd.value) || elFullPrem.checked);
        const hasNotesFilled = Boolean(elNotes.value.trim());

        let optCount = 0;
        if ((ns + ne) > 0) optCount++;
        if (hasPremFilled) optCount++;
        if (hasNotesFilled) optCount++;

        const badgeOptional = overlay.querySelector('#badgeOptional');
        if (badgeOptional) badgeOptional.textContent = optCount > 0 ? `${optCount} מלא` : '';

        const badgeInst = overlay.querySelector('#badgeInst');
        if (badgeInst && elInstStart && elInstEnd) {
            badgeInst.textContent = (elInstStart.value && elInstEnd.value)
                ? `${elInstStart.value}–${elInstEnd.value}`
                : '';
        }
    }

    function runValidation(showAll = false) {
        const res = validateShiftInput({
            shiftStart: elStart.value,
            shiftEnd: elEnd.value,
            premStart: elPremStart.value,
            premEnd: elPremEnd.value,
            instructorStart: elInstStart ? elInstStart.value : '',
            instructorEnd: elInstEnd ? elInstEnd.value : ''
        });

        const showShiftErr = showAll || Boolean(elStart.value || elEnd.value);
        overlay.querySelector('#sfShiftError').textContent = showShiftErr ? res.shiftError : '';
        elStart.classList.toggle('input-error', showShiftErr && res.startInvalid);
        elEnd.classList.toggle('input-error', showShiftErr && res.endInvalid);

        overlay.querySelector('#sfPremError').textContent = res.premError;
        elPremStart.classList.toggle('input-error', res.premStartInvalid);
        elPremEnd.classList.toggle('input-error', res.premEndInvalid);

        if (elInstStart && elInstEnd) {
            const instErrEl = overlay.querySelector('#sfInstError');
            if (instErrEl) instErrEl.textContent = res.instructorError;
            elInstStart.classList.toggle('input-error', res.instructorStartInvalid);
            elInstEnd.classList.toggle('input-error', res.instructorEndInvalid);
        }

        return res;
    }

    function syncFullPremFromShift() {
        if (!elFullPrem.checked) return;
        const times = calculateFullPremTimes(elStart.value, elEnd.value);
        elPremStart.value = times.start;
        elPremEnd.value = times.end;
    }

    elFullPrem.addEventListener('change', () => {
        if (elFullPrem.checked) {
            syncFullPremFromShift();
            const secOpt = overlay.querySelector('#secOptional');
            if (secOpt) secOpt.classList.add('is-open');
        } else {
            elPremStart.value = '';
            elPremEnd.value = '';
        }
        updateBadges();
        runValidation(false);
    });

    [elStart, elEnd].forEach(el => {
        el.addEventListener('input', () => {
            syncFullPremFromShift();
            updateBadges();
            runValidation(false);
        });
    });

    [elPremStart, elPremEnd].forEach(el => {
        el.addEventListener('input', () => {
            if (elFullPrem.checked) elFullPrem.checked = false;
            updateBadges();
            runValidation(false);
        });
    });

    overlay.querySelector('#btnClearPrem').addEventListener('click', () => {
        elFullPrem.checked = false;
        elPremStart.value = '';
        elPremEnd.value = '';
        updateBadges();
        runValidation(false);
    });

    if (elInstStart && elInstEnd) {
        [elInstStart, elInstEnd].forEach(el => {
            el.addEventListener('input', () => {
                updateBadges();
                runValidation(false);
            });
        });
        overlay.querySelector('#btnClearInst').addEventListener('click', () => {
            elInstStart.value = '';
            elInstEnd.value = '';
            updateBadges();
            runValidation(false);
        });
    }

    elNotes.addEventListener('input', updateBadges);
    updateBadges();

    overlay.querySelector('#shiftModalForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = runValidation(true);
        if (!res.valid) {
            if (res.premStartInvalid || res.premEndInvalid) {
                const secOpt = overlay.querySelector('#secOptional');
                if (secOpt) secOpt.classList.add('is-open');
            }
            if ((res.instructorStartInvalid || res.instructorEndInvalid) && overlay.querySelector('#secInst')) {
                overlay.querySelector('#secInst').classList.add('is-open');
            }
            if (typeof onNotify === 'function') onNotify('יש לתקן את השדות המסומנים באדום');
            return;
        }

        const startVal = elStart.value || null;
        const endVal = elEnd.value || null;
        const fullPremVal = elFullPrem.checked;
        let premStartVal = elPremStart.value || '';
        let premEndVal = elPremEnd.value || '';

        if (fullPremVal && startVal && startVal !== endVal) {
            const times = calculateFullPremTimes(startVal, endVal);
            premStartVal = times.start;
            premEndVal = times.end;
        }

        const savedDate = overlay.querySelector('#sfDate').value || getTodayYMD();
        let nextStartTimestamp = shift ? shift.startTimestamp : undefined;
        if (shift && shift.startTimestamp && startVal && (startVal !== shift.startTime || savedDate !== shift.date)) {
            const [yy, mm, dd] = savedDate.split('-').map(Number);
            const [hh, mi] = startVal.split(':').map(Number);
            if (yy && mm && dd && !Number.isNaN(hh) && !Number.isNaN(mi)) {
                nextStartTimestamp = new Date(yy, mm - 1, dd, hh, mi, 0).getTime();
            }
        }

        const savedObj = {
            ...(shift || {}),
            ...(nextStartTimestamp !== undefined ? { startTimestamp: nextStartTimestamp } : {}),
            id: shift ? shift.id : ('shift_' + Date.now()),
            siddur: overlay.querySelector('#sfSiddur').value.trim(),
            date: savedDate,
            startTime: startVal,
            endTime: endVal,
            naltStartMinutes: getNaltMinutes(elNaltStart, elNaltStartCustom),
            naltEndMinutes: getNaltMinutes(elNaltEnd, elNaltEndCustom),
            fullPrem: fullPremVal,
            premStartTime: premStartVal,
            premEndTime: premEndVal,
            instructorStartTime: isInstructor && elInstStart ? (elInstStart.value || '') : (shift ? (shift.instructorStartTime || '') : ''),
            instructorEndTime: isInstructor && elInstEnd ? (elInstEnd.value || '') : (shift ? (shift.instructorEndTime || '') : ''),
            notes: elNotes.value.trim()
        };

        close();
        playSound('success');
        if (typeof onSave === 'function') {
            await onSave(savedObj, !isEdit);
        }
        if (typeof onNotify === 'function') {
            onNotify(isEdit ? 'המשמרת עודכנה' : 'המשמרת נשמרה בהצלחה');
        }
    });

    requestAnimationFrame(() => overlay.classList.add('open'));
}
