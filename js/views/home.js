// RailShift v2 — Home Dashboard View (Modern Check-in Card, Journal Health, Recent Shift)
import { ICONS, getRailShiftLogoSvg } from '../icons.js';
import { playSound } from '../sound.js';
import { showDialog } from '../dialog.js';
import {
    checkIsShiftActive,
    calculateDurationMinutes,
    calculateFullPremTimes,
    calculateOverlapsForShifts,
    formatMinutesToDisplay,
    formatMonthName,
    formatDateDMY,
    getShiftTypeByStart,
    escapeReportHtml
} from '../logic.js';

let homeTickInterval = null;

export function stopHomeClock() {
    if (homeTickInterval) {
        clearInterval(homeTickInterval);
        homeTickInterval = null;
    }
}

function getTodayYMD(now = new Date()) {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getNowHM(now = new Date()) {
    return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
}

function getActiveShift(shifts) {
    const now = Date.now();
    return (shifts || []).find(s => checkIsShiftActive(s, now)) || null;
}

function computeElapsedHMS(active) {
    let totalSec = 0;
    const nowMs = Date.now();
    if (active.startTimestamp && (nowMs - active.startTimestamp) >= 0 && (nowMs - active.startTimestamp) < 14 * 3600 * 1000) {
        totalSec = Math.floor((nowMs - active.startTimestamp) / 1000);
    } else if (active.date && active.startTime) {
        const [y, m, d] = active.date.split('-').map(Number);
        const [sh, sm] = active.startTime.split(':').map(Number);
        const startEpoch = new Date(y, m - 1, d, sh, sm, 0).getTime();
        totalSec = Math.max(0, Math.floor((nowMs - startEpoch) / 1000));
    }
    const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
}

function computeJournalHealth(shifts, monthKey, activeShift) {
    const mShifts = (shifts || []).filter(s => s.date && s.date.startsWith(monthKey));
    const activeId = activeShift ? String(activeShift.id) : null;

    const missingEnd = mShifts.filter(s => {
        if (activeId && String(s.id) === activeId) return false;
        return !s.startTime || !s.endTime;
    });

    const overlapIds = calculateOverlapsForShifts(mShifts);
    const overlapping = mShifts.filter(s => overlapIds.has(s.id));

    const unusual = mShifts.filter(s => {
        if (!s.startTime || !s.endTime) return false;
        const mins = calculateDurationMinutes(s.startTime, s.endTime);
        return mins === 0 || mins > 750;
    });

    const items = [
        {
            key: 'end',
            label: 'שעות סיום',
            ok: missingEnd.length === 0,
            text: missingEnd.length === 0
                ? 'כל המשמרות סגורות'
                : (missingEnd.length === 1
                    ? `משמרת מ-${formatDateDMY(missingEnd[0].date)} ללא סיום`
                    : `${missingEnd.length} משמרות ללא שעת סיום`),
            targetDate: missingEnd[0]?.date || ''
        },
        {
            key: 'overlap',
            label: 'חפיפות זמנים',
            ok: overlapping.length === 0,
            text: overlapping.length === 0
                ? 'ללא חפיפות שעות'
                : `חפיפת שעות ב-${formatDateDMY(overlapping[0].date)}`,
            targetDate: overlapping[0]?.date || ''
        },
        {
            key: 'unusual',
            label: 'משמרות חריגות',
            ok: unusual.length === 0,
            text: unusual.length === 0
                ? 'ללא חריגות אורך'
                : (unusual.length === 1
                    ? `אורך חריג ב-${formatDateDMY(unusual[0].date)}`
                    : `${unusual.length} משמרות באורך חריג`),
            targetDate: unusual[0]?.date || ''
        }
    ];

    const issuesCount = items.filter(i => !i.ok).length;
    return { items, issuesCount, isHealthy: issuesCount === 0 };
}

function clampManualStartTime(val) {
    if (!val || !/^\d{2}:\d{2}$/.test(val)) return getNowHM(new Date());
    const nowHm = getNowHM(new Date());
    return val > nowHm ? nowHm : val;
}

function getPeriodIcon(startTime) {
    const type = getShiftTypeByStart(startTime);
    if (type === 'morning') return { icon: ICONS.sunrise, cls: 'period-morning', label: 'בוקר' };
    if (type === 'noon') return { icon: ICONS.sun, cls: 'period-noon', label: 'צהריים' };
    if (type === 'night') return { icon: ICONS.moon, cls: 'period-night', label: 'לילה' };
    return { icon: ICONS.clock, cls: 'period-default', label: '' };
}

function syncStatusPillWidth(cardEl, isActive) {
    const wrap = cardEl && cardEl.querySelector('.home-status-text-wrap');
    if (!wrap) return;
    const target = wrap.querySelector(isActive ? '.is-on' : '.is-off');
    if (target && target.offsetWidth > 0) {
        wrap.style.width = `${target.offsetWidth}px`;
    }
}

export function renderHomeView(root, ctx) {
    stopHomeClock();

    const {
        shifts,
        greeting,
        displayName,
        avatarHtml,
        isLoggedIn = false,
        connectionStatus = 'online',
        onOpenProfile,
        onOpenCalendar,
        onSaveShift,
        onDeleteShift,
        onNotify
    } = ctx;

    const now = new Date();
    const todayStr = now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
    const currentMonthKey = getTodayYMD(now).substring(0, 7);
    const monthTitle = formatMonthName(currentMonthKey);
    const activeShift = getActiveShift(shifts);
    const health = computeJournalHealth(shifts, currentMonthKey, activeShift);
    const latestShift = (shifts && shifts.length > 0) ? shifts[0] : null;

    // 1. Check-in / Active Shift Card HTML (single unified DOM for smooth morph transitions)
    const shiftCardHtml = `
        <div class="card home-shift-card ${activeShift ? 'is-active' : ''}" id="homeShiftCard">
            <div class="home-shift-head">
                <span class="home-status-pill" id="homeStatusPill">
                    <span class="home-status-dot" aria-hidden="true"></span>
                    <span class="home-status-text-wrap">
                        <span class="home-status-label is-off">לא במשמרת</span>
                        <span class="home-status-label is-on">משמרת פעילה</span>
                    </span>
                </span>
                <div class="home-shift-time-wrap">
                    <span class="home-shift-start-label">התחלה:</span>
                    <span class="home-clock-inline num" id="homeLiveClock">${activeShift ? escapeReportHtml(activeShift.startTime) : getNowHM(now)}</span>
                </div>
            </div>
            <div class="home-timer-collapse" aria-hidden="${activeShift ? 'false' : 'true'}">
                <div class="home-timer-collapse-inner">
                    <div class="home-timer-block">
                        <div class="home-timer-value num" id="homeLiveTimer">${activeShift ? computeElapsedHMS(activeShift) : '00:00:00'}</div>
                        <div class="home-timer-label">זמן משמרת נוכחי</div>
                    </div>
                </div>
            </div>
            <div class="home-pre-shift-collapse" aria-hidden="${activeShift ? 'true' : 'false'}">
                <div class="home-pre-shift-collapse-inner">
                    <div class="home-pre-shift-block">
                        <div class="home-pre-row">
                            <label class="home-pre-label" for="homePreSiddur">סידור</label>
                            <input type="text" class="home-pre-input" id="homePreSiddur" placeholder="אופציונלי" maxlength="24" autocomplete="off">
                        </div>
                        <div class="home-pre-row">
                            <button type="button" class="home-pre-manual-btn" id="btnHomeManualToggle">
                                <span class="icon icon-xs">${ICONS.clock}</span>
                                <span>שעת כניסה ידנית</span>
                            </button>
                            <div class="home-pre-time-slot">
                                <span class="home-pre-now-text" id="homePreNowText">עכשיו</span>
                                <input type="time" class="home-pre-time-input num is-hidden" id="homePreStartTime" value="${getNowHM(now)}" max="${getNowHM(now)}" aria-label="שעת כניסה ידנית">
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <button type="button" class="btn btn-shift-toggle" id="btnShiftToggle">
                <span class="icon icon-md" id="homeShiftBtnIcon">${activeShift ? ICONS.stop : ICONS.play}</span>
                <span id="homeShiftBtnText">${activeShift ? 'יציאה ממשמרת' : 'כניסה למשמרת'}</span>
            </button>
        </div>
    `;

    // 2. Journal Health Card HTML
    const healthRowsHtml = health.items.map(item => `
        <div class="home-health-row ${item.ok ? 'is-ok' : 'is-issue'}" ${!item.ok && item.targetDate ? `data-health-date="${escapeReportHtml(item.targetDate)}" role="button" tabindex="0"` : ''}>
            <span class="home-health-icon">
                <span class="icon icon-sm">${item.ok ? ICONS.check : ICONS.alertTriangle}</span>
            </span>
            <span class="home-health-label">${escapeReportHtml(item.label)}</span>
            <span class="home-health-text">${escapeReportHtml(item.text)}</span>
            ${!item.ok && item.targetDate ? `<span class="icon icon-xs home-health-arrow">${ICONS.chevronLeft}</span>` : ''}
        </div>
    `).join('');

    const healthCardHtml = `
        <div class="card home-health-card">
            <div class="home-card-row-head">
                <div>
                    <div class="home-card-title">בקרת יומן</div>
                    <div class="home-card-sub">${escapeReportHtml(monthTitle)}</div>
                </div>
                <span class="badge ${health.isHealthy ? 'badge-success' : 'badge-danger'}">
                    ${health.isHealthy ? 'יומן תקין' : `${health.issuesCount} לבדיקה`}
                </span>
            </div>
            <div class="home-health-list">
                ${healthRowsHtml}
            </div>
        </div>
    `;

    // 3. Recent Shift Card HTML
    let recentHtml = '';
    if (latestShift) {
        const isLatestActive = activeShift && String(activeShift.id) === String(latestShift.id);
        const isIncomplete = !isLatestActive && (!latestShift.endTime || !latestShift.startTime);
        const period = getPeriodIcon(latestShift.startTime);
        const durMins = (latestShift.startTime && latestShift.endTime)
            ? calculateDurationMinutes(latestShift.startTime, latestShift.endTime)
            : 0;
        const premMins = (latestShift.premStartTime && latestShift.premEndTime)
            ? calculateDurationMinutes(latestShift.premStartTime, latestShift.premEndTime)
            : 0;
        const naltMins = (Number(latestShift.naltStartMinutes) || 0) + (Number(latestShift.naltEndMinutes) || 0);

        const chips = [];
        if (isLatestActive) chips.push(`<span class="mini-chip chip-success">פעילה כעת</span>`);
        if (isIncomplete) chips.push(`<span class="mini-chip chip-danger">חסרה שעת יציאה</span>`);
        if (premMins > 0) chips.push(`<span class="mini-chip chip-prem">פרמיה ${formatMinutesToDisplay(premMins)}</span>`);
        if (naltMins > 0) chips.push(`<span class="mini-chip chip-nalt">נל״ת ${formatMinutesToDisplay(naltMins)}</span>`);

        recentHtml = `
            <div>
                <div class="section-label">המשמרת האחרונה</div>
                <div class="card home-recent-card" id="homeRecentCard" role="button" tabindex="0">
                    <div class="recent-icon-box ${period.cls}">
                        <span class="icon icon-md">${period.icon}</span>
                    </div>
                    <div class="recent-body">
                        <div class="recent-top-row">
                            <span class="recent-date num">${escapeReportHtml(formatDateDMY(latestShift.date))}</span>
                            <span class="recent-hours num">${escapeReportHtml((latestShift.startTime || '--:--') + ' – ' + (latestShift.endTime || 'פעילה'))}</span>
                        </div>
                        <div class="recent-sub-row">
                            <span class="recent-siddur">${escapeReportHtml(latestShift.siddur || 'ללא סידור')}</span>
                            ${durMins > 0 ? `<span class="recent-dur num">${formatMinutesToDisplay(durMins)}</span>` : ''}
                        </div>
                        ${chips.length > 0 ? `<div class="recent-chips">${chips.join('')}</div>` : ''}
                    </div>
                </div>
            </div>
        `;
    } else {
        recentHtml = `
            <div>
                <div class="section-label">המשמרת האחרונה</div>
                <div class="card home-recent-empty">
                    <span class="icon icon-md" style="color:var(--text-muted)">${ICONS.clock}</span>
                    <span>עדיין אין משמרות ביומן — לחץ על "כניסה למשמרת" או על + למטה כדי להתחיל.</span>
                </div>
            </div>
        `;
    }

    const wireHealthRows = (container) => {
        if (!container) return;
        container.querySelectorAll('[data-health-date]').forEach(el => {
            el.addEventListener('click', () => {
                const ymd = el.getAttribute('data-health-date');
                if (ctx.onOpenDate && ymd) ctx.onOpenDate(ymd);
                else onOpenCalendar();
            });
        });
    };

    const existingCard = root.querySelector('#homeShiftCard');
    if (existingCard) {
        // In-place update preserves the shift card DOM so CSS morph transitions play smoothly
        const clockEl = existingCard.querySelector('#homeLiveClock');
        const timerEl = existingCard.querySelector('#homeLiveTimer');
        const collapseEl = existingCard.querySelector('.home-timer-collapse');
        const preCollapseEl = existingCard.querySelector('.home-pre-shift-collapse');
        const btnIcon = existingCard.querySelector('#homeShiftBtnIcon');
        const btnText = existingCard.querySelector('#homeShiftBtnText');

        if (clockEl) clockEl.textContent = activeShift ? activeShift.startTime : getNowHM(now);
        if (timerEl && activeShift) timerEl.textContent = computeElapsedHMS(activeShift);
        if (collapseEl) collapseEl.setAttribute('aria-hidden', activeShift ? 'false' : 'true');
        if (preCollapseEl) preCollapseEl.setAttribute('aria-hidden', activeShift ? 'true' : 'false');
        if (btnIcon) btnIcon.innerHTML = activeShift ? ICONS.stop : ICONS.play;
        if (btnText) btnText.textContent = activeShift ? 'יציאה ממשמרת' : 'כניסה למשמרת';

        existingCard.classList.toggle('is-active', Boolean(activeShift));
        syncStatusPillWidth(existingCard, Boolean(activeShift));

        // Reset pre-shift inputs cleanly when returning to idle state
        if (!activeShift) {
            const siddurEl = existingCard.querySelector('#homePreSiddur');
            const timeInput = existingCard.querySelector('#homePreStartTime');
            const nowText = existingCard.querySelector('#homePreNowText');
            const manualBtn = existingCard.querySelector('#btnHomeManualToggle');
            if (siddurEl) siddurEl.value = '';
            if (timeInput) {
                timeInput.value = getNowHM(now);
                timeInput.max = getNowHM(now);
                timeInput.classList.add('is-hidden');
            }
            if (nowText) nowText.classList.remove('is-hidden');
            if (manualBtn) manualBtn.classList.remove('is-active');
        }

        const healthWrap = root.querySelector('#homeHealthWrap');
        if (healthWrap) {
            healthWrap.innerHTML = healthCardHtml;
            wireHealthRows(healthWrap);
        }
        const recentWrap = root.querySelector('#homeRecentWrap');
        if (recentWrap) {
            recentWrap.innerHTML = recentHtml;
            const recentCard = recentWrap.querySelector('#homeRecentCard');
            if (recentCard) {
                recentCard.addEventListener('click', () => {
                    if (ctx.onOpenDate && latestShift && latestShift.date) {
                        ctx.onOpenDate(latestShift.date);
                    } else {
                        onOpenCalendar();
                    }
                });
            }
        }
    } else {
        root.innerHTML = `
            <section class="view-section">
                <div class="home-topbar">
                    <div class="home-greeting-wrap">
                        <div class="home-mini-logo">${getRailShiftLogoSvg('top')}</div>
                        <div>
                            <div class="home-greeting-title">${escapeReportHtml(greeting)}, ${escapeReportHtml(displayName)}</div>
                            <div class="home-greeting-sub">${escapeReportHtml(todayStr)}</div>
                        </div>
                    </div>
                    <button type="button" class="avatar-btn" id="btnOpenProfile" aria-label="פרופיל והגדרות" title="פרופיל והגדרות">
                        ${avatarHtml}
                        <span class="avatar-status-dot is-${isLoggedIn ? connectionStatus : 'offline'}" id="homeConnDot" aria-hidden="true"></span>
                    </button>
                </div>

                ${shiftCardHtml}
                <div id="homeHealthWrap">${healthCardHtml}</div>
                <div id="homeRecentWrap">${recentHtml}</div>
            </section>
        `;

        // Set exact initial width on status pill without transition flicker
        const mountedCard = root.querySelector('#homeShiftCard');
        syncStatusPillWidth(mountedCard, Boolean(activeShift));

        // Wire static events on initial mount
        root.querySelector('#btnOpenProfile').addEventListener('click', onOpenProfile);
        wireHealthRows(root.querySelector('#homeHealthWrap'));
        const recentCard = root.querySelector('#homeRecentCard');
        if (recentCard) {
            recentCard.addEventListener('click', () => {
                if (ctx.onOpenDate && latestShift && latestShift.date) {
                    ctx.onOpenDate(latestShift.date);
                } else {
                    onOpenCalendar();
                }
            });
        }

        // Pre-shift manual start time toggle & silent clamp
        const manualBtn = root.querySelector('#btnHomeManualToggle');
        const nowText = root.querySelector('#homePreNowText');
        const timeInput = root.querySelector('#homePreStartTime');
        if (manualBtn && timeInput && nowText) {
            manualBtn.addEventListener('click', () => {
                const opening = timeInput.classList.contains('is-hidden');
                if (opening) {
                    const currentHm = getNowHM(new Date());
                    timeInput.value = currentHm;
                    timeInput.max = currentHm;
                    timeInput.classList.remove('is-hidden');
                    nowText.classList.add('is-hidden');
                    manualBtn.classList.add('is-active');
                } else {
                    timeInput.classList.add('is-hidden');
                    nowText.classList.remove('is-hidden');
                    manualBtn.classList.remove('is-active');
                }
            });
            const enforceClamp = () => {
                const clamped = clampManualStartTime(timeInput.value);
                if (timeInput.value !== clamped) timeInput.value = clamped;
                timeInput.max = getNowHM(new Date());
            };
            timeInput.addEventListener('change', enforceClamp);
            timeInput.addEventListener('blur', enforceClamp);
        }

        root.querySelector('#btnShiftToggle').addEventListener('click', async () => {
            const currentActive = getActiveShift(ctx.getShifts());
            if (currentActive) {
                await handleLiveEnd(currentActive, ctx);
            } else {
                const siddurEl = root.querySelector('#homePreSiddur');
                const timeInputEl = root.querySelector('#homePreStartTime');
                const siddurVal = siddurEl ? siddurEl.value.trim() : '';
                const manualActive = timeInputEl && !timeInputEl.classList.contains('is-hidden');
                const manualTimeVal = manualActive ? clampManualStartTime(timeInputEl.value) : '';
                await handleLiveStart(ctx, { siddur: siddurVal, manualStartTime: manualTimeVal });
            }
        });
    }

    // Live 1-second tick for timer or inline clock
    homeTickInterval = setInterval(() => {
        const liveShifts = ctx.getShifts();
        const curActive = getActiveShift(liveShifts);

        // If active state changed (e.g., crossed 12.5h limit), re-render cleanly
        if (Boolean(curActive) !== Boolean(activeShift)) {
            renderHomeView(root, { ...ctx, shifts: liveShifts });
            return;
        }

        if (curActive) {
            const timerEl = document.getElementById('homeLiveTimer');
            if (timerEl) timerEl.textContent = computeElapsedHMS(curActive);
        } else {
            const clockEl = document.getElementById('homeLiveClock');
            if (clockEl) clockEl.textContent = getNowHM(new Date());
        }
    }, 1000);
}

async function handleLiveStart(ctx, opts = {}) {
    const existingShifts = ctx.getShifts();
    const unclosedPrior = existingShifts.find(s => s.startTime && !s.endTime);

    const now = new Date();
    const dateStr = getTodayYMD(now);
    const timeStr = opts.manualStartTime || getNowHM(now);
    let startTs = Date.now();
    if (opts.manualStartTime && /^\d{2}:\d{2}$/.test(opts.manualStartTime)) {
        const [hh, mm] = opts.manualStartTime.split(':').map(Number);
        startTs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0).getTime();
    }

    const newShift = {
        id: 'shift_' + Date.now(),
        startTimestamp: startTs,
        siddur: opts.siddur || '',
        date: dateStr,
        startTime: timeStr,
        endTime: null,
        naltStartMinutes: 0,
        naltEndMinutes: 0,
        premStartTime: '',
        premEndTime: '',
        instructorStartTime: '',
        instructorEndTime: '',
        fullPrem: false,
        notes: ''
    };

    playSound('checkIn');
    await ctx.onSaveShift(newShift, true);
    ctx.onNotify('משמרת התחילה בהצלחה');

    if (unclosedPrior) {
        let dateFormatted = '';
        if (unclosedPrior.date) {
            const parts = unclosedPrior.date.split('-');
            if (parts.length === 3) dateFormatted = `${parts[2]}/${parts[1]}`;
        }
        const msg = dateFormatted
            ? `המשמרת הקודמת (מתאריך ${dateFormatted}) נותרה ללא שעת סיום – תוכל להשלים אותה ידנית בלוח המשמרות.`
            : 'המשמרת הקודמת נותרה ללא שעת סיום – תוכל להשלים אותה ידנית בלוח המשמרות.';
        await showDialog({ title: 'שים לב', message: msg, confirmText: 'הבנתי' });
    }
}

