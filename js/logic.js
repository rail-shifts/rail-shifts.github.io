// Pure business logic for RailShift v2 (time math, shift classification, overlaps,
// validation including instructor prem, sync conflict analysis, and report data/PDF).

export const HEBREW_MONTHS = [
    'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
];

export function timeToMinutes(timeStr) {
    if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return 0;
    return h * 60 + m;
}

export function calculateDurationMinutes(start, end) {
    if (!start || !end) return 0;
    const [h1, m1] = start.split(':').map(Number);
    const [h2, m2] = end.split(':').map(Number);
    let diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diff < 0) diff += 1440;
    return diff;
}

export function calculateDuration(start, end) {
    if (!start || !end) return '--';
    const diff = calculateDurationMinutes(start, end);
    const hours = Math.floor(diff / 60);
    const mins = diff % 60;
    if (hours === 0 && mins === 0) return '0 דק׳';
    if (mins === 0) return hours + ' שעות';
    if (hours === 0) return mins + ' דק׳';
    return hours + ' שעות ו-' + mins + ' דק׳';
}

export function formatMinutesToDisplay(mins) {
    if (!mins || mins <= 0) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

export function formatMinutesToHM(mins) {
    if (!mins || mins <= 0) return '0 שעות';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return m + ' דק׳';
    if (m === 0) return h + ' שעות';
    return h + ':' + String(m).padStart(2, '0');
}

// Uniform H:MM clock format for summaries and calendar cells (e.g., 108:01, 29:00, 0:00)
export function formatMinutesClock(mins) {
    if (!mins || mins <= 0) return '0:00';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h + ':' + String(m).padStart(2, '0');
}

// Evaluates whether a shift matches the active calendar Spotlight filter & text query
export function matchesCalendarFilter(shift, filterKey = 'all', rawQuery = '', overlappingIds = null) {
    if (!shift) return false;

    if (filterKey && filterKey !== 'all') {
        if (filterKey === 'prem') {
            if (!shift.premStartTime || !shift.premEndTime) return false;
        } else if (filterKey === 'nalt') {
            const nalt = (Number(shift.naltStartMinutes) || 0) + (Number(shift.naltEndMinutes) || 0);
            if (nalt <= 0) return false;
        } else if (filterKey === 'morning' || filterKey === 'noon' || filterKey === 'night') {
            if (getShiftTypeByStart(shift.startTime, shift.endTime) !== filterKey) return false;
        } else if (filterKey === 'notes') {
            if (!shift.notes || !shift.notes.trim()) return false;
        } else if (filterKey === 'issues') {
            const isOverlap = Boolean(overlappingIds && overlappingIds.has(String(shift.id)));
            const isActive = checkIsShiftActive(shift);
            const isIncomplete = !isActive && (!shift.startTime || !shift.endTime);
            if (!isOverlap && !isIncomplete) return false;
        }
    }

    const q = (rawQuery || '').trim().toLowerCase();
    if (q) {
        const hay = [
            shift.siddur || '',
            shift.notes || '',
            shift.date || '',
            formatDateDMY(shift.date),
            shift.startTime || '',
            shift.endTime || ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
    }

    return true;
}

export function addMinutesToTime(timeStr, minsToAdd) {
    if (!timeStr) return '--:--';
    const [h, m] = timeStr.split(':').map(Number);
    let total = h * 60 + m + minsToAdd;
    total = ((total % 1440) + 1440) % 1440;
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}

export function subtractMinutesFromTime(timeStr, minsToSub) {
    return addMinutesToTime(timeStr, -minsToSub);
}

// Computes actual clock ranges for NALT within shift bounds:
// - Outbound (הלוך): from shift startTime forward by naltStartMinutes
// - Return (חזור): from shift endTime backward by naltEndMinutes
export function getNaltRanges(shift) {
    if (!shift) return { startRange: null, endRange: null, totalMinutes: 0 };
    const startMins = Number(shift.naltStartMinutes) || 0;
    const endMins = Number(shift.naltEndMinutes) || 0;

    const startRange = startMins > 0
        ? {
            mins: startMins,
            start: shift.startTime || '',
            end: shift.startTime ? addMinutesToTime(shift.startTime, startMins) : ''
        }
        : null;

    const endRange = endMins > 0
        ? {
            mins: endMins,
            start: shift.endTime ? subtractMinutesFromTime(shift.endTime, endMins) : '',
            end: shift.endTime || ''
        }
        : null;

    return { startRange, endRange, totalMinutes: startMins + endMins };
}

export function parseInputToMinutes(val) {
    if (!val) return 0;
    const str = String(val).trim();
    if (str.includes(':')) {
        const parts = str.split(':');
        const h = parseInt(parts[0], 10) || 0;
        const m = parseInt(parts[1], 10) || 0;
        return Math.min(720, h * 60 + m);
    }
    const digits = str.replace(/\D/g, '');
    if (!digits) return 0;
    if (digits.length === 1) return Math.min(720, parseInt(digits, 10) * 60);
    if (digits.length === 2) {
        const num = parseInt(digits, 10);
        return num <= 12 ? num * 60 : num;
    }
    if (digits.length === 3) {
        const h = parseInt(digits.substring(0, 1), 10);
        const m = parseInt(digits.substring(1, 3), 10);
        return Math.min(720, h * 60 + m);
    }
    const h = parseInt(digits.substring(0, 2), 10);
    const m = parseInt(digits.substring(2, 4), 10);
    return Math.min(720, h * 60 + m);
}

// Continuous 24h shift classification:
// Base (startTime only): morning 03:00-09:59 | noon 10:00-17:59 | night 18:00-02:59
// Smart border refinements when endTime is provided:
// 1. 02:30-02:59 -> morning if shift midpoint >= 06:00 (e.g. 02:40-10:00), else night (e.g. 02:30-06:30)
// 2. 16:00-17:59 -> night if shift midpoint >= 21:30 (e.g. 17:40-02:00), else noon
// 3. 18:00-22:59 -> noon if shift ends before 23:00 on the same evening (e.g. 18:00-22:30)
export function getShiftTypeByStart(startTime, endTime = '') {
    if (!startTime || !startTime.includes(':')) return '';
    const sMins = timeToMinutes(startTime);
    if (isNaN(sMins)) return '';

    if (endTime && endTime.includes(':')) {
        const eRaw = timeToMinutes(endTime);
        if (!isNaN(eRaw) && eRaw !== sMins) {
            const crossesMidnight = eRaw < sMins;
            const eMins = crossesMidnight ? eRaw + 1440 : eRaw;
            const midMins = sMins + (eMins - sMins) / 2;

            if (sMins >= 150 && sMins < 180 && midMins >= 360) return 'morning';
            if (sMins >= 960 && sMins < 1080 && midMins >= 1290) return 'night';
            if (sMins >= 1080 && !crossesMidnight && eRaw < 1380) return 'noon';
        }
    }

    if (sMins >= 180 && sMins < 600) return 'morning';
    if (sMins >= 600 && sMins < 1080) return 'noon';
    return 'night';
}

export function calculateFullPremTimes(startStr, endStr) {
    if (!startStr) return { start: '', end: '' };
    if (endStr && startStr === endStr) return { start: '', end: '' };

    const sMins = timeToMinutes(startStr);
    const pStart = formatMinutesToDisplay(sMins % 1440) || '00:00';
    if (!endStr) return { start: pStart, end: '' };

    let eMins = timeToMinutes(endStr);
    if (eMins <= sMins) eMins += 1440;
    if (eMins - sMins > 720) eMins = sMins + 720;

    const pEnd = formatMinutesToDisplay(eMins % 1440) || '00:00';
    return { start: pStart, end: pEnd };
}

function isSaturdayOrMonthEnd(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return { isSat: false, isMonthEnd: false, shouldSplit: false };
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const isSat = dt.getDay() === 6;
    const isMonthEnd = d === new Date(y, m, 0).getDate();
    return { isSat, isMonthEnd, shouldSplit: isSat || isMonthEnd };
}

function getNextYMD(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, m - 1, d + 1);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

export function getShiftPremSegments(shift) {
    if (!shift || !shift.date || !shift.premStartTime || !shift.premEndTime) {
        return { current: null, next: null, isSplit: false, isSat: false, isMonthEnd: false };
    }
    const totalMins = calculateDurationMinutes(shift.premStartTime, shift.premEndTime);
    if (totalMins <= 0) {
        return { current: null, next: null, isSplit: false, isSat: false, isMonthEnd: false };
    }

    const { isSat, isMonthEnd, shouldSplit } = isSaturdayOrMonthEnd(shift.date);
    if (!shouldSplit) {
        return {
            current: { start: shift.premStartTime, end: shift.premEndTime, mins: totalMins },
            next: null,
            isSplit: false,
            isSat,
            isMonthEnd
        };
    }

    const pStart = timeToMinutes(shift.premStartTime);
    const pEnd = timeToMinutes(shift.premEndTime);

    // Case 1: Premium crosses 00:00 (e.g. 18:00 -> 06:00)
    if (pEnd < pStart && shift.premEndTime !== '00:00') {
        const beforeMins = 1440 - pStart;
        const afterMins = pEnd;
        const nextDate = getNextYMD(shift.date);
        return {
            current: beforeMins > 0 ? { start: shift.premStartTime, end: '00:00', mins: beforeMins } : null,
            next: afterMins > 0 ? {
                date: nextDate,
                fromDate: shift.date,
                start: '00:00',
                end: shift.premEndTime,
                mins: afterMins,
                isSat,
                isMonthEnd
            } : null,
            isSplit: true,
            isSat,
            isMonthEnd
        };
    }

    // Case 2: Night shift crosses 00:00 and manual premium is entirely after midnight (e.g. shift 18:00-06:00, prem 01:00-05:00)
    if (shift.startTime && shift.endTime) {
        const sStart = timeToMinutes(shift.startTime);
        const sEnd = timeToMinutes(shift.endTime);
        if (sEnd <= sStart && pStart < sStart && pEnd > pStart && pEnd <= sEnd) {
            return {
                current: null,
                next: {
                    date: getNextYMD(shift.date),
                    fromDate: shift.date,
                    start: shift.premStartTime,
                    end: shift.premEndTime,
                    mins: totalMins,
                    isSat,
                    isMonthEnd
                },
                isSplit: true,
                isSat,
                isMonthEnd
            };
        }
    }

    return {
        current: { start: shift.premStartTime, end: shift.premEndTime, mins: totalMins },
        next: null,
        isSplit: false,
        isSat,
        isMonthEnd
    };
}

export function getCarryOverPremMap(shifts) {
    const map = new Map();
    (shifts || []).forEach(s => {
        const seg = getShiftPremSegments(s);
        if (seg.next && seg.next.date) {
            if (!map.has(seg.next.date)) map.set(seg.next.date, []);
            map.get(seg.next.date).push({
                ...seg.next,
                shiftId: s.id,
                siddur: s.siddur || ''
            });
        }
    });
    return map;
}

export function checkIsShiftActive(shift, currentTimeMs = Date.now()) {
    if (!shift || !shift.startTime || shift.endTime || !shift.date) return false;
    const MAX_SHIFT_MS = 12.5 * 60 * 60 * 1000;
    const [y, m, d] = shift.date.split('-').map(Number);
    const [sh, sm] = shift.startTime.split(':').map(Number);
    const startEpoch = new Date(y, m - 1, d, sh, sm, 0).getTime();
    const elapsed = currentTimeMs - startEpoch;
    return elapsed >= -60000 && elapsed <= MAX_SHIFT_MS;
}

export function calculateOverlapsForShifts(shiftsList) {
    const overlappingIds = new Set();
    const intervals = [];

    (shiftsList || []).forEach(shift => {
        if (!shift.date || !shift.startTime) return;
        const [y, m, d] = shift.date.split('-').map(Number);
        const [sh, sm] = shift.startTime.split(':').map(Number);
        const startEpoch = new Date(y, m - 1, d, sh, sm, 0).getTime();
        let endEpoch;

        if (shift.endTime) {
            const [eh, em] = shift.endTime.split(':').map(Number);
            const endDate = new Date(y, m - 1, d, eh, em, 0);
            if (endDate.getTime() <= startEpoch) endDate.setDate(endDate.getDate() + 1);
            endEpoch = endDate.getTime();
        } else {
            endEpoch = startEpoch + 12.5 * 60 * 60 * 1000;
        }
        intervals.push({ id: String(shift.id), start: startEpoch, end: endEpoch });
    });

    for (let i = 0; i < intervals.length; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
            if (Math.max(intervals[i].start, intervals[j].start) < Math.min(intervals[i].end, intervals[j].end)) {
                overlappingIds.add(intervals[i].id);
                overlappingIds.add(intervals[j].id);
            }
        }
    }
    return overlappingIds;
}

function validateSubRangeWithinShift(subStart, subEnd, adjustedSStart, adjustedSEnd, label) {
    let startInvalid = false;
    let endInvalid = false;
    let errorMsg = '';

    if (subStart) {
        let pStartMins = timeToMinutes(subStart);
        while (pStartMins < adjustedSStart) pStartMins += 1440;
        if (pStartMins < adjustedSStart || pStartMins > adjustedSEnd) {
            startInvalid = true;
            errorMsg = `תחילת ה${label} חורגת מהמשמרת`;
        }
    }
    if (subEnd) {
        let pEndMins = timeToMinutes(subEnd);
        while (pEndMins < adjustedSStart) pEndMins += 1440;
        if (pEndMins > adjustedSEnd) {
            endInvalid = true;
            errorMsg = `סיום ה${label} חורג מהמשמרת`;
        }
    }
    if (subStart && subEnd) {
        let pStartMins = timeToMinutes(subStart);
        while (pStartMins < adjustedSStart) pStartMins += 1440;
        let pEndMins = timeToMinutes(subEnd);
        while (pEndMins < adjustedSStart) pEndMins += 1440;
        let subDuration = pEndMins - pStartMins;
        if (subDuration < 0) subDuration += 1440;
        const shiftDuration = adjustedSEnd - adjustedSStart;
        if (subDuration > shiftDuration + 2 || subDuration === 0) {
            startInvalid = true;
            endInvalid = true;
            errorMsg = `זמני ה${label} שגויים`;
        }
    }
    return { startInvalid, endInvalid, errorMsg };
}

export function validateShiftInput({
    shiftStart = '',
    shiftEnd = '',
    premStart = '',
    premEnd = '',
    instructorStart = '',
    instructorEnd = ''
} = {}) {
    let startInvalid = false;
    let endInvalid = false;
    let bothEmptyInvalid = false;
    let shiftError = '';

    if (!shiftStart && !shiftEnd) {
        startInvalid = true;
        endInvalid = true;
        bothEmptyInvalid = true;
        shiftError = 'חסרה שעת כניסה או יציאה';
    } else if (shiftStart && shiftEnd && shiftStart === shiftEnd) {
        startInvalid = true;
        endInvalid = true;
        shiftError = 'שעות כניסה ויציאה זהות';
    } else if (shiftStart && shiftEnd) {
        let sStart = timeToMinutes(shiftStart);
        let sEnd = timeToMinutes(shiftEnd);
        if (sEnd <= sStart) sEnd += 1440;
        if (sEnd - sStart > 780) {
            startInvalid = true;
            endInvalid = true;
            shiftError = 'חריגה מ-13 שעות';
        }
    }

    let adjustedSStart = timeToMinutes(shiftStart);
    let adjustedSEnd = shiftEnd ? timeToMinutes(shiftEnd) : adjustedSStart + 1440;
    if (shiftStart && shiftEnd && adjustedSEnd <= adjustedSStart) adjustedSEnd += 1440;
    if (!shiftStart && shiftEnd) adjustedSStart = adjustedSEnd - 1440;

    const hasShiftBounds = Boolean(shiftStart || shiftEnd);
    const premRes = hasShiftBounds
        ? validateSubRangeWithinShift(premStart, premEnd, adjustedSStart, adjustedSEnd, 'פרמיה')
        : { startInvalid: false, endInvalid: false, errorMsg: '' };
    const instRes = hasShiftBounds
        ? validateSubRangeWithinShift(instructorStart, instructorEnd, adjustedSStart, adjustedSEnd, 'הדרכה')
        : { startInvalid: false, endInvalid: false, errorMsg: '' };

    return {
        valid: !startInvalid && !endInvalid && !premRes.startInvalid && !premRes.endInvalid && !instRes.startInvalid && !instRes.endInvalid,
        startInvalid,
        endInvalid,
        bothEmptyInvalid,
        premStartInvalid: premRes.startInvalid,
        premEndInvalid: premRes.endInvalid,
        instructorStartInvalid: instRes.startInvalid,
        instructorEndInvalid: instRes.endInvalid,
        shiftError,
        premError: premRes.errorMsg,
        instructorError: instRes.errorMsg
    };
}

export function formatMonthName(mk) {
    if (!mk || !mk.includes('-')) return mk || '';
    const [y, m] = mk.split('-');
    return (HEBREW_MONTHS[parseInt(m, 10) - 1] || '') + ' ' + y;
}

export function formatDateDMY(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
}

export function autoSortShiftsArray(arr) {
    return arr.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        return (b.startTime || '00:00').localeCompare(a.startTime || '00:00');
    });
}

