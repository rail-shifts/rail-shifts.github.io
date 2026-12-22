// Bilingual Terms of Use, Copyright & Privacy modal (HE / EN switcher)
import { ICONS } from './icons.js';
import { attachSheetSwipeToClose } from './dialog.js';
import { APP_COPYRIGHT, APP_VERSION_LABEL } from './version.js';

const TERMS_HE = `
    <div class="terms-content">
        <div class="terms-section">
            <h4>1. בעלות וקניין רוחני</h4>
            <p>אפליקציית RailShift, לרבות שמה, העיצוב, הממשק, קוד המקור והמנגנונים בה, הינם קניינו של יוצר האפליקציה ומוגנים בדיני זכויות יוצרים. אין להעתיק, לשכפל או לעשות שימוש מסחרי באפליקציה או בחלקים ממנה ללא אישור מראש.</p>
        </div>
        <div class="terms-section">
            <h4>2. כלי עזר אישי בלבד (אינה מערכת רשמית)</h4>
            <p>RailShift היא אפליקציית עזר אישית לתיעוד ומעקב אחר שעות משמרות, פרמיה ונל״ת. האפליקציה אינה מערכת רשמית של רכבת ישראל או של כל מעסיק אחר, ואינה מחליפה אפליקציות או מערכות רשמיות לדיווח נוכחות, רישום שעות או חישוב שכר. האחריות לבדיקת נכונות השעות והחישובים חלה על המשתמש בלבד.</p>
        </div>
        <div class="terms-section">
            <h4>3. הסרת אחריות (AS-IS)</h4>
            <p>השירות מסופק כפי שהוא (AS-IS) וללא התחייבות לזמינות רציפה או להיעדר שגיאות. יוצר האפליקציה לא יישא באחריות לכל נזק ישיר, עקיף או כספי — לרבות הפרשי שכר, אי-דיוקים בחישוב או אובדן נתונים מקומיים. השימוש באפליקציה הוא על אחריות המשתמש בלבד.</p>
        </div>
        <div class="terms-section">
            <h4>4. פרטיות ואבטחת מידע</h4>
            <p>האפליקציה שומרת אך ורק את המידע שהמשתמש בוחר להזין: נתוני משמרות, כתובת אימייל, פרטי פרופיל (שם מלא, תפקיד, תחנת אם ותמונת פרופיל או אווטאר) ומועד כניסה אחרונה לצורך תחזוקה וניהול הרשאות. מנגנון ההתחברות והגיבוי לענן מנוהלים ומאובטחים באמצעות Google Firebase: סיסמאות המשתמשים מוצפנות בשרתי Google ואינן גלויות או נגישות ליוצר האפליקציה. במצב "אורח", הנתונים נשמרים מקומית במכשיר בלבד ואינם מגובים בענן. המידע אינו נמכר ואינו מועבר לצדדים שלישיים.</p>
        </div>
        <div class="terms-section">
            <h4>5. חשבון משתמש, הרשאות ועדכונים</h4>
            <p>המשתמש אחראי לשמירה על סודיות פרטי הכניסה שלו ולאימות כתובת האימייל לצורך שחזור סיסמה בעתיד. הרשאות ייעודיות באפליקציה (כגון הרשאת מדריך) ניתנות ומנוהלות לפי שיקול דעת מנהל המערכת. יוצר האפליקציה רשאי לעדכן את תכונות האפליקציה או את תנאי תקנון זה מעת לעת, והמשך השימוש באפליקציה מהווה הסכמה לתנאים המעודכנים.</p>
        </div>
        <div class="terms-copyright">${APP_COPYRIGHT} • ${APP_VERSION_LABEL}</div>
    </div>
`;

