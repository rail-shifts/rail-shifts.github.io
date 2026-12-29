// RailShift v2 — Monthly Report Engine (Desktop print + instant offline A4 PDF Share on iOS)
import {
    buildMonthReportData,
    escapeReportHtml,
    paginateReportRows,
    buildPdfFromJpegs
} from './logic.js';

const REPORT_TITLE_PREFIX = 'רכבת ישראל - סיכום משמרות לחודש ';
const REPORT_COLUMNS = ['תאריך', 'סידור/רכבת', 'שעות משמרת', 'משך עבודה', 'שעות פרמיה', 'זמן נל"ת'];
const REPORT_PAGE_W = 595.28; // A4 width in PDF points
const REPORT_PAGE_H = 841.89; // A4 height in PDF points

function fillPrintArea(data) {
    const printDiv = document.getElementById('printArea');
    if (!printDiv) return;
    if (!data) {
        printDiv.innerHTML = '';
        return;
    }

    const e = escapeReportHtml;
    const head = REPORT_COLUMNS.map(c => '<th>' + e(c) + '</th>').join('');
    const body = data.rows.map(r =>
        '<tr><td>' + e(r.date) + '</td><td>' + e(r.siddur) + '</td><td dir="ltr">' + e(r.hours) + '</td>' +
        '<td>' + e(r.work) + '</td><td>' + e(r.prem) + '</td><td>' + e(r.nalt) + '</td></tr>'
    ).join('');

    printDiv.innerHTML =
        '<div class="print-header">' + e(REPORT_TITLE_PREFIX + data.monthName) + '</div>' +
        '<table class="print-table">' +
            '<thead><tr>' + head + '</tr></thead>' +
            '<tbody>' + body + '</tbody>' +
            '<tfoot><tr class="print-summary-row">' +
                '<td colspan="3" class="print-total-label">סה"כ</td>' +
                '<td class="print-total-val">' + e(data.totals.work) + '</td>' +
                '<td class="print-total-val">' + e(data.totals.prem) + '</td>' +
                '<td class="print-total-val">' + e(data.totals.nalt) + '</td>' +
            '</tr></tfoot>' +
        '</table>';
}

