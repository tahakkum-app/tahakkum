import assert from 'node:assert';
import fs from 'node:fs';

const page = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const report = fs.readFileSync(new URL('../src/report.js', import.meta.url), 'utf8');
const docs = ['../README-AR.md', '../docs/API-ONBOARDING-AR.md', '../docs/FULL-AUDIT-AR.md']
  .map((p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')).join('\n');
const visible = page + server + report + docs;

const terms = 'هذا الترخيص خاص بالمطعم/العميل المسمى في الحساب فقط. ممنوع إعادة بيع الحساب أو مشاركته أو نقله لطرف آخر، وممنوع استخدام تحكم لمطعم غير المرخص له. يحق لإدارة تحكم إيقاف الترخيص عند المخالفة أو انتهاء مدة الاشتراك.';
assert.ok(page.includes(terms), 'owner-dictated terms text remains exact');
assert.ok(page.includes('حدّد العلامات التجارية التي ترغب في مقارنتها'), 'professional comparison wording');
assert.ok(page.includes('id="merchantBrief"'), 'merchant brief on login page');
assert.ok(page.includes('لا يبدأ الربط الفعلي بأي منصة قبل اكتمال تعاقدها ومفاتيحها ومساراتها المؤكدة.'), 'brief has no false ready claim');
assert.ok(server.includes('merchant-brief-start'), 'brief stripped from owner login page');
assert.ok(page.includes('.compare-picker input[type="checkbox"]'), 'square compare checkbox styling');
assert.ok(page.includes('width:26px;height:26px'), 'compare checkbox is square');
assert.ok(page.includes('border-radius:6px'), 'compare checkbox has clear square corners');
assert.ok(page.includes('@media(max-width:760px)'), 'mobile responsive rules');
assert.ok(page.includes('env(safe-area-inset-bottom)'), 'mobile safe-area spacing');
assert.ok(page.includes("localStorage.getItem('tahakkum_lang')"), 'language choice restored');
assert.ok(page.includes("localStorage.setItem('tahakkum_lang', lang)"), 'language choice persisted');
assert.ok(page.includes("document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl'"), 'RTL/LTR switch');
assert.ok(page.includes('MutationObserver'), 'dynamic UI content translated');
assert.ok(page.includes('About Tahakkum'), 'brief translated to English');
assert.ok(page.includes('The platform brings together all six food delivery platforms, HungerStation, Jahez, ToYou, Keeta, Ninja, and The Chefz, into a single unified interface, enabling centralized management of multiple brands and performance comparison across all platforms. Once the necessary agreements with each platform are finalized and the official integration credentials are obtained, the system will allow you to: Monitor incoming orders with automatic order acceptance. Manage menus, promotions, operational settings, and inventory from one centralized dashboard. Push updates and changes directly to the connected platforms. Integrate orders with the Point of Sale (POS) system, subject to the availability of the required agreements and technical documentation. Track sales, commission rates, invoices, and performance reports across all platforms. Integration Readiness: No actual integration with any platform will begin until the relevant commercial agreement is completed, official integration credentials are provided, and the required integration endpoints and technical specifications are verified.'), 'English merchant brief is exact user-provided text');
assert.ok(!page.includes('borders-') && !page.includes('orderss') && !page.includes('Order Number('), 'no wording replacement corrupted code identifiers');

for (const colloquial of ['علّم على البراندات اللي عاوز تقارنها', 'إيه محتاج تدخلك', 'لسه مفيش', 'شيك الاتصال', 'دخّل هنا ويسمع', 'ضيف منتج', 'المنيو والمنتجات', 'الكاشير POS', 'براند معلّم', 'ما اتحفظش', 'هيوصلك رابط']) {
  assert.equal(visible.includes(colloquial), false, `colloquial wording removed: ${colloquial}`);
}

console.log('language-ui ok');

// --- English completeness: simulate the real translator over every Arabic
// string in the page and every server message shown in the UI. ---
const i18nStart = page.indexOf('const I18N = [');
const i18nEnd = page.indexOf('];', i18nStart);
const I18N = eval(page.slice(i18nStart + 'const I18N = '.length, i18nEnd + 1));
const lang = 'en';
const translateString = eval(
  page.slice(page.indexOf('const I18N_SORTED'), page.indexOf('let translating')) + ';translateString',
);
const AR = /[\u0600-\u06FF]/;
const pageBody = page.slice(0, i18nStart) + page.slice(i18nEnd);
const runs = [...new Set(
  (pageBody.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%()\-—–:،.؟!«»\/·]*/g) || [])
    .map((x) => x.trim()).filter((x) => x.length > 1),
)];
for (const run of runs) {
  if (run === 'العربية') continue; // language-toggle label stays Arabic
  assert.ok(!AR.test(translateString(run)), `untranslated Arabic left in English UI: ${run} => ${translateString(run)}`);
}
for (const m of server.matchAll(/message_ar: '([^']+)'/g)) {
  assert.ok(!AR.test(translateString(m[1])), `untranslated server message: ${m[1]}`);
}
// No garbled English from partial-word replacement.
for (const [ar, en] of I18N) {
  assert.ok(!/Licenseed|orders number|16 characters|Suspend License|orderss/.test(en), `garbled English for ${ar}: ${en}`);
}
assert.equal(translateString('منصة تحكّم'), 'platform Tahakkum');
assert.equal(translateString('طلبات اليوم'), 'Orders Today');
assert.equal(translateString('إيقاف الصنف في جميع المنصات'), 'Deactivate Item on All Platforms');
assert.equal(translateString('جاهز للمتابعة'), 'Ready');
assert.equal(translateString('نسيت كلمة المرور؟'), 'Forgot your password?');
assert.equal(translateString('المبيعات اليومية (جميع المنصات)'), 'Daily Sales (All Platforms)');
assert.equal(translateString('حالة الترخيص: موقوف'), 'License Status: Suspended');
assert.equal(translateString('كلمة المرور الجديدة (١٠ أحرف على الأقل)'), 'New Password (at least 10 characters)');
// Dialogs and user data.
assert.ok(!/[^_]prompt\('[^']*[\u0600-\u06FF]/.test(pageBody), 'prompt() text translated');
assert.ok(!/[^_]confirm\('[^']*[\u0600-\u06FF]/.test(pageBody), 'confirm() text translated');
assert.ok(page.includes("pwdDlg.dir = document.documentElement.dir"), 'password dialog follows RTL/LTR');
assert.ok(page.includes('data-no-i18n'), 'user-entered names are not machine-translated');
assert.ok(!page.includes('الالوضع') && !page.includes('الوضع البيانات') && !page.includes('بيانات بيانات'), 'garbled Arabic source wording fixed');
console.log('english-completeness ok');
