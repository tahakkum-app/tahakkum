import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';

const robotSrc = fs.readFileSync(new URL('../public/robot.js', import.meta.url), 'utf8');
const page = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(robotSrc, sandbox);
const robot = sandbox.TahakkumRobot;
assert.ok(robot, 'robot api exposed');
assert.ok(robot.KB.length >= 18, 'knowledge base covers Tahakkum topics');

const cases = [
  ['أبدأ إزاي خطوة خطوة كتاجر؟', 'onboarding', 'ar'],
  ['استخدم تحكم كل يوم إزاي؟', 'daily', 'ar'],
  ['تحكم ينفع لمين؟', 'whofor', 'ar'],
  ['إيه فايدة تحكم ليا كتاجر؟', 'benefits', 'ar'],
  ['منتج ما ظهرش في التطبيق، أعمل إيه؟', 'troubleshoot', 'ar'],
  ['محتاج إيه عشان أربط مطعمي؟', 'requirements', 'ar'],
  ['بياناتي ومفاتيحي في أمان؟', 'security', 'ar'],
  ['How do I get started as a merchant?', 'onboarding', 'en'],
  ['اشرحلي كل تفاصيل تحكم', 'overview', 'ar'],
  ['اشرح لي كل تفاصيل تحكّم', 'overview', 'ar'],
  ['عرفني بتحكم وكل حاجه عنه', 'overview', 'ar'],
  ['Explain Tahakkum in full details', 'overview', 'en'],
  ['ما هو تحكّم؟', 'what', 'ar'],
  ['إيه المميزات؟', 'features', 'ar'],
  ['كام تطبيق بيرتبط؟', 'apps', 'ar'],
  ['بكام الاشتراك؟', 'pricing', 'ar'],
  ['إزاي أعمل حساب وترخيص؟', 'licensing', 'ar'],
  ['إزاي أربط التطبيقات بالـ API؟', 'api', 'ar'],
  ['الطلبات بتتقبل إزاي؟', 'orders', 'ar'],
  ['إزاي أدير قائمة الطعام وأوقف صنف 86؟', 'menu', 'ar'],
  ['إزاي أعمل عروض وخصم؟', 'offers', 'ar'],
  ['إزاي بيشتغل المخزون؟', 'inventory', 'ar'],
  ['إزاي تتحسب العمولة والفواتير؟', 'commissions', 'ar'],
  ['إزاي يرتبط بالكاشير POS؟', 'pos', 'ar'],
  ['أقدر أضيف أكتر من علامة تجارية وأقارن؟', 'brands', 'ar'],
  ['نسيت كلمة المرور', 'password', 'ar'],
  ['مش عارف أدخل تسجيل الدخول', 'login', 'ar'],
  ['إيه شروط الاستخدام ومشاركة الحساب؟', 'terms', 'ar'],
  ['المزامنة بتشتغل إزاي؟', 'sync', 'ar'],
  ['بيشتغل على الموبايل؟', 'mobile', 'ar'],
  ['أتواصل مع الدعم إزاي؟', 'support', 'ar'],
  ['What is Tahakkum?', 'what', 'en'],
  ['How much is the subscription price?', 'pricing', 'en'],
  ['How do I connect platforms via API?', 'api', 'en'],
  ['I forgot my password', 'password', 'en'],
  ['How does inventory work?', 'inventory', 'en'],
];
for (const [q, topic, lang] of cases) {
  const r = robot.answer(q, 'ar');
  assert.equal(r.topic, topic, `topic for: ${q} got ${r.topic}`);
  assert.equal(r.lang, lang, `lang for: ${q}`);
  assert.ok(r.text.length > 40, `substantive answer for: ${q}`);
  assert.ok(Array.isArray(r.follow), `follow-ups for: ${q}`);
}

// Overview must be a persuasive merchant sales explanation, not fallback.
const ov = robot.answer('اشرحلي كل تفاصيل تحكم');
assert.equal(ov.topic, 'overview');
for (const phrase of ['يوفّر عليك وقت', 'طلبات أسرع', 'منيو واحد', 'عروض ومخزون', 'ربحك واضح', 'فواتير وتقارير', 'العمولات', 'علاماتك كلها', 'POS', 'رسمي عبر API', 'بعد التعاقد', 'تواصل مع إدارة تحكّم']) {
  assert.ok(ov.text.includes(phrase), `sales overview includes: ${phrase}`);
}
assert.ok(ov.text.length > 1200, 'detailed sales overview');
const ovEn = robot.answer('Explain Tahakkum in full details');
for (const phrase of ['saves you time', 'Invoices and reports', 'Profit you can actually see', 'officially through its API', 'after contracting']) {
  assert.ok(ovEn.text.includes(phrase), `English sales overview includes: ${phrase}`);
}
// Pricing must never invent a figure.
assert.ok(robot.answer('بكام؟').text.includes('لسه ما اتعلنش'), 'pricing unknown in Arabic');
assert.ok(robot.answer('how much?').text.includes('not been officially announced'), 'pricing unknown in English');
// Terms answer keeps the owner-dictated wording.
assert.ok(robot.answer('شروط الاستخدام').text.includes('ممنوع إعادة بيع الحساب أو مشاركته'), 'terms wording preserved');
// Natural conversation: greeting, thanks, fallback with suggestions.
assert.equal(robot.answer('سلام').topic, 'greet');
assert.equal(robot.answer('شكرا').topic, 'thanks');
const rel = robot.answer('عندي مطعم وعاوز أفهم النظام');
assert.equal(rel.topic, 'overview', 'related merchant question gets overview, not fallback');
const fb = robot.answer('ما هي عاصمة فرنسا؟');
assert.equal(fb.topic, 'fallback');
assert.ok(fb.follow.length >= 3, 'fallback suggests follow-ups');
// Quick questions and follow-up labels exist in both languages.
assert.ok(robot.QUICK.ar.length >= 5 && robot.QUICK.en.length >= 5, 'quick questions AR/EN');
for (const item of robot.KB) {
  assert.ok(item.ar && item.en, `bilingual answer: ${item.id}`);
  for (const f of item.follow || []) assert.ok(robot.FOLLOW_Q[f], `follow-up label: ${f}`);
}
// Widget wiring: cute floating robot, typing, chips, no external AI key.
assert.ok(page.includes('<script src="/robot.js" defer></script>'), 'robot script included');
assert.ok(server.includes("text/javascript; charset=utf-8"), 'robot.js served as JavaScript');
assert.ok(robotSrc.includes('tkRobotBtn') && robotSrc.includes('tkFace') && robotSrc.includes('data:image/jpeg;base64,'), 'cute robot button with owner photo avatar');
assert.ok(robotSrc.includes('tkTyping'), 'typing indicator');
// Close/send icons are inline SVG, not font glyphs (glyphs render as boxes in some browsers).
assert.ok(!robotSrc.includes('✕') && !robotSrc.includes('➤'), 'no font-glyph icons in robot widget');
assert.ok((robotSrc.match(/<svg /g) || []).length >= 2, 'inline SVG icons for close and send');
assert.ok(robotSrc.includes('data-no-i18n'), 'robot excluded from page translator');
assert.ok(!/api[_-]?key|openai|anthropic/i.test(robotSrc), 'no external AI key needed');

console.log('robot-assistant ok');
