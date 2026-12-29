// Cloudflare Worker — Scheduled Hilan Reminder Push Sender (Zero dependencies, 100% Free Tier)
// Cron Trigger: 0,30 * * * * (every 30 minutes)
// Required Secret: FIREBASE_SERVICE_ACCOUNT (full JSON of Firebase Service Account)

const PROJECT_ID = 'railway-shifts';
const TITLE = 'תזכורת למילוי חילן';
const BODY = 'כדאי לוודא שכל המשמרות והשעות הוזנו בחילן';

const DOW_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function getIsraelDayAndSlot(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Jerusalem',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).formatToParts(now);

    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    const dow = DOW_MAP[map.weekday];
    const hour = map.hour === '24' ? '00' : map.hour;
    const minNum = Number(map.minute);
    const slotMin = minNum < 30 ? '00' : '30';
    return { dow, slot: `${hour}:${slotMin}` };
}

function base64UrlEncode(input) {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem) {
    const b64 = pem
        .replace('-----BEGIN PRIVATE KEY-----', '')
        .replace('-----END PRIVATE KEY-----', '')
        .replace(/\s+/g, '');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
}

async function getGoogleAccessToken(sa) {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = base64UrlEncode(JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        exp: nowSec + 3600,
        iat: nowSec
    }));
    const unsigned = `${header}.${claim}`;

    const key = await crypto.subtle.importKey(
        'pkcs8',
        pemToArrayBuffer(sa.private_key),
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
    const jwt = `${unsigned}.${base64UrlEncode(sig)}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`
    });
    const data = await res.json();
    if (!data.access_token) throw new Error('Failed to get Google OAuth token: ' + JSON.stringify(data));
    return data.access_token;
}

async function queryEnabledUsers(accessToken) {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            structuredQuery: {
                from: [{ collectionId: 'app_users' }],
                where: {
                    fieldFilter: {
                        field: { fieldPath: 'notifications.enabled' },
                        op: 'EQUAL',
                        value: { booleanValue: true }
                    }
                }
            }
        })
    });
    const rows = await res.json();
    return Array.isArray(rows) ? rows.filter(r => r.document) : [];
}

function readHilanFromDoc(doc) {
    const notif = doc.fields?.notifications?.mapValue?.fields;
    if (!notif) return null;
    const token = notif.fcmToken?.stringValue || '';
    const hilan = notif.hilanReminder?.mapValue?.fields;
    if (!token || !hilan || hilan.enabled?.booleanValue === false) return null;
    const time = hilan.time?.stringValue || '11:00';
    const dayVals = hilan.days?.arrayValue?.values || [];
    const days = dayVals.map(v => Number(v.integerValue)).filter(n => !Number.isNaN(n));
    return { token, time, days };
}

async function sendFcmPush(accessToken, token) {
    const url = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            message: {
                token,
                notification: { title: TITLE, body: BODY },
                data: { title: TITLE, body: BODY, url: '/' }
            }
        })
    });
    return res.ok;
}

export default {
    async scheduled(_event, env, _ctx) {
        if (!env.FIREBASE_SERVICE_ACCOUNT) {
            console.error('Missing FIREBASE_SERVICE_ACCOUNT secret');
            return;
        }
        const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
        const { dow, slot } = getIsraelDayAndSlot(new Date());
        const accessToken = await getGoogleAccessToken(sa);
        const docs = await queryEnabledUsers(accessToken);

        const sends = [];
        for (const item of docs) {
            const cfg = readHilanFromDoc(item.document);
            if (!cfg) continue;
            if (cfg.time === slot && cfg.days.includes(dow)) {
                sends.push(sendFcmPush(accessToken, cfg.token));
            }
        }
        await Promise.allSettled(sends);
    }
};