// Same-user background merge (preserves active/fresh local shift alongside cloud)
export function mergeCloudAndLocalShifts(cloudShifts = [], localShifts = [], nowMs = Date.now()) {
    const localMap = new Map();
    (localShifts || []).forEach(s => {
        if (s && s.id) localMap.set(String(s.id), s);
    });

    const cloudIds = new Set();
    const extraLocalShifts = [];
    const merged = (cloudShifts || []).map(cs => {
        if (!cs || !cs.id) return cs;
        const id = String(cs.id);
        cloudIds.add(id);
        const ls = localMap.get(id);
        if (!ls) return cs;

        const localClosedCloudOpen = Boolean(ls.endTime && !cs.endTime);
        const localNewer = Number(ls.updatedAt || 0) > Number(cs.updatedAt || 0);
        if (localClosedCloudOpen || localNewer) {
            extraLocalShifts.push(ls);
            return ls;
        }
        return cs;
    });

    (localShifts || []).forEach(s => {
        if (!s || !s.id || cloudIds.has(String(s.id))) return;
        const isActive = Boolean(s.startTime && !s.endTime);
        const isRecent = Boolean(
            (s.startTimestamp && (nowMs - s.startTimestamp < 300000)) ||
            (s.updatedAt && (nowMs - s.updatedAt < 300000))
        );
        if (isActive || isRecent) {
            extraLocalShifts.push(s);
            merged.unshift(s);
        }
    });

    return { mergedShifts: merged, extraLocalShifts };
}

