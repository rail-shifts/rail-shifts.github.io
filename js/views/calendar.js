// RailShift v2 — Full-Screen Monthly Calendar View + Spotlight Filter + Day Detail Bottom Sheet + Summary/PDF
import { ICONS } from '../icons.js';
import { showDialog, attachSheetSwipeToClose } from '../dialog.js';
import { exportMonthReport } from '../report.js';
import {
    HEBREW_MONTHS,
    calculateDurationMinutes,
    calculateOverlapsForShifts,
    checkIsShiftActive,
    formatMinutesClock,
    formatMinutesToDisplay,
    formatMonthName,
    formatDateDMY,
    getCarryOverPremMap,
    getNaltRanges,
    getShiftPremSegments,
    getShiftTypeByStart,
    matchesCalendarFilter,
    escapeReportHtml
} from '../logic.js';

const WEEKDAYS_HE = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const FILTER_OPTIONS = [
    { key: 'prem', label: 'פרמיה', icon: 'star' },
    { key: 'nalt', label: 'נל״ת', icon: 'car' },
    { key: 'notes', label: 'הערות', icon: 'messageSquare' },
    { key: 'morning', label: 'בוקר', icon: 'sunrise' },
    { key: 'noon', label: 'צהריים', icon: 'sun' },
    { key: 'night', label: 'לילה', icon: 'moon' }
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

function getPeriodMeta(startTime, endTime = '') {
    const t = getShiftTypeByStart(startTime, endTime);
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

    // Always render 6 fixed rows (42 cells) so board height and cell size never shift across months
    const totalCells = 42;
    const rows = 6;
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

function computeMonthSummaryData(shifts, monthKey) {
    const list = (shifts || []).filter(s => s.date && s.date.startsWith(monthKey));
    const weekWork = [0, 0, 0, 0, 0];
    const weekPrem = [0, 0, 0, 0, 0];
    const weekNalt = [0, 0, 0, 0, 0];
    const weekInst = [0, 0, 0, 0, 0];
    const naltDates = new Set();

    let workMins = 0, premMins = 0, naltMins = 0, instMins = 0;
    let completedWorkCount = 0, instShifts = 0;
    let lastActiveWeek = -1;

    const perShiftSorted = [...list].sort((a, b) =>
        (a.date || '').localeCompare(b.date || '') || (a.startTime || '').localeCompare(b.startTime || '')
    );
    const shiftSeries = { work: [], prem: [], nalt: [], inst: [] };

    perShiftSorted.forEach(s => {
        const dayNum = Number((s.date || '').split('-')[2]) || 1;
        const wk = Math.min(4, Math.max(0, Math.floor((dayNum - 1) / 7)));
        if (wk > lastActiveWeek) lastActiveWeek = wk;

        const w = (s.startTime && s.endTime) ? calculateDurationMinutes(s.startTime, s.endTime) : 0;
        if (w > 0) {
            workMins += w;
            weekWork[wk] += w;
            completedWorkCount++;
        }

        const premSeg = getShiftPremSegments(s);
        const p = premSeg.current ? premSeg.current.mins : 0;
        if (p > 0) {
            premMins += p;
            weekPrem[wk] += p;
        }

        const inst = (s.instructorStartTime && s.instructorEndTime)
            ? calculateDurationMinutes(s.instructorStartTime, s.instructorEndTime)
            : 0;
        if (inst > 0) {
            instMins += inst;
            weekInst[wk] += inst;
            instShifts++;
        }

        const n = (Number(s.naltStartMinutes) || 0) + (Number(s.naltEndMinutes) || 0);
        if (n > 0) {
            naltMins += n;
            weekNalt[wk] += n;
            naltDates.add(s.date);
        }

        shiftSeries.work.push(w);
        shiftSeries.prem.push(p);
        shiftSeries.nalt.push(n);
        shiftSeries.inst.push(inst);
    });

    const carryMap = getCarryOverPremMap(shifts);
    carryMap.forEach((carryList, date) => {
        if (date.startsWith(monthKey)) {
            const dayNum = Number(date.split('-')[2]) || 1;
            const wk = Math.min(4, Math.max(0, Math.floor((dayNum - 1) / 7)));
            if (wk > lastActiveWeek) lastActiveWeek = wk;
            carryList.forEach(c => {
                premMins += c.mins;
                weekPrem[wk] += c.mins;
            });
        }
    });

    const buildSeries = (weekArr, shiftArr, total) => {
        if (!total || total <= 0) return [];
        if (lastActiveWeek >= 1) {
            return weekArr.slice(0, lastActiveWeek + 1);
        }
        // Only week 1 has shifts so far: use per-shift curve (or gentle ramp if single shift)
        if (shiftArr.length >= 2 && shiftArr.some(v => v > 0)) {
            return shiftArr.slice(-6);
        }
        return [0, Math.round(total * 0.55), total];
    };

    return {
        count: list.length,
        completedWorkCount,
        workMins,
        premMins,
        naltMins,
        naltDays: naltDates.size,
        instMins,
        instShifts,
        series: {
            work: buildSeries(weekWork, shiftSeries.work, workMins),
            prem: buildSeries(weekPrem, shiftSeries.prem, premMins),
            nalt: buildSeries(weekNalt, shiftSeries.nalt, naltMins),
            inst: buildSeries(weekInst, shiftSeries.inst, instMins)
        }
    };
}

function buildSparklineSvg(points, key, { widthVb = 100, heightPx = 24, instant = false } = {}) {
    const h = 30;
    const padX = 4;
    const padY = 4;

    if (!points || points.length < 2) {
        const y = h - 6;
        return `
            <svg class="cal-spark-svg is-empty" viewBox="0 0 ${widthVb} ${h}" style="height:${heightPx}px" preserveAspectRatio="none" aria-hidden="true">
                <line class="cal-spark-empty-line" x1="${padX}" y1="${y}" x2="${widthVb - padX}" y2="${y}" />
            </svg>
        `;
    }

    const max = Math.max(...points, 1);
    const step = (widthVb - padX * 2) / (points.length - 1);
    const coords = points.map((v, i) => [
        padX + i * step,
        h - padY - (v / max) * (h - padY * 2 - 2)
    ]);

    let lineD = `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
        const [x0, y0] = coords[i];
        const [x1, y1] = coords[i + 1];
        const cx = ((x0 + x1) / 2).toFixed(1);
        lineD += ` C ${cx} ${y0.toFixed(1)}, ${cx} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    const areaD = `${lineD} L ${last[0].toFixed(1)} ${h} L ${coords[0][0].toFixed(1)} ${h} Z`;
    const gradId = `calSparkGrad_${key}`;
    const drawnCls = instant ? ' is-drawn' : '';

    return `
        <svg class="cal-spark-svg is-${key}" viewBox="0 0 ${widthVb} ${h}" style="height:${heightPx}px" preserveAspectRatio="none" aria-hidden="true">
            <defs>
                <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="currentColor" stop-opacity="1" />
                    <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
                </linearGradient>
            </defs>
            <path class="cal-spark-area${drawnCls}" d="${areaD}" fill="url(#${gradId})" />
            <path class="cal-spark-line" d="${lineD}" />
            <circle class="cal-spark-halo${drawnCls}" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4.2" />
            <circle class="cal-spark-dot${drawnCls}" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.9" />
        </svg>
    `;
}

let summaryCounterRaf = null;
let lastSummaryAnimKey = '';

function stopSummaryCounterAnim() {
    if (summaryCounterRaf) {
        cancelAnimationFrame(summaryCounterRaf);
        summaryCounterRaf = null;
    }
}

function runSummaryCounterAnim(container) {
    stopSummaryCounterAnim();
    const els = Array.from(container.querySelectorAll('[data-count-mins]'));
    if (!els.length) return;
    const duration = 640;
    const start = performance.now();

    const step = (now) => {
        if (!container.isConnected) {
            summaryCounterRaf = null;
            return;
        }
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        els.forEach(el => {
            const target = Number(el.dataset.countMins) || 0;
            el.textContent = formatMinutesClock(Math.round(target * eased));
        });
        if (t < 1) {
            summaryCounterRaf = requestAnimationFrame(step);
        } else {
            summaryCounterRaf = null;
        }
    };
    summaryCounterRaf = requestAnimationFrame(step);
}

function attachSwipeToClose(sheetEl, closeFn) {
    attachSheetSwipeToClose(sheetEl, closeFn, sheetEl ? sheetEl.closest('.modal-backdrop') : null);
}

export function renderCalendarView(root, ctx) {
    const { calState, isInstructor = false, getShifts, onOpenAddShift, onEditShift, onDeleteShift, onNotify } = ctx;
    const isFreshMount = !root.querySelector('#calSummaryCard');
    stopSummaryCounterAnim();
    const todayYmd = getTodayYMD();

    if (!calState.monthKey) {
        calState.monthKey = todayYmd.substring(0, 7);
    }

    const shifts = getShifts();
    const overlappingIds = calculateOverlapsForShifts(shifts);
    const byDate = groupShiftsByDate(shifts, calState.monthKey);
    const carryPremMap = getCarryOverPremMap(shifts);
    const { cells } = buildCalendarCells(calState.monthKey);
    const filterActive = calState.filterKey !== 'all';
    const activeFilterObj = FILTER_OPTIONS.find(o => o.key === calState.filterKey) || { key: 'all', label: 'הכל', icon: null };

    const cellsHtml = cells.map(cell => {
        if (!cell.inMonth) {
            return `<div class="cal-cell is-outside ${cell.isSat ? 'is-sat' : ''}" aria-hidden="true"><span class="cal-day-num num">${cell.dayNum}</span></div>`;
        }

        const dayShifts = byDate.get(cell.ymd) || [];
        const dayCarryPrems = carryPremMap.get(cell.ymd) || [];
        const carryPremMins = dayCarryPrems.reduce((sum, c) => sum + c.mins, 0);
        const hasShifts = dayShifts.length > 0;
        const isToday = cell.ymd === todayYmd;

        let isMatch = true;
        if (filterActive) {
            isMatch = dayShifts.some(s => matchesCalendarFilter(s, calState.filterKey, '', overlappingIds));
            if (calState.filterKey === 'prem' && carryPremMins > 0) {
                isMatch = true;
            }
        }

        let workMins = 0, premMins = carryPremMins, naltMins = 0, instMins = 0;
        let hasActive = false, hasIssue = dayShifts.length > 1;

        dayShifts.forEach(s => {
            const active = checkIsShiftActive(s);
            if (active) hasActive = true;
            const incomplete = !active && (!s.startTime || !s.endTime);
            const overlap = overlappingIds.has(String(s.id));
            if (incomplete || overlap) hasIssue = true;

            if (s.startTime && s.endTime) workMins += calculateDurationMinutes(s.startTime, s.endTime);
            const premSeg = getShiftPremSegments(s);
            if (premSeg.current) premMins += premSeg.current.mins;
            if (s.instructorStartTime && s.instructorEndTime) instMins += calculateDurationMinutes(s.instructorStartTime, s.instructorEndTime);
            naltMins += (Number(s.naltStartMinutes) || 0) + (Number(s.naltEndMinutes) || 0);
        });

        // Cell middle metric (clean total hours, never clipped)
        let metricHtml = '';
        if (hasShifts || carryPremMins > 0) {
            if (calState.filterKey === 'prem' && premMins > 0) {
                metricHtml = `<span class="cal-metric is-prem num">${formatMinutesClock(premMins)}</span>`;
            } else if (hasShifts && calState.filterKey === 'nalt' && naltMins > 0) {
                metricHtml = `<span class="cal-metric is-nalt num">${formatMinutesClock(naltMins)}</span>`;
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

    const filterItemsHtml = FILTER_OPTIONS.map(opt => `
        <button type="button" class="filter-pop-item ${calState.filterKey === opt.key ? 'active' : ''}" data-filter="${opt.key}">
            ${opt.icon ? `<span class="icon icon-sm">${ICONS[opt.icon]}</span>` : ''}
            <span>${opt.label}</span>
        </button>
    `).join('');

    const todayMonthKey = todayYmd.substring(0, 7);
    const isOtherMonth = calState.monthKey !== todayMonthKey;
    const isFutureMonth = calState.monthKey > todayMonthKey;
    const todayDayNum = Number(todayYmd.split('-')[2]);

    const monthTotals = computeMonthSummaryData(shifts, calState.monthKey);
    const countLabel = monthTotals.count === 0
        ? 'אין משמרות'
        : (monthTotals.count === 1 ? 'משמרת אחת' : `${monthTotals.count} משמרות`);

    const showInstructorTile = Boolean(isInstructor) || monthTotals.instMins > 0;
    const summaryAnimKey = `${calState.monthKey}|${monthTotals.workMins}|${monthTotals.premMins}|${monthTotals.naltMins}|${monthTotals.instMins}|${showInstructorTile ? 1 : 0}`;
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimateSummary = !reducedMotion && (isFreshMount || summaryAnimKey !== lastSummaryAnimKey);
    lastSummaryAnimKey = summaryAnimKey;

    // Build proportional segmented bar (avoid double-counting prem inside work)
    const regularWorkMins = Math.max(0, monthTotals.workMins - monthTotals.premMins);
    const rawSegs = [
        { key: 'work', mins: regularWorkMins },
        { key: 'prem', mins: monthTotals.premMins },
        { key: 'nalt', mins: monthTotals.naltMins },
        { key: 'inst', mins: monthTotals.instMins }
    ].filter(seg => seg.mins > 0);
    const totalSegMins = rawSegs.reduce((sum, seg) => sum + seg.mins, 0);
    let segments = [];
    if (totalSegMins > 0) {
        const floored = rawSegs.map(seg => ({
            key: seg.key,
            val: Math.max(4, (seg.mins / totalSegMins) * 100)
        }));
        const flooredSum = floored.reduce((sum, s) => sum + s.val, 0);
        segments = floored.map(s => ({
            key: s.key,
            pct: Number(((s.val / flooredSum) * 100).toFixed(2))
        }));
    }

    const workSub = monthTotals.workMins === 0
        ? 'אין שעות עבודה'
        : (monthTotals.completedWorkCount > 0
            ? `ממוצע ${formatMinutesClock(Math.round(monthTotals.workMins / monthTotals.completedWorkCount))} למשמרת`
            : 'משמרת פעילה');

    const premSub = monthTotals.premMins === 0
        ? '—'
        : (monthTotals.workMins > 0
            ? `${Math.min(100, Math.round((monthTotals.premMins / monthTotals.workMins) * 100))}% מהעבודה`
            : 'פרמיה המשכית');

    const naltSub = monthTotals.naltMins === 0
        ? '—'
        : (monthTotals.naltDays === 1 ? 'ביום אחד' : `ב-${monthTotals.naltDays} ימים`);

    const instSub = monthTotals.instMins === 0
        ? '—'
        : (monthTotals.instShifts === 1 ? 'במשמרת אחת' : `ב-${monthTotals.instShifts} משמרות`);

    const renderCountVal = (mins) => {
        if (!shouldAnimateSummary || mins <= 0) return formatMinutesClock(mins);
        return '0:00';
    };

    const countAttr = (mins) => (shouldAnimateSummary && mins > 0 ? ` data-count-mins="${mins}"` : '');
    const animTileCls = shouldAnimateSummary ? ' is-anim' : '';

    const workEmpty = monthTotals.workMins === 0;
    const heroWorkHtml = `
        <div class="cal-sum-hero is-work${workEmpty ? ' is-empty' : ''}${animTileCls}" style="--tile-delay:0ms">
            <div class="cal-sum-hero-info">
                <div class="cal-sum-tile-head">
                    <span class="cal-sum-dot"></span>
                    <span class="cal-sum-label">עבודה</span>
                </div>
                <div class="cal-sum-hero-val num"${countAttr(monthTotals.workMins)}>${renderCountVal(monthTotals.workMins)}</div>
                <div class="cal-sum-sub">${escapeReportHtml(workSub)}</div>
            </div>
            <div class="cal-sum-hero-spark">
                ${buildSparklineSvg(monthTotals.series.work, 'work', { widthVb: 150, heightPx: 34, instant: !shouldAnimateSummary })}
            </div>
        </div>
    `;

    const bottomMetrics = [
        { key: 'prem', label: 'פרמיה', mins: monthTotals.premMins, sub: premSub, series: monthTotals.series.prem },
        { key: 'nalt', label: 'נל״ת', mins: monthTotals.naltMins, sub: naltSub, series: monthTotals.series.nalt }
    ];
    if (showInstructorTile) {
        bottomMetrics.push({
            key: 'inst',
            label: 'הדרכה',
            mins: monthTotals.instMins,
            sub: instSub,
            series: monthTotals.series.inst
        });
    }

    const bottomTilesHtml = bottomMetrics.map((m, idx) => {
        const isEmpty = m.mins === 0;
        return `
            <div class="cal-sum-tile is-${m.key}${isEmpty ? ' is-empty' : ''}${animTileCls}" style="--tile-delay:${(idx + 1) * 65}ms">
                <div class="cal-sum-tile-top">
                    <div class="cal-sum-tile-head is-split">
                        <span class="cal-sum-label">${m.label}</span>
                        <span class="cal-sum-dot"></span>
                    </div>
                    <div class="cal-sum-val num"${countAttr(m.mins)}>${renderCountVal(m.mins)}</div>
                    <div class="cal-sum-sub">${escapeReportHtml(m.sub)}</div>
                </div>
                <div class="cal-sum-spark-wrap">
                    ${buildSparklineSvg(m.series, m.key, { widthVb: showInstructorTile ? 120 : 160, heightPx: 24, instant: !shouldAnimateSummary })}
                </div>
            </div>
        `;
    }).join('');

    const segBarHtml = `
        <div class="cal-seg-bar${segments.length ? '' : ' is-empty'}${shouldAnimateSummary && segments.length ? ' is-sheen' : ''}" aria-hidden="true">
            ${segments.map((seg, idx) => `
                <div class="cal-seg-fill is-${seg.key}"
                     data-target-w="${seg.pct}%"
                     style="width:${shouldAnimateSummary ? '0%' : `${seg.pct}%`}; transition-delay:${idx * 70}ms;"></div>
            `).join('')}
        </div>
    `;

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
                    ${isOtherMonth ? `
                    <button type="button" class="cal-today-pill is-header" id="btnCalReturnToday" aria-label="חזרה להיום (${todayDayNum})" title="חזרה להיום">
                        ${isFutureMonth ? `<span class="cal-today-dir-arrow">${ICONS.chevronRight}</span>` : ''}
                        <span class="cal-today-icon num">${todayDayNum}</span>
                        ${!isFutureMonth ? `<span class="cal-today-dir-arrow">${ICONS.chevronLeft}</span>` : ''}
                    </button>` : ''}
                </div>

                <div class="cal-header-actions">
                    ${filterActive ? `
                    <button type="button" class="active-filter-pill" id="btnClearActiveFilter" title="בטל סינון: ${escapeReportHtml(activeFilterObj.label)}" aria-label="בטל סינון: ${escapeReportHtml(activeFilterObj.label)}">
                        ${activeFilterObj.icon ? `<span class="icon icon-sm">${ICONS[activeFilterObj.icon]}</span>` : `<span>${escapeReportHtml(activeFilterObj.label)}</span>`}
                        <span class="icon icon-sm">${ICONS.x}</span>
                    </button>` : ''}

                    <div class="cal-filter-anchor">
                        <button type="button" class="icon-btn cal-action-btn ${calState.filterOpen || filterActive ? 'is-active' : ''}" id="btnCalFilter" aria-label="סינון משמרות" title="סינון">
                            <span class="icon icon-md">${ICONS.filter}</span>
                            ${filterActive ? '<span class="action-active-dot"></span>' : ''}
                        </button>
                        ${calState.filterOpen ? `
                        <div class="cal-popover-backdrop" id="calFilterBackdrop"></div>
                        <div class="cal-filter-popover" role="menu" aria-label="בחירת מסנן">
                            <div class="cal-filter-popover-title">סינון לוח</div>
                            <div class="cal-filter-popover-grid" id="calFilterPopoverGrid">${filterItemsHtml}</div>
                        </div>
                        ` : ''}
                    </div>
                </div>
            </div>

            <div class="card cal-board-card" id="calBoardCard">
                <div class="cal-weekdays">
                    ${WEEKDAYS_HE.map((d, idx) => `<div class="cal-weekday ${idx === 6 ? 'is-sat' : ''}">${d}</div>`).join('')}
                </div>
                <div class="cal-grid">
                    ${cellsHtml}
                </div>
            </div>

            <div class="card cal-summary-card" id="calSummaryCard">
                <div class="cal-summary-head">
                    <div class="cal-summary-title-group">
                        <span class="cal-summary-title">סיכום חודשי</span>
                        <span class="cal-summary-count-pill">${escapeReportHtml(countLabel)}</span>
                    </div>
                    <button type="button" class="cal-pdf-btn" id="btnCalExportPdf" ${monthTotals.count === 0 ? 'disabled' : ''} aria-label="הפקת דוח חודשי PDF">
                        <span class="icon icon-sm">${ICONS.share}</span>
                        <span>דוח PDF</span>
                    </button>
                </div>
                ${segBarHtml}
                <div class="cal-sum-body">
                    ${heroWorkHtml}
                    <div class="cal-sum-subgrid ${showInstructorTile ? 'cols-3' : 'cols-2'}">
                        ${bottomTilesHtml}
                    </div>
                </div>
            </div>
        </section>
    `;

    // Wire month navigation
    root.querySelector('#btnCalPrev').addEventListener('click', () => {
        calState.monthKey = shiftMonthKey(calState.monthKey, -1);
        renderCalendarView(root, ctx);
    });
    root.querySelector('#btnCalNext').addEventListener('click', () => {
        calState.monthKey = shiftMonthKey(calState.monthKey, 1);
        renderCalendarView(root, ctx);
    });
    root.querySelector('#btnCalMonthPicker').addEventListener('click', () => {
        openMonthPickerSheet(calState, shifts, (newMk) => {
            calState.monthKey = newMk;
            renderCalendarView(root, ctx);
        });
    });

    const returnTodayBtn = root.querySelector('#btnCalReturnToday');
    if (returnTodayBtn) {
        returnTodayBtn.addEventListener('click', () => {
            calState.monthKey = todayMonthKey;
            calState.filterOpen = false;
            renderCalendarView(root, ctx);
        });
    }

    // Wire Spotlight filter popover
    root.querySelector('#btnCalFilter').addEventListener('click', (e) => {
        e.stopPropagation();
        calState.filterOpen = !calState.filterOpen;
        renderCalendarView(root, ctx);
    });

    const clearPill = root.querySelector('#btnClearActiveFilter');
    if (clearPill) {
        clearPill.addEventListener('click', () => {
            calState.filterKey = 'all';
            calState.filterOpen = false;
            renderCalendarView(root, ctx);
        });
    }

    if (calState.filterOpen) {
        const backdrop = root.querySelector('#calFilterBackdrop');
        if (backdrop) {
            backdrop.addEventListener('click', () => {
                calState.filterOpen = false;
                renderCalendarView(root, ctx);
            });
        }
        root.querySelectorAll('#calFilterPopoverGrid .filter-pop-item').forEach(btn => {
            btn.addEventListener('click', () => {
                calState.filterKey = calState.filterKey === btn.dataset.filter ? 'all' : btn.dataset.filter;
                calState.filterOpen = false;
                renderCalendarView(root, ctx);
            });
        });
    }

    // Animate segmented bar, SVG sparklines, and counters smoothly into place
    const summaryCard = root.querySelector('#calSummaryCard');
    if (summaryCard && shouldAnimateSummary) {
        const sparkLines = Array.from(summaryCard.querySelectorAll('.cal-spark-line'));
        sparkLines.forEach((path, idx) => {
            const len = Math.ceil(path.getTotalLength());
            path.style.transition = 'none';
            path.style.strokeDasharray = `${len}`;
            path.style.strokeDashoffset = `${len}`;
            path.dataset.idx = String(idx);
        });

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                if (!summaryCard.isConnected) return;
                summaryCard.querySelectorAll('.cal-seg-fill[data-target-w]').forEach(el => {
                    el.style.width = el.dataset.targetW;
                });
                sparkLines.forEach(path => {
                    const delay = 90 + Number(path.dataset.idx) * 95;
                    path.style.transition = `stroke-dashoffset 0.70s cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`;
                    path.style.strokeDashoffset = '0';
                });
                summaryCard.querySelectorAll('.cal-spark-area, .cal-spark-dot, .cal-spark-halo').forEach(el => {
                    el.classList.add('is-drawn');
                });
            });
        });

        runSummaryCounterAnim(summaryCard);
    }

    // Wire inline Monthly PDF export button
    const exportPdfBtn = root.querySelector('#btnCalExportPdf');
    if (exportPdfBtn) {
        exportPdfBtn.addEventListener('click', () => {
            exportMonthReport(getShifts(), calState.monthKey, onNotify);
        });
    }

    // Wire Day clicks -> Day Detail Bottom Sheet
    root.querySelectorAll('.cal-cell[data-ymd]').forEach(cellBtn => {
        cellBtn.addEventListener('click', () => {
            openDayDetailSheet(cellBtn.dataset.ymd, ctx, () => renderCalendarView(root, ctx));
        });
    });

    // Horizontal swipe on calendar board to switch months (prevent horizontal scroll lock on iOS)
    const board = root.querySelector('#calBoardCard');
    if (board) {
        let sx = 0, sy = 0, isHorizontal = false;
        board.addEventListener('touchstart', e => {
            if (!e.touches || e.touches.length !== 1) return;
            sx = e.touches[0].clientX;
            sy = e.touches[0].clientY;
            isHorizontal = false;
        }, { passive: true });
        board.addEventListener('touchmove', e => {
            if (!e.touches || e.touches.length !== 1) return;
            const dx = Math.abs(e.touches[0].clientX - sx);
            const dy = Math.abs(e.touches[0].clientY - sy);
            if (!isHorizontal && dx > 10 && dx > dy * 1.2) {
                isHorizontal = true;
            }
            if (isHorizontal && e.cancelable) {
                e.preventDefault();
            }
        }, { passive: false });
        board.addEventListener('touchend', e => {
            if (!e.changedTouches || !e.changedTouches.length) return;
            const dx = e.changedTouches[0].clientX - sx;
            const dy = e.changedTouches[0].clientY - sy;
            if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.35) {
                const delta = dx > 0 ? 1 : -1;
                calState.monthKey = shiftMonthKey(calState.monthKey, delta);
                requestAnimationFrame(() => renderCalendarView(root, ctx));
            }
            isHorizontal = false;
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

let isDaySheetClosing = false;

function openDayDetailSheet(ymd, ctx, onRefreshCalendar) {
    if (isDaySheetClosing) return;
    const existing = document.getElementById('dayDetailSheet');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'dayDetailSheet';
    overlay.className = 'modal-backdrop';
    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        isDaySheetClosing = true;
        overlay.classList.remove('open');
        overlay.classList.add('closing');
        document.body.classList.remove('no-scroll');
        setTimeout(() => {
            overlay.remove();
            isDaySheetClosing = false;
        }, 240);
    };

    const renderContent = () => {
        const allShifts = ctx.getShifts();
        const overlappingIds = calculateOverlapsForShifts(allShifts);
        const carryPrems = getCarryOverPremMap(allShifts).get(ymd) || [];
        const dayShifts = allShifts
            .filter(s => s.date === ymd)
            .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

        let bodyHtml = '';
        if (dayShifts.length === 0 && carryPrems.length === 0) {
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
            const carryHtml = carryPrems.map(c => `
                <div class="day-carry-card">
                    <span class="detail-icon is-prem"><span class="icon icon-md">${ICONS.star}</span></span>
                    <div class="detail-text" style="flex:1; min-width:0;">
                        <span class="detail-label">פרמיה המשכית (מ-${escapeReportHtml(formatDateDMY(c.fromDate))})</span>
                        <span class="detail-val num">${escapeReportHtml(`${c.start} – ${c.end} (${formatMinutesToDisplay(c.mins)})`)}</span>
                    </div>
                    <span class="mini-chip chip-prem">פוצל ב-00:00</span>
                </div>
            `).join('');

            const shiftsHtml = dayShifts.map(s => {
                const isActive = checkIsShiftActive(s);
                const isIncomplete = !isActive && (!s.startTime || !s.endTime);
                const isOverlap = overlappingIds.has(String(s.id));
                const period = getPeriodMeta(s.startTime, s.endTime);

                const workMins = (s.startTime && s.endTime) ? calculateDurationMinutes(s.startTime, s.endTime) : 0;
                const premSeg = getShiftPremSegments(s);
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
                if (premSeg.isSplit) {
                    const fullTag = s.fullPrem ? ' • מלאה' : '';
                    const nextLabel = premSeg.next ? `המשך ב-${formatDateDMY(premSeg.next.date)}` : '';
                    const rangeText = premSeg.current
                        ? `${premSeg.current.start} – ${premSeg.current.end} (${formatMinutesToDisplay(premSeg.current.mins)})`
                        : `המשך מלא ב-${formatDateDMY(premSeg.next.date)} (${premSeg.next.start}–${premSeg.next.end})`;
                    detailRows.push(`
                        <div class="detail-row">
                            <span class="detail-icon is-prem"><span class="icon icon-md">${ICONS.star}</span></span>
                            <div class="detail-text">
                                <span class="detail-label">פרמיה${fullTag} · פוצל ב-00:00 (${escapeReportHtml(nextLabel)})</span>
                                <span class="detail-val num">${escapeReportHtml(rangeText)}</span>
                            </div>
                        </div>
                    `);
                } else if (premMins > 0 || s.premStartTime || s.premEndTime) {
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

                const trips = Array.isArray(s.trips)
                    ? s.trips.filter(t => t && (
                        String(t.driver || '').trim() ||
                        String(t.helper || '').trim() ||
                        String(t.length || '').trim() ||
                        String(t.weight || '').trim() ||
                        String(t.cars || '').trim()
                    ))
                    : [];
                if (trips.length > 0) {
                    const tripLines = trips.map((t, idx) => {
                        const crewParts = [];
                        if (String(t.driver || '').trim()) crewParts.push(`נהג: ${escapeReportHtml(String(t.driver).trim())}`);
                        if (String(t.helper || '').trim()) crewParts.push(`עוזר: ${escapeReportHtml(String(t.helper).trim())}`);
                        const specParts = [];
                        if (String(t.length || '').trim()) specParts.push(`${escapeReportHtml(String(t.length).trim())} מטר`);
                        if (String(t.weight || '').trim()) specParts.push(`${escapeReportHtml(String(t.weight).trim())} טון`);
                        if (String(t.cars || '').trim()) specParts.push(`${escapeReportHtml(String(t.cars).trim())} קרונות`);

                        const dirPrefix = trips.length > 1
                            ? `<span class="detail-trip-dir">כיוון ${idx + 1}:</span> `
                            : '';
                        const mainLine = crewParts.length > 0
                            ? `<div>${dirPrefix}${crewParts.join(' · ')}</div>`
                            : (trips.length > 1 ? `<div>${dirPrefix}</div>` : '');
                        const specLine = specParts.length > 0
                            ? `<div class="detail-trip-specs">${specParts.join(' · ')}</div>`
                            : '';
                        return `<div class="detail-trip-item">${mainLine}${specLine}</div>`;
                    }).join('');

                    const tripTitle = trips.length > 1 ? `צוות ורכבת (${trips.length} כיוונים)` : 'צוות ורכבת';
                    detailRows.push(`
                        <div class="detail-row">
                            <span class="detail-icon is-train"><span class="icon icon-md">${ICONS.train}</span></span>
                            <div class="detail-text">
                                <span class="detail-label">${tripTitle}</span>
                                <div class="detail-val detail-trip-lines">${tripLines}</div>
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
            }).join('');
            bodyHtml = `<div class="day-shifts-stack">${carryHtml}${shiftsHtml}</div>`;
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

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        overlay.classList.remove('open');
        overlay.classList.add('closing');
        document.body.classList.remove('no-scroll');
        if (typeof onClose === 'function') onClose();
        setTimeout(() => overlay.remove(), 230);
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
