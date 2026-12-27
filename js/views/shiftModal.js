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

const NALT_PRESETS = [
    { v: 40, l: 'לוד · 0:40' },
    { v: 60, l: 'בני ברק · 1:00' },
    { v: 90, l: 'רמת חובב · 1:30' },
    { v: 120, l: 'דימונה · 2:00' },
    { v: 270, l: 'חיפה · 4:30' }
];
const PRESET_NALT_MINUTES = NALT_PRESETS.map(p => p.v);

const CHEVRONS_UP_DOWN_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 15 12 20 17 15"/><polyline points="7 9 12 4 17 9"/></svg>`;

function getTodayYMD() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function buildNaltOptionsHtml(currentMins) {
    const mins = Number(currentMins) || 0;
    const presetOpts = NALT_PRESETS.map(p =>
        `<option value="${p.v}" ${mins === p.v ? 'selected' : ''}>${p.l}</option>`
    ).join('');
    return `${presetOpts}<option value="custom">הזנה ידנית</option>`;
}

function formatLiveNaltInput(raw) {
    const str = String(raw || '');
    if (/^\d:\d{0,2}$/.test(str)) return str;
    const digits = str.replace(/\D/g, '').slice(0, 4);
    if (digits.length <= 2) return digits;
    if (digits.length === 3) return `${digits.slice(0, 1)}:${digits.slice(1)}`;
    return `${digits.slice(0, 2)}:${digits.slice(2)}`;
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
    const isNaltStartCustom = naltStartMins > 0 && !PRESET_NALT_MINUTES.includes(naltStartMins);
    const isNaltEndCustom = naltEndMins > 0 && !PRESET_NALT_MINUTES.includes(naltEndMins);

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
                            <span class="collapsible-title-text">נל״ת, פרמיה והערות</span>
                        </span>
                        <span class="collapsible-meta">
                            <span class="collapsible-optional">אופציונלי</span>
                            <span class="icon icon-sm collapsible-chevron">${ICONS.chevronDown}</span>
                        </span>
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
                                    <div class="nalt-control-wrap" id="naltStartWrap">
                                        <select id="sfNaltStart" class="input nalt-select ${isNaltStartCustom ? 'hidden' : ''}">${buildNaltOptionsHtml(naltStartMins)}</select>
                                        <input type="text" id="sfNaltStartCustom" class="input num nalt-custom-input ${isNaltStartCustom ? '' : 'hidden'}" placeholder="00:00" inputmode="numeric" maxlength="5" autocomplete="off" value="${isNaltStartCustom ? formatMinutesToDisplay(naltStartMins) : ''}">
                                        <span class="nalt-arrows-icon ${naltStartMins > 0 ? 'hidden' : ''}" aria-hidden="true">${CHEVRONS_UP_DOWN_SVG}</span>
                                        <button type="button" class="nalt-clear-btn ${naltStartMins > 0 ? '' : 'hidden'}" id="btnClearNaltStart" aria-label="נקה נל״ת הלוך">${ICONS.x}</button>
                                    </div>
                                </div>
                                <div class="field">
                                    <label class="field-label" for="sfNaltEnd">נל״ת חזור</label>
                                    <div class="nalt-control-wrap" id="naltEndWrap">
                                        <select id="sfNaltEnd" class="input nalt-select ${isNaltEndCustom ? 'hidden' : ''}">${buildNaltOptionsHtml(naltEndMins)}</select>
                                        <input type="text" id="sfNaltEndCustom" class="input num nalt-custom-input ${isNaltEndCustom ? '' : 'hidden'}" placeholder="00:00" inputmode="numeric" maxlength="5" autocomplete="off" value="${isNaltEndCustom ? formatMinutesToDisplay(naltEndMins) : ''}">
                                        <span class="nalt-arrows-icon ${naltEndMins > 0 ? 'hidden' : ''}" aria-hidden="true">${CHEVRONS_UP_DOWN_SVG}</span>
                                        <button type="button" class="nalt-clear-btn ${naltEndMins > 0 ? '' : 'hidden'}" id="btnClearNaltEnd" aria-label="נקה נל״ת חזור">${ICONS.x}</button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Premium -->
                        <div class="optional-subblock">
                            <div class="optional-subhead">
                                <span class="detail-icon is-prem" style="width:24px; height:24px;"><span class="icon icon-xs">${ICONS.star}</span></span>
                                <span>פרמיה</span>
                            </div>
                            <div class="form-two-col">
                                <div class="field">
                                    <label class="field-label" for="sfPremStart">משעה</label>
                                    <div class="time-clear-wrap">
                                        <input type="time" id="sfPremStart" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.premStartTime) || '')}">
                                        <button type="button" class="nalt-clear-btn ${(shift && shift.premStartTime) ? '' : 'hidden'}" data-clear-time="sfPremStart" aria-label="נקה שעת התחלת פרמיה">${ICONS.x}</button>
                                    </div>
                                </div>
                                <div class="field">
                                    <label class="field-label" for="sfPremEnd">עד שעה</label>
                                    <div class="time-clear-wrap">
                                        <input type="time" id="sfPremEnd" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.premEndTime) || '')}">
                                        <button type="button" class="nalt-clear-btn ${(shift && shift.premEndTime) ? '' : 'hidden'}" data-clear-time="sfPremEnd" aria-label="נקה שעת סיום פרמיה">${ICONS.x}</button>
                                    </div>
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
                            <span class="collapsible-title-text">פרמיית הדרכה</span>
                        </span>
                        <span class="collapsible-meta">
                            <span class="collapsible-optional">אופציונלי</span>
                            <span class="icon icon-sm collapsible-chevron">${ICONS.chevronDown}</span>
                        </span>
                    </button>
                    <div class="collapsible-body">
                        <div class="form-two-col">
                            <div class="field">
                                <label class="field-label" for="sfInstStart">משעה</label>
                                <div class="time-clear-wrap">
                                    <input type="time" id="sfInstStart" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.instructorStartTime) || '')}">
                                    <button type="button" class="nalt-clear-btn ${(shift && shift.instructorStartTime) ? '' : 'hidden'}" data-clear-time="sfInstStart" aria-label="נקה שעת התחלת הדרכה">${ICONS.x}</button>
                                </div>
                            </div>
                            <div class="field">
                                <label class="field-label" for="sfInstEnd">עד שעה</label>
                                <div class="time-clear-wrap">
                                    <input type="time" id="sfInstEnd" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.instructorEndTime) || '')}">
                                    <button type="button" class="nalt-clear-btn ${(shift && shift.instructorEndTime) ? '' : 'hidden'}" data-clear-time="sfInstEnd" aria-label="נקה שעת סיום הדרכה">${ICONS.x}</button>
                                </div>
                            </div>
                        </div>
                        <div id="sfInstError" class="field-error"></div>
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
        if (customEl && !customEl.classList.contains('hidden')) {
            return parseInputToMinutes(customEl.value);
        }
        return (sel && sel.selectedIndex >= 0) ? (Number(sel.value) || 0) : 0;
    }

    function wireNaltField(wrapId, sel, customEl, initialMins) {
        const wrap = overlay.querySelector('#' + wrapId);
        if (!wrap || !sel || !customEl) return;
        const arrowsEl = wrap.querySelector('.nalt-arrows-icon');
        const clearBtn = wrap.querySelector('.nalt-clear-btn');

        // Keep select genuinely unselected (no blank option with checkmark on iOS)
        if (!PRESET_NALT_MINUTES.includes(Number(initialMins) || 0)) {
            sel.selectedIndex = -1;
        }

        const syncAffordance = () => {
            const isManual = !customEl.classList.contains('hidden');
            const hasVal = isManual || (sel.selectedIndex >= 0 && (Number(sel.value) || 0) > 0);
            if (arrowsEl) arrowsEl.classList.toggle('hidden', hasVal);
            if (clearBtn) clearBtn.classList.toggle('hidden', !hasVal);
        };

        const resetToSelect = () => {
            customEl.value = '';
            customEl.classList.add('hidden');
            sel.selectedIndex = -1;
            sel.classList.remove('hidden');
            syncAffordance();
        };

        sel.addEventListener('change', () => {
            if (sel.value === 'custom') {
                sel.classList.add('hidden');
                customEl.value = '';
                customEl.classList.remove('hidden');
                syncAffordance();
                customEl.focus();
            } else {
                customEl.classList.add('hidden');
                syncAffordance();
            }
        });

        customEl.addEventListener('input', () => {
            const formatted = formatLiveNaltInput(customEl.value);
            if (customEl.value !== formatted) {
                customEl.value = formatted;
            }
            syncAffordance();
        });

        customEl.addEventListener('blur', () => {
            if (customEl.classList.contains('hidden')) return;
            const raw = customEl.value.trim();
            if (!raw) {
                resetToSelect();
                return;
            }
            const mins = parseInputToMinutes(raw);
            if (mins <= 0) {
                resetToSelect();
                return;
            }
            customEl.value = formatMinutesToDisplay(mins);
            syncAffordance();
        });

        if (clearBtn) {
            clearBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                resetToSelect();
            });
        }

        syncAffordance();
    }
    wireNaltField('naltStartWrap', elNaltStart, elNaltStartCustom, naltStartMins);
    wireNaltField('naltEndWrap', elNaltEnd, elNaltEndCustom, naltEndMins);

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

    function syncTimeClearBtns() {
        overlay.querySelectorAll('[data-clear-time]').forEach(btn => {
            const target = overlay.querySelector('#' + btn.dataset.clearTime);
            btn.classList.toggle('hidden', !target || !target.value);
        });
    }

    function syncFullPremFromShift() {
        if (!elFullPrem.checked) return;
        const times = calculateFullPremTimes(elStart.value, elEnd.value);
        elPremStart.value = times.start;
        elPremEnd.value = times.end;
        syncTimeClearBtns();
    }

    elFullPrem.addEventListener('change', () => {
        if (elFullPrem.checked) {
            syncFullPremFromShift();
            const secOpt = overlay.querySelector('#secOptional');
            if (secOpt) secOpt.classList.add('is-open');
        } else {
            elPremStart.value = '';
            elPremEnd.value = '';
            syncTimeClearBtns();
        }
        runValidation(false);
    });

    [elStart, elEnd].forEach(el => {
        el.addEventListener('input', () => {
            syncFullPremFromShift();
            runValidation(false);
        });
    });

    [elPremStart, elPremEnd].forEach(el => {
        const onPremChange = () => {
            if (elFullPrem.checked) elFullPrem.checked = false;
            syncTimeClearBtns();
            runValidation(false);
        };
        el.addEventListener('input', onPremChange);
        el.addEventListener('change', onPremChange);
    });

    if (elInstStart && elInstEnd) {
        [elInstStart, elInstEnd].forEach(el => {
            const onInstChange = () => {
                syncTimeClearBtns();
                runValidation(false);
            };
            el.addEventListener('input', onInstChange);
            el.addEventListener('change', onInstChange);
        });
    }

    overlay.querySelectorAll('[data-clear-time]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const targetId = btn.dataset.clearTime;
            const target = overlay.querySelector('#' + targetId);
            if (!target) return;
            target.value = '';
            if ((targetId === 'sfPremStart' || targetId === 'sfPremEnd') && elFullPrem.checked) {
                elFullPrem.checked = false;
            }
            syncTimeClearBtns();
            runValidation(false);
        });
    });

    syncTimeClearBtns();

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