function shiftContentSignature(s) {
    return JSON.stringify([
        s.date || '',
        s.startTime || '',
        s.endTime || '',
        (s.siddur || '').trim(),
        Number(s.naltStartMinutes) || 0,
        Number(s.naltEndMinutes) || 0,
        s.premStartTime || '',
        s.premEndTime || '',
        s.instructorStartTime || '',
        s.instructorEndTime || '',
        (s.notes || '').trim()
    ]);
}

// Analyzes differences between local (e.g. guest) shifts and cloud shifts upon login.
// Returns:
//   { type: 'identical' | 'cloud_only' | 'local_only' | 'shift_conflicts' | 'count_diff',
//     conflicts: [{ local, cloud }],
//     onlyLocal: [...],
//     onlyCloud: [...],
//     common: [...] }
export function analyzeSyncConflicts(cloudShifts = [], localShifts = []) {
    const cloudList = Array.isArray(cloudShifts) ? cloudShifts : [];
    const localList = Array.isArray(localShifts) ? localShifts : [];

    if (cloudList.length === 0 && localList.length === 0) {
        return { type: 'identical', conflicts: [], onlyLocal: [], onlyCloud: [], common: [] };
    }
    if (localList.length === 0) {
        return { type: 'cloud_only', conflicts: [], onlyLocal: [], onlyCloud: [...cloudList], common: [] };
    }
    if (cloudList.length === 0) {
        return { type: 'local_only', conflicts: [], onlyLocal: [...localList], onlyCloud: [], common: [] };
    }

    const matchedCloudIds = new Set();
    const matchedLocalIds = new Set();
    const common = [];
    const conflicts = [];

    // 1. Match by identical ID
    const cloudById = new Map(cloudList.map(s => [String(s.id), s]));
    localList.forEach(local => {
        const cloud = cloudById.get(String(local.id));
        if (cloud) {
            matchedLocalIds.add(String(local.id));
            matchedCloudIds.add(String(cloud.id));
            if (shiftContentSignature(local) === shiftContentSignature(cloud)) {
                common.push(cloud);
            } else {
                conflicts.push({ local, cloud });
            }
        }
    });

    // 2. Match remaining shifts on the same date (identical content => common, different hours/details => conflict)
    const remainingLocal = localList.filter(s => !matchedLocalIds.has(String(s.id)));
    const remainingCloud = cloudList.filter(s => !matchedCloudIds.has(String(s.id)));

    remainingLocal.forEach(local => {
        const exactCloud = remainingCloud.find(c => !matchedCloudIds.has(String(c.id)) && shiftContentSignature(c) === shiftContentSignature(local));
        if (exactCloud) {
            matchedLocalIds.add(String(local.id));
            matchedCloudIds.add(String(exactCloud.id));
            common.push(exactCloud);
            return;
        }
        const sameDateCloud = remainingCloud.find(c => !matchedCloudIds.has(String(c.id)) && c.date && c.date === local.date);
        if (sameDateCloud) {
            matchedLocalIds.add(String(local.id));
            matchedCloudIds.add(String(sameDateCloud.id));
            conflicts.push({ local, cloud: sameDateCloud });
        }
    });

    const onlyLocal = localList.filter(s => !matchedLocalIds.has(String(s.id)));
    const onlyCloud = cloudList.filter(s => !matchedCloudIds.has(String(s.id)));

    if (conflicts.length > 0) {
        return { type: 'shift_conflicts', conflicts, onlyLocal, onlyCloud, common };
    }
    if (onlyLocal.length === 0 && onlyCloud.length === 0) {
        return { type: 'identical', conflicts: [], onlyLocal: [], onlyCloud: [], common };
    }
    return { type: 'count_diff', conflicts: [], onlyLocal, onlyCloud, common };
}