function renderMonthReportPages(data) {
    const SCALE = 3; // ~216 dpi
    const MARGIN_X = 28, MARGIN_TOP = 26, MARGIN_BOTTOM = 26;
    const TITLE_H = 38, HEAD_H = 24, ROW_H = 20, FOOT_H = 24, PAGE_NUM_H = 16;
    const HEB = '"Assistant", "Arial Hebrew", Arial, sans-serif';
    const NUM = '"Inter", "Helvetica Neue", Arial, sans-serif';
    const NAVY = '#132247', GRID = '#cbd5e1', HEAD_BG = '#f1f5f9', ZEBRA = '#f8fafc';

    const contentW = REPORT_PAGE_W - MARGIN_X * 2;
    const colW = [62, 0, 84, 66, 66, 66];
    colW[1] = contentW - colW.reduce((a, b) => a + b, 0);
    const xRight = MARGIN_X + contentW;
    const xLeft = MARGIN_X;
    const colEdges = [xRight];
    colW.forEach((w, i) => colEdges.push(colEdges[i] - w));

    const perPage = Math.floor((REPORT_PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - TITLE_H - HEAD_H - FOOT_H - PAGE_NUM_H) / ROW_H);
    const pages = paginateReportRows(data.rows.length, perPage);

    function drawText(ctx, text, x, y, maxW, size, weight, family, align, dir, color) {
        let s = size;
        const setFont = () => { ctx.font = weight + ' ' + s + 'px ' + family; };
        ctx.direction = dir;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        setFont();
        while (ctx.measureText(text).width > maxW && s > size * 0.75) {
            s -= 0.5;
            setFont();
        }
        let t = String(text);
        if (ctx.measureText(t).width > maxW) {
            while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
            t += '…';
        }
        ctx.fillText(t, x, y);
    }

    function hLine(ctx, y, x1, x2, width, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
    }

    function vLine(ctx, x, y1, y2, width, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, y1);
        ctx.lineTo(x, y2);
        ctx.stroke();
    }

    return pages.map((page, pageIndex) => {
        const isLast = pageIndex === pages.length - 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(REPORT_PAGE_W * SCALE);
        canvas.height = Math.round(REPORT_PAGE_H * SCALE);
        const ctx = canvas.getContext('2d');
        ctx.scale(SCALE, SCALE);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, REPORT_PAGE_W, REPORT_PAGE_H);

        drawText(ctx, REPORT_TITLE_PREFIX + data.monthName, REPORT_PAGE_W / 2, MARGIN_TOP + 12, contentW, 16, 800, HEB, 'center', 'rtl', NAVY);

        const headTop = MARGIN_TOP + TITLE_H;
        const bodyTop = headTop + HEAD_H;
        const rowCount = page.end - page.start;
        const footTop = bodyTop + rowCount * ROW_H;
        const tableBottom = footTop + (isLast ? FOOT_H : 0);

        ctx.fillStyle = HEAD_BG;
        ctx.fillRect(xLeft, headTop, contentW, HEAD_H);
        for (let i = 0; i < rowCount; i++) {
            if ((page.start + i) % 2 === 1) {
                ctx.fillStyle = ZEBRA;
                ctx.fillRect(xLeft, bodyTop + i * ROW_H, contentW, ROW_H);
            }
        }
        if (isLast) {
            ctx.fillStyle = HEAD_BG;
            ctx.fillRect(xLeft, footTop, contentW, FOOT_H);
        }

        for (let i = 1; i < rowCount; i++) hLine(ctx, bodyTop + i * ROW_H, xLeft, xRight, 0.75, GRID);
        if (!isLast) hLine(ctx, footTop, xLeft, xRight, 0.75, GRID);
        colEdges.forEach((x, i) => {
            vLine(ctx, x, headTop, footTop, 0.75, GRID);
            if (isLast && (i === 0 || i >= 3)) vLine(ctx, x, footTop, tableBottom, 0.75, GRID);
        });

        hLine(ctx, headTop, xLeft, xRight, 2, NAVY);
        hLine(ctx, bodyTop, xLeft, xRight, 1.5, NAVY);
        if (isLast) {
            hLine(ctx, footTop, xLeft, xRight, 2, NAVY);
            hLine(ctx, tableBottom, xLeft, xRight, 2, NAVY);
        }

        const PAD = 6;
        const cellCenter = i => (colEdges[i] + colEdges[i + 1]) / 2;
        const cellInner = i => colW[i] - PAD * 2;

        REPORT_COLUMNS.forEach((label, i) => {
            const y = headTop + HEAD_H / 2;
            if (i === 1) drawText(ctx, label, colEdges[i] - PAD, y, cellInner(i), 9, 800, HEB, 'right', 'rtl', NAVY);
            else drawText(ctx, label, cellCenter(i), y, cellInner(i), 9, 800, HEB, 'center', 'rtl', NAVY);
        });

        for (let i = 0; i < rowCount; i++) {
            const r = data.rows[page.start + i];
            const y = bodyTop + i * ROW_H + ROW_H / 2;
            drawText(ctx, r.date, cellCenter(0), y, cellInner(0), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.siddur, colEdges[1] - PAD, y, cellInner(1), 9, 600, HEB, 'right', 'rtl', '#000000');
            drawText(ctx, r.hours, cellCenter(2), y, cellInner(2), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.work, cellCenter(3), y, cellInner(3), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.prem, cellCenter(4), y, cellInner(4), 8.5, 400, NUM, 'center', 'ltr', '#000000');
            drawText(ctx, r.nalt, cellCenter(5), y, cellInner(5), 8.5, 400, NUM, 'center', 'ltr', '#000000');
        }

        if (isLast) {
            const y = footTop + FOOT_H / 2;
            drawText(ctx, 'סה"כ', (colEdges[0] + colEdges[3]) / 2, y, colW[0] + colW[1] + colW[2], 10, 800, HEB, 'center', 'rtl', NAVY);
            drawText(ctx, data.totals.work, cellCenter(3), y, cellInner(3), 9.5, 800, HEB, 'center', 'rtl', NAVY);
            drawText(ctx, data.totals.prem, cellCenter(4), y, cellInner(4), 9.5, 800, HEB, 'center', 'rtl', NAVY);
            drawText(ctx, data.totals.nalt, cellCenter(5), y, cellInner(5), 9.5, 800, HEB, 'center', 'rtl', NAVY);
        }

        if (pages.length > 1) {
            drawText(ctx, 'עמוד ' + (pageIndex + 1) + ' מתוך ' + pages.length, REPORT_PAGE_W / 2, REPORT_PAGE_H - MARGIN_BOTTOM / 2 - 4, contentW, 8, 400, HEB, 'center', 'rtl', '#64748b');
        }

        return canvas;
    });
}

function dataUrlToBytes(dataUrl) {
    const bin = atob(dataUrl.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function createMonthReportPdfFile(data) {
    const images = renderMonthReportPages(data).map(c => ({
        bytes: dataUrlToBytes(c.toDataURL('image/jpeg', 0.92)),
        width: c.width,
        height: c.height
    }));
    const pdfBytes = buildPdfFromJpegs(images, REPORT_PAGE_W, REPORT_PAGE_H);
    return new File([pdfBytes], 'דוח משמרות ' + data.monthName + '.pdf', { type: 'application/pdf' });
}

function isIOSDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function exportMonthReport(shifts, mk, onNotify) {
    const data = buildMonthReportData(shifts, mk);
    fillPrintArea(data);

    if (!data) {
        if (typeof onNotify === 'function') onNotify('אין משמרות להפקה בחודש זה');
        return;
    }

    if (isIOSDevice()) {
        let file = null;
        try {
            file = createMonthReportPdfFile(data);
        } catch (e) {
            console.warn('[Report] PDF build failed:', e);
        }
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], title: 'דוח משמרות - ' + data.monthName }).catch(err => {
                if (err && err.name === 'AbortError') return;
                console.warn('[Report] Share failed:', err);
                if (typeof onNotify === 'function') onNotify('לא הצלחתי לפתוח את חלון השיתוף, נסה שוב');
            });
            return;
        }
    }

    try {
        window.print();
    } catch (e) {
        console.warn('[Report] print error:', e);
    }
}