const TERMS_EN = `
    <div class="terms-content ltr">
        <div class="terms-section">
            <h4>1. Ownership & Intellectual Property</h4>
            <p>The RailShift application—including its name, design, user interface, source code, and mechanics—is the property of its creator and protected under applicable copyright laws. Copying, reproducing, or making commercial use of any part of the application without prior permission is prohibited.</p>
        </div>
        <div class="terms-section">
            <h4>2. Personal Utility Only (Unofficial App)</h4>
            <p>RailShift is a personal utility for tracking shift hours, bonuses, and travel time. It is not an official system of Israel Railways or any other employer, and does not replace official attendance, time-tracking, or payroll applications and systems. Users bear sole responsibility for verifying all calculations and hours.</p>
        </div>
        <div class="terms-section">
            <h4>3. "AS-IS" Disclaimer & Limitation of Liability</h4>
            <p>This application is provided strictly "AS-IS" and "AS-AVAILABLE" without warranties of any kind. The creator shall not be liable for any direct, indirect, or financial damages—including payroll discrepancies, calculation errors, or loss of local data. Use of the app is solely at the user's own risk.</p>
        </div>
        <div class="terms-section">
            <h4>4. Privacy & Data Security</h4>
            <p>The app stores only the data entered by the user: shift logs, account email, profile details (full name, role, home station, and profile photo or avatar), and last sign-in timestamp for maintenance and permission management. Authentication and cloud backup are managed and secured by Google Firebase: user passwords are encrypted on Google's servers and are never visible or accessible to the creator. In Guest mode, data is stored locally on the device only without cloud backup. User data is never sold or shared with third parties.</p>
        </div>
        <div class="terms-section">
            <h4>5. User Accounts, Permissions & Updates</h4>
            <p>Users are responsible for safeguarding their login credentials and verifying their email address for future password recovery. Special in-app permissions (such as instructor access) are granted and managed at the system administrator's discretion. The creator may update app features or these terms from time to time, and continued use constitutes acceptance of the updated terms.</p>
        </div>
        <div class="terms-copyright">© 2026 RailShift. All Rights Reserved • ${APP_VERSION_LABEL}</div>
    </div>
`;

export function openTermsModal() {
    let overlay = document.getElementById('termsModal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'termsModal';
        overlay.className = 'modal-backdrop';
        overlay.innerHTML = `
            <div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="termsModalTitle">
                <div class="sheet-handle-zone"><div class="sheet-handle"></div></div>
                <div class="modal-head">
                    <h2 class="modal-head-title" id="termsModalTitle">תקנון ופרטיות</h2>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <div class="terms-lang-switch" role="group" aria-label="שפת התקנון">
                            <button type="button" class="terms-lang-btn active" data-lang="he">עברית</button>
                            <button type="button" class="terms-lang-btn" data-lang="en">EN</button>
                        </div>
                        <button type="button" class="icon-btn" id="btnCloseTerms" aria-label="סגירה">
                            <span class="icon icon-md">${ICONS.x}</span>
                        </button>
                    </div>
                </div>
                <div class="modal-body" id="termsModalBody">${TERMS_HE}</div>
            </div>
        `;
        document.body.appendChild(overlay);

        const bodyEl = overlay.querySelector('#termsModalBody');
        const titleEl = overlay.querySelector('#termsModalTitle');
        const langBtns = overlay.querySelectorAll('.terms-lang-btn');

        langBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const lang = btn.dataset.lang;
                langBtns.forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
                titleEl.textContent = lang === 'en' ? 'Terms & Privacy' : 'תקנון ופרטיות';
                bodyEl.innerHTML = lang === 'en' ? TERMS_EN : TERMS_HE;
                bodyEl.scrollTop = 0;
            });
        });

        const close = () => {
            overlay.classList.remove('open');
            overlay.classList.add('closing');
            document.body.classList.remove('no-scroll');
            setTimeout(() => overlay.classList.remove('closing'), 230);
        };
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
        overlay.querySelector('#btnCloseTerms').addEventListener('click', close);
        attachSheetSwipeToClose(overlay.querySelector('.sheet-panel'), close, overlay);
    }

    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => overlay.classList.add('open'));
}
