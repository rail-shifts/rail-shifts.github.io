// RailShift v2 — Static-Height Add / Edit Shift Bottom Sheet
// Features: Top switcher (Shift Details <-> Crew & Train with dynamic directions)
// + Single-row optional tiles (Notes [default open], NALT, Premium, Instructor [if eligible])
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
const MAX_TRIP_DIRECTIONS = 3;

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

function createEmptyTrip() {
    return { driver: '', helper: '', length: '', weight: '', cars: '' };
}

function isTripNonEmpty(t) {
    if (!t) return false;
    return Boolean(
        String(t.driver || '').trim() ||
        String(t.helper || '').trim() ||
        String(t.length || '').trim() ||
        String(t.weight || '').trim() ||
        String(t.cars || '').trim()
    );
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

    const trips = (shift && Array.isArray(shift.trips) && shift.trips.length > 0)
        ? shift.trips.slice(0, MAX_TRIP_DIRECTIONS).map(t => ({
            driver: String(t.driver || ''),
            helper: String(t.helper || ''),
            length: String(t.length || ''),
            weight: String(t.weight || ''),
            cars: String(t.cars || '')
        }))
        : [createEmptyTrip()];

    let activeCoreTab = 'shift'; // 'shift' | 'crew'
    let activeOptTab = 'notes';  // 'notes' (default open) | 'nalt' | 'prem' | 'inst'
    let activeTripIdx = 0;

    const overlay = document.createElement('div');
    overlay.id = 'shiftFormModal';
    overlay.className = 'modal-backdrop';

    overlay.innerHTML = `
        <div class="sheet-panel shift-form-sheet" role="dialog" aria-modal="true" aria-labelledby="shiftModalTitle">
            <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
            <div class="modal-head shift-modal-head">
                <h2 class="modal-head-title" id="shiftModalTitle">${isEdit ? 'עריכת משמרת' : 'הוספת משמרת'}</h2>
                <button type="button" class="icon-btn" id="btnCloseShiftModal" aria-label="סגירה" style="width:34px; height:34px;">
                    <span class="icon icon-md">${ICONS.x}</span>
                </button>
            </div>

            <form id="shiftModalForm" class="modal-body shift-form-body" novalidate>
                <!-- Top Core Switcher: Shift Details <-> Crew & Train -->
                <div class="shift-core-seg" role="tablist" aria-label="פרטי המשמרת">
                    <button type="button" class="shift-core-seg-btn active" data-core-tab="shift" role="tab" aria-selected="true">
                        <span class="icon icon-xs">${ICONS.clock}</span>
                        <span>פרטי משמרת</span>
                    </button>
                    <button type="button" class="shift-core-seg-btn" data-core-tab="crew" role="tab" aria-selected="false">
                        <span class="icon icon-xs">${ICONS.train}</span>
                        <span>צוות ורכבת</span>
                        <span class="shift-seg-divider" aria-hidden="true"></span>
                        <span class="shift-seg-opt">אופציונלי</span>
                        <span class="shift-inline-dot hidden" id="dotCoreCrew" aria-hidden="true"></span>
                    </button>
                </div>

                <!-- Core Pane 1: Shift Details -->
                <div class="form-card shift-core-card" id="corePaneShift">
                    <div class="field">
                        <div class="field-label-row">
                            <label class="field-label" for="sfSiddur">סידור / רכבת</label>
                            <label class="full-prem-pill ${shift && shift.fullPrem ? 'is-checked' : ''}" id="lblFullPrem">
                                <input type="checkbox" id="sfFullPrem" class="full-prem-native" ${shift && shift.fullPrem ? 'checked' : ''}>
                                <span class="full-prem-pill-ico">${ICONS.star}</span>
                                <span>פרמיה מלאה</span>
                            </label>
                        </div>
                        <div class="text-clear-wrap">
                            <input type="text" id="sfSiddur" class="input text-clear-input" value="${escapeReportHtml((shift && shift.siddur) || '')}">
                            <button type="button" class="nalt-clear-btn ${(shift && shift.siddur) ? '' : 'hidden'}" data-clear-text="sfSiddur" aria-label="נקה סידור">${ICONS.x}</button>
                        </div>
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

                <!-- Core Pane 2: Crew & Train (Dynamic Directions 1..4) -->
                <div class="form-card shift-core-card hidden" id="corePaneCrew">
                    <div class="trip-dir-bar" id="tripDirBar"></div>

                    <div class="form-two-col">
                        <div class="field">
                            <label class="field-label" for="sfTripDriver">שם הנהג</label>
                            <div class="text-clear-wrap">
                                <input type="text" id="sfTripDriver" class="input text-clear-input">
                                <button type="button" class="nalt-clear-btn hidden" data-clear-trip="driver" aria-label="נקה שם נהג">${ICONS.x}</button>
                            </div>
                        </div>
                        <div class="field">
                            <label class="field-label" for="sfTripHelper">שם העוזר</label>
                            <div class="text-clear-wrap">
                                <input type="text" id="sfTripHelper" class="input text-clear-input">
                                <button type="button" class="nalt-clear-btn hidden" data-clear-trip="helper" aria-label="נקה שם עוזר">${ICONS.x}</button>
                            </div>
                        </div>
                    </div>

                    <div class="trip-specs-row">
                        <div class="field">
                            <label class="field-label" for="sfTripLen">אורך (מטר)</label>
                            <input type="text" id="sfTripLen" class="input num trip-spec-input" inputmode="numeric">
                        </div>
                        <div class="field">
                            <label class="field-label" for="sfTripWeight">משקל (טון)</label>
                            <input type="text" id="sfTripWeight" class="input num trip-spec-input" inputmode="numeric">
                        </div>
                        <div class="field">
                            <label class="field-label" for="sfTripCars">קרונות</label>
                            <input type="text" id="sfTripCars" class="input num trip-spec-input" inputmode="numeric">
                        </div>
                    </div>
                </div>

                <!-- Optional Extras Single-Row Tiles: Notes (default open), NALT, Premium, (Instructor) -->
                <div class="shift-opt-section">
                    <div class="shift-opt-tiles">
                        <button type="button" class="shift-opt-tile is-notes active" data-opt-tab="notes">
                            <span class="shift-tile-dot hidden" data-opt-dot="notes"></span>
                            <span class="shift-tile-ico"><span class="icon icon-sm">${ICONS.messageSquare}</span></span>
                            <span class="shift-tile-lbl">הערות</span>
                        </button>
                        <button type="button" class="shift-opt-tile is-nalt" data-opt-tab="nalt">
                            <span class="shift-tile-dot hidden" data-opt-dot="nalt"></span>
                            <span class="shift-tile-ico"><span class="icon icon-sm">${ICONS.car}</span></span>
                            <span class="shift-tile-lbl">נל״ת</span>
                        </button>
                        <button type="button" class="shift-opt-tile is-prem" data-opt-tab="prem">
                            <span class="shift-tile-dot hidden" data-opt-dot="prem"></span>
                            <span class="shift-tile-ico"><span class="icon icon-sm">${ICONS.star}</span></span>
                            <span class="shift-tile-lbl">פרמיה</span>
                        </button>
                        ${isInstructor ? `
                        <button type="button" class="shift-opt-tile is-inst" data-opt-tab="inst">
                            <span class="shift-tile-dot hidden" data-opt-dot="inst"></span>
                            <span class="shift-tile-ico"><span class="icon icon-sm">${ICONS.graduationCap}</span></span>
                            <span class="shift-tile-lbl">הדרכה</span>
                        </button>
                        ` : ''}
                    </div>
                </div>

                <!-- Optional Panel: Notes (Default Open) -->
                <div class="shift-opt-panel" data-opt-panel="notes">
                    <div class="text-clear-wrap is-textarea">
                        <textarea id="sfNotes" class="input shift-notes-area text-clear-input" rows="2">${escapeReportHtml((shift && shift.notes) || '')}</textarea>
                        <button type="button" class="nalt-clear-btn is-textarea-clear ${(shift && shift.notes && shift.notes.trim()) ? '' : 'hidden'}" data-clear-text="sfNotes" aria-label="נקה הערות">${ICONS.x}</button>
                    </div>
                </div>

                <!-- Optional Panel: NALT -->
                <div class="shift-opt-panel hidden" data-opt-panel="nalt">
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

                <!-- Optional Panel: Premium -->
                <div class="shift-opt-panel hidden" data-opt-panel="prem">
                    <div class="form-two-col">
                        <div class="field">
                            <label class="field-label" for="sfPremStart">פרמיה משעה</label>
                            <div class="time-clear-wrap">
                                <input type="time" id="sfPremStart" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.premStartTime) || '')}">
                                <button type="button" class="nalt-clear-btn ${(shift && shift.premStartTime) ? '' : 'hidden'}" data-clear-time="sfPremStart" aria-label="נקה שעת התחלת פרמיה">${ICONS.x}</button>
                            </div>
                        </div>
                        <div class="field">
                            <label class="field-label" for="sfPremEnd">פרמיה עד שעה</label>
                            <div class="time-clear-wrap">
                                <input type="time" id="sfPremEnd" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.premEndTime) || '')}">
                                <button type="button" class="nalt-clear-btn ${(shift && shift.premEndTime) ? '' : 'hidden'}" data-clear-time="sfPremEnd" aria-label="נקה שעת סיום פרמיה">${ICONS.x}</button>
                            </div>
                        </div>
                    </div>
                    <div id="sfPremError" class="field-error"></div>
                </div>

                <!-- Optional Panel: Instructor (Instructors & Owner only) -->
                ${isInstructor ? `
                <div class="shift-opt-panel hidden" data-opt-panel="inst">
                    <div class="form-two-col">
                        <div class="field">
                            <label class="field-label" for="sfInstStart">הדרכה משעה</label>
                            <div class="time-clear-wrap">
                                <input type="time" id="sfInstStart" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.instructorStartTime) || '')}">
                                <button type="button" class="nalt-clear-btn ${(shift && shift.instructorStartTime) ? '' : 'hidden'}" data-clear-time="sfInstStart" aria-label="נקה שעת התחלת הדרכה">${ICONS.x}</button>
                            </div>
                        </div>
                        <div class="field">
                            <label class="field-label" for="sfInstEnd">הדרכה עד שעה</label>
                            <div class="time-clear-wrap">
                                <input type="time" id="sfInstEnd" class="input num time-clear-input" value="${escapeReportHtml((shift && shift.instructorEndTime) || '')}">
                                <button type="button" class="nalt-clear-btn ${(shift && shift.instructorEndTime) ? '' : 'hidden'}" data-clear-time="sfInstEnd" aria-label="נקה שעת סיום הדרכה">${ICONS.x}</button>
                            </div>
                        </div>
                    </div>
                    <div id="sfInstError" class="field-error"></div>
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

    const elSiddur = overlay.querySelector('#sfSiddur');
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

    const elTripDirBar = overlay.querySelector('#tripDirBar');
    const elTripDriver = overlay.querySelector('#sfTripDriver');
    const elTripHelper = overlay.querySelector('#sfTripHelper');
    const elTripLen = overlay.querySelector('#sfTripLen');
    const elTripWeight = overlay.querySelector('#sfTripWeight');
    const elTripCars = overlay.querySelector('#sfTripCars');
    const elDotCoreCrew = overlay.querySelector('#dotCoreCrew');

    function getNaltMinutes(sel, customEl) {
        if (customEl && !customEl.classList.contains('hidden')) {
            return parseInputToMinutes(customEl.value);
        }
        return (sel && sel.selectedIndex >= 0) ? (Number(sel.value) || 0) : 0;
    }

    function syncIndicators() {
        const hasNalt = getNaltMinutes(elNaltStart, elNaltStartCustom) > 0 || getNaltMinutes(elNaltEnd, elNaltEndCustom) > 0;
        const hasPrem = Boolean(elPremStart.value || elPremEnd.value || elFullPrem.checked);
        const hasInst = Boolean(elInstStart && elInstEnd && (elInstStart.value || elInstEnd.value));
        const hasNotes = Boolean(elNotes.value.trim());
        const hasCrew = trips.some(isTripNonEmpty);

        const setDot = (key, show) => {
            const dot = overlay.querySelector(`[data-opt-dot="${key}"]`);
            if (dot) dot.classList.toggle('hidden', !show);
        };
        setDot('nalt', hasNalt);
        setDot('prem', hasPrem);
        setDot('inst', hasInst);
        setDot('notes', hasNotes);
        if (elDotCoreCrew) elDotCoreCrew.classList.toggle('hidden', !hasCrew);
    }

    function syncTextClearBtns() {
        overlay.querySelectorAll('[data-clear-text]').forEach(btn => {
            const target = overlay.querySelector('#' + btn.dataset.clearText);
            btn.classList.toggle('hidden', !target || !target.value.length);
        });
        const cur = trips[activeTripIdx] || trips[0];
        const drvBtn = overlay.querySelector('[data-clear-trip="driver"]');
        const hlpBtn = overlay.querySelector('[data-clear-trip="helper"]');
        if (drvBtn) drvBtn.classList.toggle('hidden', !cur.driver);
        if (hlpBtn) hlpBtn.classList.toggle('hidden', !cur.helper);
    }

    // Core tab switching (Shift Details <-> Crew & Train)
    function setCoreTab(tab) {
        activeCoreTab = tab;
        overlay.querySelectorAll('[data-core-tab]').forEach(btn => {
            const isAct = btn.dataset.coreTab === tab;
            btn.classList.toggle('active', isAct);
            btn.setAttribute('aria-selected', String(isAct));
        });
        overlay.querySelector('#corePaneShift').classList.toggle('hidden', tab !== 'shift');
        overlay.querySelector('#corePaneCrew').classList.toggle('hidden', tab !== 'crew');
    }

    overlay.querySelectorAll('[data-core-tab]').forEach(btn => {
        btn.addEventListener('click', () => setCoreTab(btn.dataset.coreTab));
    });

    // Optional tile switching (always 1 panel active -> zero height jumps!)
    function setOptTab(tab) {
        if (!tab || tab === activeOptTab) return;
        activeOptTab = tab;
        overlay.querySelectorAll('[data-opt-tab]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.optTab === tab);
        });
        overlay.querySelectorAll('[data-opt-panel]').forEach(panel => {
            panel.classList.toggle('hidden', panel.dataset.optPanel !== tab);
        });
    }

    overlay.querySelectorAll('[data-opt-tab]').forEach(btn => {
        btn.addEventListener('click', () => setOptTab(btn.dataset.optTab));
    });

    // Dynamic Trips (Crew & Train) rendering and binding
    function renderTripBar() {
        const cur = trips[activeTripIdx] || trips[0];
        const tabsHtml = trips.map((t, idx) => `
            <button type="button" class="trip-dir-tab ${idx === activeTripIdx ? 'active' : ''}" data-trip-idx="${idx}">
                <span>כיוון ${idx + 1}</span>
                ${isTripNonEmpty(t) ? '<span class="trip-dir-dot" aria-hidden="true"></span>' : ''}
            </button>
        `).join('');

        const canRemove = trips.length > 1;
        const canAdd = trips.length < MAX_TRIP_DIRECTIONS;
        const stepperHtml = `
            <div class="trip-dir-stepper" role="group" aria-label="ניהול כיוונים">
                <button type="button" class="trip-stepper-btn is-remove" id="btnDelTripDir" aria-label="מחק כיוון" ${canRemove ? '' : 'disabled'}>−</button>
                <button type="button" class="trip-stepper-btn is-add" id="btnAddTripDir" aria-label="הוסף כיוון" ${canAdd ? '' : 'disabled'}>+</button>
            </div>
        `;

        const sideHtml = isTripNonEmpty(cur)
            ? `<span class="trip-dir-actions"><button type="button" class="trip-dir-clear" id="btnClearTripDir">נקה</button></span>`
            : '';

        elTripDirBar.innerHTML = `${tabsHtml}${stepperHtml}${sideHtml}`;

        elTripDirBar.querySelectorAll('[data-trip-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                activeTripIdx = Number(btn.dataset.tripIdx);
                syncTripInputs();
                renderTripBar();
            });
        });

        const addBtn = elTripDirBar.querySelector('#btnAddTripDir');
        if (addBtn) {
            addBtn.addEventListener('click', () => {
                if (trips.length >= MAX_TRIP_DIRECTIONS) return;
                trips.push(createEmptyTrip());
                activeTripIdx = trips.length - 1;
                syncTripInputs();
                renderTripBar();
                syncIndicators();
            });
        }

        const clearDirBtn = elTripDirBar.querySelector('#btnClearTripDir');
        if (clearDirBtn) {
            clearDirBtn.addEventListener('click', () => {
                trips[activeTripIdx] = createEmptyTrip();
                syncTripInputs();
                renderTripBar();
                syncIndicators();
            });
        }

        const delBtn = elTripDirBar.querySelector('#btnDelTripDir');
        if (delBtn) {
            delBtn.addEventListener('click', () => {
                if (trips.length <= 1) return;
                trips.splice(activeTripIdx, 1);
                activeTripIdx = Math.max(0, activeTripIdx - 1);
                syncTripInputs();
                renderTripBar();
                syncIndicators();
            });
        }
    }

    function syncTripInputs() {
        const cur = trips[activeTripIdx] || trips[0];
        elTripDriver.value = cur.driver || '';
        elTripHelper.value = cur.helper || '';
        elTripLen.value = cur.length || '';
        elTripWeight.value = cur.weight || '';
        elTripCars.value = cur.cars || '';
        syncTextClearBtns();
    }

    const bindTripField = (el, key) => {
        el.addEventListener('input', () => {
            trips[activeTripIdx][key] = el.value;
            renderTripBar();
            syncTextClearBtns();
            syncIndicators();
        });
    };
    bindTripField(elTripDriver, 'driver');
    bindTripField(elTripHelper, 'helper');
    bindTripField(elTripLen, 'length');
    bindTripField(elTripWeight, 'weight');
    bindTripField(elTripCars, 'cars');

    overlay.querySelectorAll('[data-clear-trip]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const key = btn.dataset.clearTrip;
            trips[activeTripIdx][key] = '';
            syncTripInputs();
            renderTripBar();
            syncIndicators();
        });
    });

    overlay.querySelectorAll('[data-clear-text]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const target = overlay.querySelector('#' + btn.dataset.clearText);
            if (!target) return;
            target.value = '';
            syncTextClearBtns();
            syncIndicators();
        });
    });

    elSiddur.addEventListener('input', syncTextClearBtns);

    syncTripInputs();
    renderTripBar();

    // NALT controls (Preset select + in-place manual HH:MM entry)
    function wireNaltField(wrapId, sel, customEl, initialMins) {
        const wrap = overlay.querySelector('#' + wrapId);
        if (!wrap || !sel || !customEl) return;
        const arrowsEl = wrap.querySelector('.nalt-arrows-icon');
        const clearBtn = wrap.querySelector('.nalt-clear-btn');

        if (!PRESET_NALT_MINUTES.includes(Number(initialMins) || 0)) {
            sel.selectedIndex = -1;
        }

        const syncAffordance = () => {
            const isManual = !customEl.classList.contains('hidden');
            const hasVal = isManual || (sel.selectedIndex >= 0 && (Number(sel.value) || 0) > 0);
            if (arrowsEl) arrowsEl.classList.toggle('hidden', hasVal);
            if (clearBtn) clearBtn.classList.toggle('hidden', !hasVal);
            syncIndicators();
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

    const elFullPremPill = overlay.querySelector('#lblFullPrem');
    function syncFullPremPillState() {
        if (elFullPremPill) elFullPremPill.classList.toggle('is-checked', elFullPrem.checked);
    }

    function syncFullPremFromShift() {
        syncFullPremPillState();
        if (!elFullPrem.checked) return;
        const times = calculateFullPremTimes(elStart.value, elEnd.value);
        elPremStart.value = times.start;
        elPremEnd.value = times.end;
        syncTimeClearBtns();
        syncIndicators();
    }

    elFullPrem.addEventListener('change', () => {
        syncFullPremPillState();
        if (elFullPrem.checked) {
            syncFullPremFromShift();
            setOptTab('prem');
        } else {
            elPremStart.value = '';
            elPremEnd.value = '';
            syncTimeClearBtns();
            syncIndicators();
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
            if (elFullPrem.checked) {
                elFullPrem.checked = false;
                syncFullPremPillState();
            }
            syncTimeClearBtns();
            syncIndicators();
            runValidation(false);
        };
        el.addEventListener('input', onPremChange);
        el.addEventListener('change', onPremChange);
    });

    if (elInstStart && elInstEnd) {
        [elInstStart, elInstEnd].forEach(el => {
            const onInstChange = () => {
                syncTimeClearBtns();
                syncIndicators();
                runValidation(false);
            };
            el.addEventListener('input', onInstChange);
            el.addEventListener('change', onInstChange);
        });
    }

    elNotes.addEventListener('input', () => {
        syncTextClearBtns();
        syncIndicators();
    });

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
                syncFullPremPillState();
            }
            syncTimeClearBtns();
            syncIndicators();
            runValidation(false);
        });
    });

    syncTimeClearBtns();
    syncTextClearBtns();
    syncIndicators();

    // Measure actual rendered heights of sibling panes once so tab switches have 0px jump
    const coreShiftEl = overlay.querySelector('#corePaneShift');
    const coreCrewEl = overlay.querySelector('#corePaneCrew');
    if (coreShiftEl && coreCrewEl) {
        coreCrewEl.classList.remove('hidden');
        const maxCoreH = Math.ceil(Math.max(coreShiftEl.offsetHeight, coreCrewEl.offsetHeight));
        if (maxCoreH > 0) {
            coreShiftEl.style.minHeight = `${maxCoreH}px`;
            coreCrewEl.style.minHeight = `${maxCoreH}px`;
        }
        coreCrewEl.classList.add('hidden');
    }

    const optPanelEls = Array.from(overlay.querySelectorAll('[data-opt-panel]'));
    if (optPanelEls.length > 1) {
        optPanelEls.forEach(p => p.classList.remove('hidden'));
        const maxOptH = Math.ceil(Math.max(...optPanelEls.map(p => p.offsetHeight)));
        if (maxOptH > 0) {
            optPanelEls.forEach(p => { p.style.minHeight = `${maxOptH}px`; });
        }
        optPanelEls.forEach(p => {
            p.classList.toggle('hidden', p.dataset.optPanel !== activeOptTab);
        });
    }

    overlay.querySelector('#shiftModalForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = runValidation(true);
        if (!res.valid) {
            if (res.startInvalid || res.endInvalid) {
                setCoreTab('shift');
            } else if (res.premStartInvalid || res.premEndInvalid) {
                setOptTab('prem');
            } else if ((res.instructorStartInvalid || res.instructorEndInvalid) && isInstructor) {
                setOptTab('inst');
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

        const cleanedTrips = trips
            .map(t => ({
                driver: String(t.driver || '').trim(),
                helper: String(t.helper || '').trim(),
                length: String(t.length || '').trim(),
                weight: String(t.weight || '').trim(),
                cars: String(t.cars || '').trim()
            }))
            .filter(isTripNonEmpty);

        const savedObj = {
            ...(shift || {}),
            ...(nextStartTimestamp !== undefined ? { startTimestamp: nextStartTimestamp } : {}),
            id: shift ? shift.id : ('shift_' + Date.now()),
            siddur: elSiddur.value.trim(),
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
            notes: elNotes.value.trim(),
            ...(cleanedTrips.length > 0 || (shift && Array.isArray(shift.trips)) ? { trips: cleanedTrips } : {})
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