// Monthly Report data & PDF helpers (synced with tests.html)
export function buildMonthReportData(shifts, mk) {
    const mShifts = (shifts || [])
        .filter(s => s.date && s.date.startsWith(mk))
        .slice()
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const carryMap = getCarryOverPremMap(shifts);
    const monthCarryOvers = [];
    carryMap.forEach((list, date) => {
        if (date.startsWith(mk)) list.forEach(c => monthCarryOvers.push(c));
    });

    if (mShifts.length === 0 && monthCarryOvers.length === 0) return null;

    let totWorkMins = 0;
    let totPremMins = 0;
    let totNaltMins = 0;

    const rawRows = [];

    monthCarryOvers.forEach(c => {
        totPremMins += c.mins;
        rawRows.push({
            _sortDate: c.date,
            _sortOrder: 0,
            row: {
                date: formatDateDMY(c.date),
                siddur: 'המשך פרמיה מ-' + formatDateDMY(c.fromDate),
                hours: c.start + ' - ' + c.end,
                work: '-',
                prem: formatMinutesToDisplay(c.mins),
                nalt: '-'
            }
        });
    });

    mShifts.forEach(s => {
        const wMins = (s.startTime && s.endTime) ? calculateDurationMinutes(s.startTime, s.endTime) : 0;
        const premSeg = getShiftPremSegments(s);
        const pMins = premSeg.current ? premSeg.current.mins : 0;
        const naltMins = (Number(s.naltStartMinutes) || 0) + (Number(s.naltEndMinutes) || 0);
        totWorkMins += wMins;
        totPremMins += pMins;
        totNaltMins += naltMins;

        rawRows.push({
            _sortDate: s.date || '',
            _sortOrder: 1,
            row: {
                date: formatDateDMY(s.date),
                siddur: s.siddur || '-',
                hours: (s.startTime || '-') + ' - ' + (s.endTime || '-'),
                work: wMins > 0 ? formatMinutesToDisplay(wMins) : '-',
                prem: pMins > 0 ? formatMinutesToDisplay(pMins) : '-',
                nalt: naltMins > 0 ? formatMinutesToDisplay(naltMins) : '-'
            }
        });
    });

    rawRows.sort((a, b) => a._sortDate.localeCompare(b._sortDate) || a._sortOrder - b._sortOrder);
    const rows = rawRows.map(x => x.row);

    return {
        monthName: formatMonthName(mk),
        rows,
        totalMinutes: { work: totWorkMins, prem: totPremMins, nalt: totNaltMins },
        totals: {
            work: formatMinutesToHM(totWorkMins),
            prem: formatMinutesToHM(totPremMins),
            nalt: formatMinutesToHM(totNaltMins)
        }
    };
}

