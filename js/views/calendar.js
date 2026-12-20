// RailShift v2 — Full-Screen Monthly Calendar View + Spotlight Filter + Day Detail Bottom Sheet + Summary/PDF
import { ICONS } from '../icons.js';
import { showDialog } from '../dialog.js';
import { exportMonthReport } from '../report.js';
import {
    HEBREW_MONTHS,
    calculateDurationMinutes,
    calculateOverlapsForShifts,
    checkIsShiftActive,
    formatMinutesClock,
    formatMinutesToDisplay,
    formatMonthName,
    getNaltRanges,
    getShiftTypeByStart,
    matchesCalendarFilter,
    escapeReportHtml
} from '../logic.js';

const WEEKDAYS_HE = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const FILTER_OPTIONS = [
    { key: 'all', label: 'הכל' },
    { key: 'prem', label: 'פרמיה' },
    { key: 'nalt', label: 'נל״ת' },
    { key: 'morning', label: 'בוקר' },
    { key: 'noon', label: 'צהריים' },
    { key: 'night', label: 'לילה' },
    { key: 'notes', label: 'הערות' },
    { key: 'issues', label: 'אזהרות' }
];

function pad2(n) {
    return String(n).padStart(2, '0');
}

function getTodayYMD() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function shiftMonthKey(mk, delta) {
    const [y, m] = mk.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function getPeriodMeta(startTime) {
    const t = getShiftTypeByStart(startTime);
    if (t === 'morning') return { icon: ICONS.sunrise, cls: 'period-morning', label: 'בוקר' };
    if (t === 'noon') return { icon: ICONS.sun, cls: 'period-noon', label: 'צהריים' };
    if (t === 'night') return { icon: ICONS.moon, cls: 'period-night', label: 'לילה' };
    return { icon: ICONS.clock, cls: 'period-default', label: '' };
}

function formatFullHebrewDate(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function buildCalendarCells(monthKey) {
    const [year, month] = monthKey.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const startWeekday = firstDay.getDay(); // 0 = Sunday (א׳) ... 6 = Saturday (ש׳)
    const daysInMonth = new Date(year, month, 0).getDate();
    const prevMonthDays = new Date(year, month - 1, 0).getDate();

    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
    const rows = totalCells / 7;
    const cells = [];

    for (let i = 0; i < totalCells; i++) {
        if (i < startWeekday) {
            const dayNum = prevMonthDays - startWeekday + 1 + i;
            cells.push({ inMonth: false, dayNum, ymd: '', isSat: i % 7 === 6 });
        } else if (i < startWeekday + daysInMonth) {
            const dayNum = i - startWeekday + 1;
            const ymd = `${year}-${pad2(month)}-${pad2(dayNum)}`;
            cells.push({ inMonth: true, dayNum, ymd, isSat: i % 7 === 6 });
        } else {
            const dayNum = i - (startWeekday + daysInMonth) + 1;
            cells.push({ inMonth: false, dayNum, ymd: '', isSat: i % 7 === 6 });
        }
    }
    return { cells, rows };
}

function groupShiftsByDate(shifts, monthKey) {
    const map = new Map();
    (shifts || []).forEach(s => {
        if (!s.date || !s.date.startsWith(monthKey)) return;
        if (!map.has(s.date)) map.set(s.date, []);
        map.get(s.date).push(s);
    });
    // Sort within each day ascending by startTime
    map.forEach(list => list.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')));
    return map;
}

function computeMonthTotals(shifts, monthKey) {
    const list = (shifts || []).filter(s => s.date && s.date.startsWith(monthKey));
    let workMins = 0, premMins = 0, naltMins = 0, instMins = 0;
    list.forEach(s => {
        if (s.startTime && s.endTime) workMins += calculateDurationMinutes(s.startTime, s.endTime);
        if (s.premStartTime && s.premEndTime) premMins += calculateDurationMinutes(s.premStartTime, s.premEndTime);
        if (s.instructorStartTime && s.instructorEndTime) instMins += calculateDurationMinutes(s.instructorStartTime, s.instructorEndTime);
        naltMins += (Number(s.naltStartMinutes) || 0) + (Number(s.naltEndMinutes) || 0);
    });
    return { count: list.length, workMins, premMins, naltMins, instMins };
}

function attachSwipeToClose(sheetEl, closeFn) {
    let startY = 0;
    let deltaY = 0;
    const handle = sheetEl.querySelector('.sheet-handle-zone') || sheetEl.querySelector('.modal-head');
    if (!handle) return;

    handle.addEventListener('touchstart', e => {
        startY = e.touches[0].clientY;
        deltaY = 0;
        sheetEl.style.transition = 'none';
    }, { passive: true });

    handle.addEventListener('touchmove', e => {
        deltaY = e.touches[0].clientY - startY;
        if (deltaY > 0) {
            sheetEl.style.transform = `translateY(${deltaY}px)`;
        }
    }, { passive: true });

    handle.addEventListener('touchend', () => {
        sheetEl.style.transition = '';
        if (deltaY > 85) {
            closeFn();
        } else {
            sheetEl.style.transform = '';
        }
    });
}

export function renderCalendarView(root, ctx) {
    const { calState, getShifts, onOpenAddShift, onEditShift, onDeleteShift, onNotify } = ctx;
    const todayYmd = getTodayYMD();

    if (!calState.monthKey) {
        calState.monthKey = todayYmd.substring(0, 7);
    }

    const shifts = getShifts();
    const overlappingIds = calculateOverlapsForShifts(shifts);
    const byDate = groupShiftsByDate(shifts, calState.monthKey);
    const { cells, rows } = buildCalendarCells(calState.monthKey);
    const filterActive = calState.filterKey !== 'all' || Boolean((calState.query || '').trim());

    let matchedDaysCount = 0;

    const cellsHtml = cells.map(cell => {
        if (!cell.inMonth) {
            return `<div class="cal-cell is-outside ${cell.isSat ? 'is-sat' : ''}" aria-hidden="true"><span class="cal-day-num num">${cell.dayNum}</span></div>`;
        }

        const dayShifts = byDate.get(cell.ymd) || [];
        const hasShifts = dayShifts.length > 0;
        const isToday = cell.ymd === todayYmd;

        let isMatch = true;
        if (filterActive) {
            if (calState.filterKey === 'issues' && dayShifts.length > 1 && !(calState.query || '').trim()) {
                isMatch = true;
            } else {
                isMatch = dayShifts.some(s => matchesCalendarFilter(s, calState.filterKey, calState.query, overlappingIds));
            }
            if (isMatch) matchedDaysCount++;
        }

        let workMins = 0, premMins = 0, naltMins = 0, instMins = 0;
        let hasActive = false, hasIssue = dayShifts.length > 1;
        let firstPremRange = null;
        const naltDisplayRanges = [];

        dayShifts.forEach(s => {
            const active = checkIsShiftActive(s);
            if (active) hasActive = true;
            const incomplete = !active && (!s.startTime || !s.endTime);
            const overlap = overlappingIds.has(String(s.id));
            if (incomplete || overlap) hasIssue = true;

            if (s.startTime && s.endTime) workMins += calculateDurationMinutes(s.startTime, s.endTime);
            if (s.premStartTime && s.premEndTime) {
                premMins += calculateDurationMinutes(s.premStartTime, s.premEndTime);
                if (!firstPremRange) firstPremRange = { start: s.premStartTime, end: s.premEndTime };
            }
            if (s.instructorStartTime && s.instructorEndTime) instMins += calculateDurationMinutes(s.instructorStartTime, s.instructorEndTime);

            const nr = getNaltRanges(s);
            naltMins += nr.totalMinutes;
            if (nr.startRange && nr.startRange.start && nr.startRange.end) {
                naltDisplayRanges.push({ start: nr.startRange.start, end: nr.startRange.end });
            }
            if (nr.endRange && nr.endRange.start && nr.endRange.end) {
                naltDisplayRanges.push({ start: nr.endRange.start, end: nr.endRange.end });
            }
        });

        // Cell middle metric (adapts cleanly to active Spotlight filter!)
        let metricHtml = '';
        if (hasShifts) {
            if (calState.filterKey === 'prem' && firstPremRange) {
                metricHtml = `
                    <span class="cal-metric-range is-prem num">
                        <span>${escapeReportHtml(firstPremRange.start)}</span>
                        <span>${escapeReportHtml(firstPremRange.end)}</span>
                    </span>
                `;
            } else if (calState.filterKey === 'nalt' && naltMins > 0) {
                if (naltDisplayRanges.length === 1) {
                    metricHtml = `
                        <span class="cal-metric-range is-nalt num">
                            <span>${escapeReportHtml(naltDisplayRanges[0].start)}</span>
                            <span>${escapeReportHtml(naltDisplayRanges[0].end)}</span>
                        </span>
                    `;
                } else if (naltDisplayRanges.length >= 2) {
                    metricHtml = `
                        <span class="cal-metric-range-dual is-nalt num">
                            <span>${escapeReportHtml(naltDisplayRanges[0].start)}-${escapeReportHtml(naltDisplayRanges[0].end)}</span>
                            <span>${escapeReportHtml(naltDisplayRanges[1].start)}-${escapeReportHtml(naltDisplayRanges[1].end)}</span>
                        </span>
                    `;
                } else {
                    metricHtml = `<span class="cal-metric is-nalt num">${formatMinutesClock(naltMins)}</span>`;
                }
            } else if (hasIssue) {
                metricHtml = `<span class="cal-metric is-issue"><span class="icon icon-md">${ICONS.alertTriangle}</span></span>`;
            } else if (hasActive) {
                metricHtml = `<span class="cal-metric is-active">פעילה</span>`;
            } else if (workMins > 0) {
                metricHtml = `<span class="cal-metric num">${formatMinutesClock(workMins)}</span>`;
            }
        }

        // Subtle dots row at bottom of cell (valid shift attributes only — no red error dot)
        const dots = [];
        if (premMins > 0) dots.push('<span class="cal-dot dot-prem"></span>');
        if (naltMins > 0) dots.push('<span class="cal-dot dot-nalt"></span>');
        if (instMins > 0) dots.push('<span class="cal-dot dot-inst"></span>');

        const classes = [
            'cal-cell',
            cell.isSat ? 'is-sat' : '',
            isToday ? 'is-today' : '',
            hasShifts ? 'has-shifts' : '',
            filterActive && !isMatch ? 'is-dimmed' : '',
            filterActive && isMatch ? 'is-highlighted' : '',
            filterActive && isMatch && calState.filterKey === 'prem' ? 'highlight-prem' : '',
            filterActive && isMatch && calState.filterKey === 'nalt' ? 'highlight-nalt' : ''
        ].filter(Boolean).join(' ');

        return `
            <button type="button" class="${classes}" data-ymd="${cell.ymd}" aria-label="${cell.dayNum}">
                <div class="cal-cell-top">
                    <span class="cal-day-num num">${cell.dayNum}</span>
                    ${dayShifts.length > 1 ? `<span class="cal-multi-badge num">×${dayShifts.length}</span>` : ''}
                </div>
                <div class="cal-cell-mid">${metricHtml}</div>
                <div class="cal-cell-dots">${dots.join('')}</div>
            </button>
        `;
    }).join('');

    const filterChipsHtml = FILTER_OPTIONS.map(opt => `
        <button type="button" class="filter-chip ${calState.filterKey === opt.key ? 'active' : ''}" data-filter="${opt.key}">
            ${opt.label}
        </button>
    `).join('');

    const filterCountLabel = filterActive
        ? (matchedDaysCount === 0 ? '0 ימים' : (matchedDaysCount === 1 ? 'יום 1' : `${matchedDaysCount} ימים`))
        : '';

    const slideClass = calState.slideDir === 'next'
        ? 'cal-slide-next'
        : (calState.slideDir === 'prev' ? 'cal-slide-prev' : '');
    calState.slideDir = null;

    root.innerHTML = `
        <section class="calendar-screen">
            <div class="cal-header">
                <div class="cal-month-nav">
                    <button type="button" class="cal-nav-arrow" id="btnCalPrev" aria-label="חודש קודם">
                        <span class="icon icon-md">${ICONS.chevronRight}</span>
                    </button>
                    <button type="button" class="cal-month-trigger" id="btnCalMonthPicker" aria-label="בחר חודש">
                        <span class="cal-month-title">${escapeReportHtml(formatMonthName(calState.monthKey))}</span>
                        <span class="icon icon-sm">${ICONS.chevronDown}</span>
                    </button>
                    <button type="button" class="cal-nav-arrow" id="btnCalNext" aria-label="חודש הבא">
                        <span class="icon icon-md">${ICONS.chevronLeft}</span>
                    </button>
                </div>

                <div class="cal-header-actions">
                    <button type="button" class="icon-btn cal-action-btn ${calState.filterOpen || filterActive ? 'is-active' : ''}" id="btnCalFilter" aria-label="סינון משמרות" title="סינון">
                        <span class="icon icon-md">${ICONS.filter}</span>
                        ${filterActive ? '<span class="action-active-dot"></span>' : ''}
                    </button>
                    <button type="button" class="icon-btn cal-action-btn" id="btnCalSummary" aria-label="סיכום חודשי והפקת דוח" title="סיכום חודשי">
                        <span class="icon icon-md">${ICONS.barChart}</span>
                    </button>
                </div>
            </div>

            ${calState.filterOpen ? `
            <div class="cal-filter-panel">
                <div class="filter-chips-row" id="calFilterChips">${filterChipsHtml}</div>
                <div class="filter-search-row">
                    <div class="filter-search-box">
                        <span class="icon icon-sm" style="color:var(--text-muted)">${ICONS.search}</span>
                        <input type="text" id="calSearchInput" class="filter-search-input" placeholder="חיפוש סידור או הערה..." value="${escapeReportHtml(calState.query || '')}">
                        ${calState.query ? `<button type="button" class="filter-clear-x" id="btnClearQuery" aria-label="נקה">${ICONS.x}</button>` : ''}
                    </div>
                    ${filterActive ? `
                    <span class="filter-count-pill">${filterCountLabel}</span>
                    <button type="button" class="auth-link-btn" id="btnResetFilters" style="white-space:nowrap;">איפוס</button>
                    ` : ''}
                </div>
            </div>
            ` : ''}

            <div class="card cal-board-card" id="calBoardCard">
                <div class="cal-weekdays">
                    ${WEEKDAYS_HE.map((d, idx) => `<div class="cal-weekday ${idx === 6 ? 'is-sat' : ''}">${d}</div>`).join('')}
                </div>
                <div class="cal-grid ${slideClass}">
                    ${cellsHtml}
                </div>
            </div>
        </section>
    `;

    // Wire month navigation
    root.querySelector('#btnCalPrev').addEventListener('click', () => {
        calState.slideDir = 'prev';
        calState.monthKey = shiftMonthKey(calState.monthKey, -1);
        renderCalendarView(root, ctx);
    });
    root.querySelector('#btnCalNext').addEventListener('click', () => {
        calState.slideDir = 'next';
        calState.monthKey = shiftMonthKey(calState.monthKey, 1);
        renderCalendarView(root, ctx);
    });
    root.querySelector('#btnCalMonthPicker').addEventListener('click', () => {
        openMonthPickerSheet(calState, shifts, (newMk) => {
            calState.monthKey = newMk;
            renderCalendarView(root, ctx);
        });
    });

    // Wire Spotlight filter toggle & chips
    root.querySelector('#btnCalFilter').addEventListener('click', () => {
        calState.filterOpen = !calState.filterOpen;
        renderCalendarView(root, ctx);
    });

    if (calState.filterOpen) {
        root.querySelectorAll('#calFilterChips .filter-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const key = btn.dataset.filter;
                calState.filterKey = (calState.filterKey === key && key !== 'all') ? 'all' : key;
                renderCalendarView(root, ctx);
            });
        });

        const searchInput = root.querySelector('#calSearchInput');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                calState.query = e.target.value;
                const pos = e.target.selectionStart;
                renderCalendarView(root, ctx);
                const nextInput = document.getElementById('calSearchInput');
                if (nextInput) {
                    nextInput.focus();
                    try { nextInput.setSelectionRange(pos, pos); } catch { /* noop */ }
                }
            });
        }

        const clearQ = root.querySelector('#btnClearQuery');
        if (clearQ) {
            clearQ.addEventListener('click', () => {
                calState.query = '';
                renderCalendarView(root, ctx);
            });
        }

        const resetBtn = root.querySelector('#btnResetFilters');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                calState.filterKey = 'all';
                calState.query = '';
                renderCalendarView(root, ctx);
            });
        }
    }

    // Wire Monthly Summary & PDF sheet
    root.querySelector('#btnCalSummary').addEventListener('click', () => {
        openMonthlySummarySheet(calState.monthKey, getShifts(), onNotify);
    });

    // Wire Day clicks -> Day Detail Bottom Sheet
    root.querySelectorAll('.cal-cell[data-ymd]').forEach(cellBtn => {
        cellBtn.addEventListener('click', () => {
            openDayDetailSheet(cellBtn.dataset.ymd, ctx, () => renderCalendarView(root, ctx));
        });
    });

    // Horizontal swipe on calendar board to switch months
    const board = root.querySelector('#calBoardCard');
    if (board) {
        let sx = 0, sy = 0;
        board.addEventListener('touchstart', e => {
            sx = e.touches[0].clientX;
            sy = e.touches[0].clientY;
        }, { passive: true });
        board.addEventListener('touchend', e => {
            const dx = e.changedTouches[0].clientX - sx;
            const dy = e.changedTouches[0].clientY - sy;
            if (Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                // RTL intuitive swipe: swipe right -> next month, swipe left -> previous month
                const delta = dx > 0 ? 1 : -1;
                calState.slideDir = delta > 0 ? 'next' : 'prev';
                calState.monthKey = shiftMonthKey(calState.monthKey, delta);
                renderCalendarView(root, ctx);
            }
        }, { passive: true });
    }

    // If navigated here with a target date to open automatically (e.g. from Home's Recent Shift)
    if (calState.pendingOpenDate) {
        const targetDate = calState.pendingOpenDate;
        calState.pendingOpenDate = null;
        setTimeout(() => {
            openDayDetailSheet(targetDate, ctx, () => renderCalendarView(root, ctx));
        }, 60);
    }
}