async function handleLiveEnd(active, ctx) {
    const now = new Date();
    const currentDateStr = getTodayYMD(now);
    const timeStr = getNowHM(now);

    const shiftDateStr = active.date || currentDateStr;
    const isSameDay = shiftDateStr === currentDateStr;

    const [sh, sm] = active.startTime.split(':').map(Number);
    const [eh, em] = timeStr.split(':').map(Number);
    const startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;

    if (isSameDay) {
        if (endMins < startMins) endMins += 1440;
    } else {
        const dayDiff = Math.round((new Date(currentDateStr) - new Date(shiftDateStr)) / 86400000);
        if (dayDiff > 0) endMins += dayDiff * 1440;
        else if (endMins < startMins) endMins += 1440;
    }

    const durationMins = endMins - startMins;

    // 0-minute cancel
    if (durationMins === 0 || active.startTime === timeStr) {
        playSound('checkOut');
        await ctx.onDeleteShift(active.id);
        ctx.onNotify('המשמרת בוטלה');
        return;
    }

    // Over 13 hours safeguard
    if (!isSameDay && durationMins > 780) {
        await showDialog({
            title: 'משמרת חורגת משכחה',
            message: 'עברו למעלה מ-13 שעות מתחילת המשמרת. יש להתאים את שעת הסיום הרלוונטית באופן ידני.',
            confirmText: 'הבנתי'
        });
        return;
    }

    // Short shift (< 3h) confirmation
    if (durationMins > 0 && durationMins < 180) {
        const h = Math.floor(durationMins / 60);
        const m = durationMins % 60;
        const durStr = h > 0 ? `${h} שעות ו-${m} דק׳` : `${m} דק׳`;
        const confirmed = await showDialog({
            title: 'משמרת קצרה מהרגיל',
            message: `משמרת זו נמשכה כ-${durStr}. האם אתה בטוח שברצונך לסיים ולשמור אותה?`,
            confirmText: 'שמור משמרת',
            cancelText: 'ביטול'
        });
        if (!confirmed) return;
    }

    const updated = { ...active, endTime: timeStr };
    if (updated.fullPrem && updated.startTime !== timeStr) {
        const prem = calculateFullPremTimes(updated.startTime, timeStr);
        updated.premStartTime = prem.start;
        updated.premEndTime = prem.end;
    }

    playSound('checkOut');
    await ctx.onSaveShift(updated, false);
    ctx.onNotify('המשמרת הסתיימה ונשמרה');
}
