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
assert.ok(!page.includes('borders-') && !page.includes('orderss') && !page.includes('Order Number('), 'no wording replacement corrupted code identifiers');

for (const colloquial of ['علّم على البراندات اللي عاوز تقارنها', 'إيه محتاج تدخلك', 'لسه مفيش', 'شيك الاتصال', 'دخّل هنا ويسمع', 'ضيف منتج', 'المنيو والمنتجات', 'الكاشير POS', 'براند معلّم', 'ما اتحفظش', 'هيوصلك رابط']) {
  assert.equal(visible.includes(colloquial), false, `colloquial wording removed: ${colloquial}`);
}

console.log('language-ui ok');