function openDayDetailSheet(ymd, ctx, onRefreshCalendar) {
    const existing = document.getElementById('dayDetailSheet');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'dayDetailSheet';
    overlay.className = 'modal-backdrop';
    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    const close = () => {
        overlay.classList.remove('open');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 250);
    };

    const renderContent = () => {
        const allShifts = ctx.getShifts();
        const overlappingIds = calculateOverlapsForShifts(allShifts);
        const dayShifts = allShifts
            .filter(s => s.date === ymd)
            .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

        let bodyHtml = '';
        if (dayShifts.length === 0) {
            bodyHtml = `
                <div class="day-empty-box">
                    <div class="day-empty-icon"><span class="icon icon-lg">${ICONS.calendar}</span></div>
                    <div class="day-empty-title">אין משמרות בתאריך זה</div>
                    <button type="button" class="btn btn-primary btn-sm" id="btnDayAddEmpty">
                        <span class="icon icon-sm">${ICONS.plus}</span>
                        <span>הוסף משמרת לתאריך זה</span>
                    </button>
                </div>
            `;
        } else {
            bodyHtml = `<div class="day-shifts-stack">${dayShifts.map(s => {
                const isActive = checkIsShiftActive(s);
                const isIncomplete = !isActive && (!s.startTime || !s.endTime);
                const isOverlap = overlappingIds.has(String(s.id));
                const period = getPeriodMeta(s.startTime);

                const workMins = (s.startTime && s.endTime) ? calculateDurationMinutes(s.startTime, s.endTime) : 0;
                const premMins = (s.premStartTime && s.premEndTime) ? calculateDurationMinutes(s.premStartTime, s.premEndTime) : 0;
                const instMins = (s.instructorStartTime && s.instructorEndTime) ? calculateDurationMinutes(s.instructorStartTime, s.instructorEndTime) : 0;
                const naltStart = Number(s.naltStartMinutes) || 0;
                const naltEnd = Number(s.naltEndMinutes) || 0;
                const naltTotal = naltStart + naltEnd;

                const statusChips = [];
                if (isActive) statusChips.push('<span class="mini-chip chip-success">פעילה כעת</span>');
                if (isIncomplete) statusChips.push('<span class="mini-chip chip-danger">חסרה שעת יציאה</span>');
                if (isOverlap) statusChips.push('<span class="mini-chip chip-danger">חפיפת שעות</span>');

                const detailRows = [];
                if (premMins > 0 || s.premStartTime || s.premEndTime) {
                    const pRange = `${s.premStartTime || '--:--'} – ${s.premEndTime || '--:--'}`;
                    const pDur = premMins > 0 ? ` (${formatMinutesToDisplay(premMins)})` : '';
                    const fullTag = s.fullPrem ? ' • מלאה' : '';
                    detailRows.push(`
                        <div class="detail-row">
                            <span class="detail-icon is-prem"><span class="icon icon-md">${ICONS.star}</span></span>
                            <div class="detail-text">
                                <span class="detail-label">פרמיה${fullTag}</span>
                                <span class="detail-val num">${escapeReportHtml(pRange + pDur)}</span>
                            </div>
                        </div>
                    `);
                }

                if (instMins > 0 || s.instructorStartTime || s.instructorEndTime) {
                    const iRange = `${s.instructorStartTime || '--:--'} – ${s.instructorEndTime || '--:--'}`;
                    const iDur = instMins > 0 ? ` (${formatMinutesToDisplay(instMins)})` : '';
                    detailRows.push(`
                        <div class="detail-row">
                            <span class="detail-icon is-inst"><span class="icon icon-md">${ICONS.graduationCap}</span></span>
                            <div class="detail-text">
                                <span class="detail-label">פרמיית הדרכה</span>
                                <span class="detail-val num">${escapeReportHtml(iRange + iDur)}</span>
                            </div>
                        </div>
                    `);
                }

                const naltRanges = getNaltRanges(s);
                if (naltRanges.totalMinutes > 0) {
                    const lines = [];
                    if (naltRanges.startRange) {
                        const sr = naltRanges.startRange;
                        const rangeTxt = (sr.start && sr.end)
                            ? `<span class="num">${escapeReportHtml(sr.start)} – ${escapeReportHtml(sr.end)} (${formatMinutesToDisplay(sr.mins)})</span>`
                            : `<span class="num">${formatMinutesToDisplay(sr.mins)}</span>`;
                        lines.push(`<div>הלוך: ${rangeTxt}</div>`);
                    }
                    if (naltRanges.endRange) {
                        const er = naltRanges.endRange;
                        const rangeTxt = (er.start && er.end)
                            ? `<span class="num">${escapeReportHtml(er.start)} – ${escapeReportHtml(er.end)} (${formatMinutesToDisplay(er.mins)})</span>`
                            : `<span class="num">${formatMinutesToDisplay(er.mins)}</span>`;
                        lines.push(`<div>חזור: ${rangeTxt}</div>`);
                    }
                    detailRows.push(`
                        <div class="detail-row">
                            <span class="detail-icon is-nalt"><span class="icon icon-md">${ICONS.car}</span></span>
                            <div class="detail-text">
                                <span class="detail-label">נל״ת (${formatMinutesToDisplay(naltRanges.totalMinutes)})</span>
                                <div class="detail-val detail-nalt-lines">${lines.join('')}</div>
                            </div>
                        </div>
                    `);
                }

                if (s.notes && s.notes.trim()) {
                    detailRows.push(`
                        <div class="detail-row">
                            <span class="detail-icon is-muted"><span class="icon icon-md">${ICONS.messageSquare}</span></span>
                            <div class="detail-text">
                                <span class="detail-label">הערות</span>
                                <span class="detail-val detail-notes">${escapeReportHtml(s.notes.trim())}</span>
                            </div>
                        </div>
                    `);
                }

                return `
                    <div class="day-shift-item">
                        <div class="day-shift-top">
                            <div class="recent-icon-box ${period.cls}">
                                <span class="icon icon-md">${period.icon}</span>
                            </div>
                            <div class="day-shift-main">
                                <div class="day-shift-hours-row">
                                    <span class="day-shift-hours num">${escapeReportHtml((s.startTime || '--:--') + ' – ' + (s.endTime || (isActive ? 'פעילה' : '--:--')))}</span>
                                    ${workMins > 0 ? `<span class="day-shift-dur num">${formatMinutesClock(workMins)}</span>` : ''}
                                </div>
                                <div class="day-shift-siddur">${escapeReportHtml(s.siddur || 'ללא סידור')}</div>
                                ${statusChips.length > 0 ? `<div class="recent-chips">${statusChips.join('')}</div>` : ''}
                            </div>
                        </div>

                        ${detailRows.length > 0 ? `<div class="day-shift-details">${detailRows.join('')}</div>` : ''}

                        <div class="day-shift-actions">
                            <button type="button" class="btn btn-secondary btn-sm" data-edit-id="${escapeReportHtml(s.id)}" style="flex:1;">
                                <span class="icon icon-sm">${ICONS.edit}</span>
                                <span>עריכה</span>
                            </button>
                            <button type="button" class="btn btn-danger-soft btn-sm" data-del-id="${escapeReportHtml(s.id)}" style="flex:1;">
                                <span class="icon icon-sm">${ICONS.trash}</span>
                                <span>מחיקה</span>
                            </button>
                        </div>
                    </div>
                `;
            }).join('')}</div>`;
        }

        overlay.innerHTML = `
            <div class="sheet-panel day-sheet-panel" role="dialog" aria-modal="true">
                <div class="sheet-handle-zone">
                    <div class="sheet-handle"></div>
                </div>
                <div class="modal-head">
                    <div>
                        <h2 class="modal-head-title">${escapeReportHtml(formatFullHebrewDate(ymd))}</h2>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${dayShifts.length > 0 ? `
                        <button type="button" class="btn btn-primary btn-sm" id="btnDayAddHeader" style="height:34px; padding:0 12px;">
                            <span class="icon icon-sm">${ICONS.plus}</span>
                            <span>הוסף</span>
                        </button>` : ''}
                        <button type="button" class="icon-btn" id="btnCloseDaySheet" aria-label="סגירה" style="width:36px; height:36px;">
                            <span class="icon icon-md">${ICONS.x}</span>
                        </button>
                    </div>
                </div>
                <div class="modal-body">${bodyHtml}</div>
            </div>
        `;

        const panel = overlay.querySelector('.sheet-panel');
        attachSwipeToClose(panel, close);

        overlay.querySelector('#btnCloseDaySheet').addEventListener('click', close);

        const addEmpty = overlay.querySelector('#btnDayAddEmpty');
        const addHead = overlay.querySelector('#btnDayAddHeader');
        [addEmpty, addHead].forEach(b => {
            if (b) b.addEventListener('click', () => {
                close();
                ctx.onOpenAddShift(ymd);
            });
        });

        overlay.querySelectorAll('[data-edit-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.editId;
                close();
                ctx.onEditShift(id);
            });
        });

        overlay.querySelectorAll('[data-del-id]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.dataset.delId;
                const ok = await showDialog({
                    title: 'מחיקת משמרת',
                    message: 'האם אתה בטוח שברצונך למחוק משמרת זו? פעולה זו אינה הפיכה.',
                    confirmText: 'מחק משמרת',
                    cancelText: 'ביטול',
                    danger: true
                });
                if (!ok) return;
                await ctx.onDeleteShift(id);
                ctx.onNotify('המשמרת נמחקה');
                onRefreshCalendar();
                renderContent();
            });
        });
    };

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    renderContent();
    requestAnimationFrame(() => overlay.classList.add('open'));
}

