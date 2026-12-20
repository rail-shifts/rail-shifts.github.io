// Terms of Use, Copyright & Privacy modal tailored specifically for RailShift
import { ICONS } from './icons.js';
import { APP_COPYRIGHT, APP_VERSION_LABEL } from './version.js';

export function openTermsModal() {
    let overlay = document.getElementById('termsModal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'termsModal';
        overlay.className = 'modal-backdrop';
        overlay.innerHTML = `
            <div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="termsModalTitle">
                <div class="sheet-handle"></div>
                <div class="modal-head">
                    <h2 class="modal-head-title" id="termsModalTitle">תקנון שימוש, זכויות יוצרים ופרטיות</h2>
                    <button type="button" class="icon-btn" id="btnCloseTerms" aria-label="סגירה">
                        <span class="icon icon-md">${ICONS.x}</span>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="terms-content">
                        <div class="terms-section">
                            <h4>1. בעלות וקניין רוחני</h4>
                            <p>אפליקציית RailShift, לרבות שמה, העיצוב, הממשק, קוד המקור והמנגנונים בה, הינם קניינו של יוצר האפליקציה ומוגנים בדיני זכויות יוצרים. אין להעתיק, לשכפל או לעשות שימוש מסחרי באפליקציה או בחלקים ממנה ללא אישור מראש.</p>
                        </div>
                        <div class="terms-section">
                            <h4>2. כלי עזר אישי בלבד (אינה מערכת רשמית)</h4>
                            <p>RailShift היא אפליקציית עזר אישית לתיעוד ומעקב אחר שעות משמרות, פרמיה ונל״ת. האפליקציה אינה מערכת רשמית של רכבת ישראל או של כל מעסיק אחר, ואינה מחליפה את סידור העבודה, דיווח הנוכחות או תלוש השכר הרשמיים. האחריות לבדיקת נכונות השעות והחישובים חלה על המשתמש בלבד.</p>
                        </div>
                        <div class="terms-section">
                            <h4>3. הסרת אחריות (AS-IS)</h4>
                            <p>השירות מסופק כפי שהוא (AS-IS) וללא התחייבות לזמינות רציפה או להיעדר שגיאות. יוצר האפליקציה לא יישא באחריות לכל נזק ישיר, עקיף או כספי — לרבות הפרשי שכר, אי-דיוקים בחישוב או אובדן נתונים מקומיים. השימוש באפליקציה הוא על אחריות המשתמש בלבד.</p>
                        </div>
                        <div class="terms-section">
                            <h4>4. פרטיות ואבטחת מידע</h4>
                            <p>האפליקציה שומרת אך ורק את המידע שהמשתמש בוחר להזין (נתוני משמרות וכתובת אימייל לצורך זיהוי). מנגנון ההתחברות והגיבוי לענן מנוהלים ומאובטחים באמצעות Google Firebase: סיסמאות המשתמשים מוצפנות בשרתי Google ואינן גלויות או נגישות ליוצר האפליקציה. במצב "אורח", הנתונים נשמרים מקומית במכשיר בלבד ואינם מגובים בענן. המידע אינו נמכר ואינו מועבר לצדדים שלישיים.</p>
                        </div>
                        <div class="terms-copyright">${APP_COPYRIGHT} • ${APP_VERSION_LABEL}</div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const close = () => {
            overlay.classList.remove('open');
            document.body.classList.remove('no-scroll');
        };
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
        overlay.querySelector('#btnCloseTerms').addEventListener('click', close);
    }

    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => overlay.classList.add('open'));
}