export function escapeReportHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function paginateReportRows(rowCount, perPage) {
    const pages = [];
    const size = Math.max(1, perPage | 0);
    for (let start = 0; start < rowCount; start += size) {
        pages.push({ start, end: Math.min(rowCount, start + size) });
    }
    return pages;
}

export function buildPdfFromJpegs(images, pageW, pageH) {
    const chunks = [];
    const offsets = [];
    let offset = 0;

    const pushBytes = b => { chunks.push(b); offset += b.length; };
    const pushStr = s => {
        const b = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
        pushBytes(b);
    };
    const beginObj = id => { offsets[id] = offset; pushStr(id + ' 0 obj\n'); };

    const W = pageW.toFixed(2);
    const H = pageH.toFixed(2);
    const totalObjs = 2 + images.length * 3;

    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    beginObj(1);
    pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    beginObj(2);
    pushStr('<< /Type /Pages /Kids [' + images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] /Count ' + images.length + ' >>\nendobj\n');

    images.forEach((img, i) => {
        const pageId = 3 + i * 3;
        const imgId = pageId + 1;
        const contentId = pageId + 2;
        const content = 'q\n' + W + ' 0 0 ' + H + ' 0 0 cm\n/Im0 Do\nQ\n';

        beginObj(pageId);
        pushStr('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + imgId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>\nendobj\n');

        beginObj(imgId);
        pushStr('<< /Type /XObject /Subtype /Image /Width ' + img.width + ' /Height ' + img.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.bytes.length + ' >>\nstream\n');
        pushBytes(img.bytes);
        pushStr('\nendstream\nendobj\n');

        beginObj(contentId);
        pushStr('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
    });

    const xrefOffset = offset;
    let xref = 'xref\n0 ' + (totalObjs + 1) + '\n0000000000 65535 f\r\n';
    for (let id = 1; id <= totalObjs; id++) {
        xref += String(offsets[id]).padStart(10, '0') + ' 00000 n\r\n';
    }
    pushStr(xref + 'trailer\n<< /Size ' + (totalObjs + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n');

    const out = new Uint8Array(offset);
    let pos = 0;
    chunks.forEach(c => { out.set(c, pos); pos += c.length; });
    return out;
}