function openMonthPickerSheet(calState, shifts, onSelectMonth) {
    const existing = document.getElementById('monthPickerSheet');
    if (existing) existing.remove();

    const todayMk = getTodayYMD().substring(0, 7);
    let pickerYear = Number(calState.monthKey.split('-')[0]) || new Date().getFullYear();

    const monthsWithData = new Set((shifts || []).filter(s => s.date).map(s => s.date.substring(0, 7)));

    const overlay = document.createElement('div');
    overlay.id = 'monthPickerSheet';
    overlay.className = 'modal-backdrop';
    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    const close = () => {
        overlay.classList.remove('open');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 220);
    };

    const render = () => {
        const gridHtml = HEBREW_MONTHS.map((name, idx) => {
            const mk = `${pickerYear}-${pad2(idx + 1)}`;
            const isSelected = mk === calState.monthKey;
            const isCurrent = mk === todayMk;
            const hasData = monthsWithData.has(mk);
            return `
                <button type="button" class="month-pick-cell ${isSelected ? 'is-selected' : ''} ${isCurrent ? 'is-current' : ''}" data-mk="${mk}">
                    <span>${name}</span>
                    ${hasData ? '<span class="month-pick-dot"></span>' : ''}
                </button>
            `;
        }).join('');

        overlay.innerHTML = `
            <div class="sheet-panel" role="dialog" aria-modal="true">
                <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
                <div class="modal-head">
                    <div class="picker-year-bar">
                        <button type="button" class="cal-nav-arrow" id="btnPickYearPrev" aria-label="שנה קודמת">
                            <span class="icon icon-md">${ICONS.chevronRight}</span>
                        </button>
                        <span class="picker-year-num num">${pickerYear}</span>
                        <button type="button" class="cal-nav-arrow" id="btnPickYearNext" aria-label="שנה הבאה">
                            <span class="icon icon-md">${ICONS.chevronLeft}</span>
                        </button>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <button type="button" class="btn btn-secondary btn-sm" id="btnPickToday" style="height:34px;">היום</button>
                        <button type="button" class="icon-btn" id="btnClosePicker" aria-label="סגירה" style="width:36px; height:36px;">
                            <span class="icon icon-md">${ICONS.x}</span>
                        </button>
                    </div>
                </div>
                <div class="modal-body">
                    <div class="month-pick-grid">${gridHtml}</div>
                </div>
            </div>
        `;

        attachSwipeToClose(overlay.querySelector('.sheet-panel'), close);
        overlay.querySelector('#btnClosePicker').addEventListener('click', close);
        overlay.querySelector('#btnPickYearPrev').addEventListener('click', () => { pickerYear--; render(); });
        overlay.querySelector('#btnPickYearNext').addEventListener('click', () => { pickerYear++; render(); });
        overlay.querySelector('#btnPickToday').addEventListener('click', () => { close(); onSelectMonth(todayMk); });
        overlay.querySelectorAll('.month-pick-cell').forEach(b => {
            b.addEventListener('click', () => { close(); onSelectMonth(b.dataset.mk); });
        });
    };

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    render();
    requestAnimationFrame(() => overlay.classList.add('open'));
}

function openMonthlySummarySheet(monthKey, shifts, onNotify) {
    const existing = document.getElementById('monthlySummarySheet');
    if (existing) existing.remove();

    const totals = computeMonthTotals(shifts, monthKey);
    const title = formatMonthName(monthKey);
    const countText = totals.count === 0 ? 'אין משמרות בחודש זה' : (totals.count === 1 ? 'משמרת אחת' : `${totals.count} משמרות`);

    const overlay = document.createElement('div');
    overlay.id = 'monthlySummarySheet';
    overlay.className = 'modal-backdrop';
    overlay.innerHTML = `
        <div class="sheet-panel" role="dialog" aria-modal="true">
            <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
            <div class="modal-head">
                <div>
                    <h2 class="modal-head-title">סיכום ${escapeReportHtml(title)}</h2>
                    <div style="font-size:0.82rem; color:var(--text-muted);">${countText}</div>
                </div>
                <button type="button" class="icon-btn" id="btnCloseSummary" aria-label="סגירה" style="width:36px; height:36px;">
                    <span class="icon icon-md">${ICONS.x}</span>
                </button>
            </div>
            <div class="modal-body" style="display:flex; flex-direction:column; gap:14px;">
                <div class="home-stats-grid">
                    <div class="home-stat-cell">
                        <span class="home-stat-label">עבודה</span>
                        <span class="home-stat-val num">${formatMinutesClock(totals.workMins)}</span>
                    </div>
                    <div class="home-stat-cell">
                        <span class="home-stat-label"><span class="stat-dot dot-prem"></span>פרמיה</span>
                        <span class="home-stat-val num">${formatMinutesClock(totals.premMins)}</span>
                    </div>
                    <div class="home-stat-cell">
                        <span class="home-stat-label"><span class="stat-dot dot-nalt"></span>נל״ת</span>
                        <span class="home-stat-val num">${formatMinutesClock(totals.naltMins)}</span>
                    </div>
                </div>
                ${totals.instMins > 0 ? `
                <div class="card card-tight" style="display:flex; align-items:center; justify-content:space-between;">
                    <span style="display:inline-flex; align-items:center; gap:8px; font-weight:700; font-size:0.9rem;">
                        <span class="icon icon-sm" style="color:var(--instructor)">${ICONS.graduationCap}</span>
                        <span>סה״כ פרמיית הדרכה</span>
                    </span>
                    <span class="num" style="font-weight:800;">${formatMinutesClock(totals.instMins)}</span>
                </div>` : ''}
                <button type="button" class="btn btn-primary" id="btnExportMonthPdf" ${totals.count === 0 ? 'disabled' : ''}>
                    <span class="icon icon-md">${ICONS.share}</span>
                    <span>הפק דוח חודשי (PDF)</span>
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    const close = () => {
        overlay.classList.remove('open');
        document.body.classList.remove('no-scroll');
        setTimeout(() => overlay.remove(), 220);
    };

    attachSwipeToClose(overlay.querySelector('.sheet-panel'), close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    overlay.querySelector('#btnCloseSummary').addEventListener('click', close);
    overlay.querySelector('#btnExportMonthPdf').addEventListener('click', () => {
        exportMonthReport(shifts, monthKey, onNotify);
    });

    requestAnimationFrame(() => overlay.classList.add('open'));
}
