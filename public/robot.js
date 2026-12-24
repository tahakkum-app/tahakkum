/* Tahakkum robot assistant: rule-based, no external AI key needed.
   Answers Tahakkum inquiries in Arabic/English with a natural tone,
   quick questions and follow-up suggestions. */
(function () {
  'use strict';

  var KB = [
    { id: 'what', keys: ['ما هو تحكم','ايه تحكم','إيه تحكم','what is tahakkum','about tahakkum','عن تحكم','نبذه','نبذة','يعني ايه تحكم'],
      ar: 'أهلًا بيك! تحكّم منصة واحدة بتجمع تطبيقات التوصيل الستة — هنقرستيشن، جاهز، تويو، كيتا، نينجا، وذا شيفز — في واجهة واحدة، فتدير الطلبات وقائمة الطعام والعروض والمخزون والتقارير من مكان واحد بدل ما تفتح بوابة كل تطبيق لوحدها.',
      en: 'Hi there! Tahakkum brings all six delivery platforms — HungerStation, Jahez, ToYou, Keeta, Ninja, and The Chefz — into one interface, so you manage orders, menu, offers, inventory, and reports from a single place instead of opening every portal separately.',
      follow: ['features','api','pricing'] },
    { id: 'features', keys: ['المميزات','مميزات','features','بيعمل ايه','يقدر يعمل','الخدمات','what can it do','امكانيات','إمكانيات'],
      ar: 'تحكّم يقدر: يستقبل الطلبات ويقبلها تلقائيًا، يدير قائمة الطعام والعروض ويرسلها للتطبيقات، يتابع المخزون وينبّهك قبل ما صنف يخلص، يوقف أي صنف (86) في كل التطبيقات، يحسب العمولات وصافي المبيعات والفواتير، يقارن بين علاماتك التجارية، ويربط الطلبات بنظام نقطة البيع (POS) بعد توفر التعاقد والمستندات.',
      en: 'Tahakkum can: receive and auto-accept orders, manage your menu and offers and push them to the platforms, track inventory and warn you before items run out, deactivate an item (86) everywhere, calculate commissions, net sales and invoices, compare your brands, and connect orders to your POS once contracts and documentation are in place.',
      follow: ['menu','inventory','pos'] },
    { id: 'apps', keys: ['التطبيقات','المنصات','platforms','apps','هنقرستيشن','جاهز','تويو','كيتا','نينجا','الشيفز','hungerstation','jahez','toyou','keeta','ninja','chefz','كام تطبيق'],
      ar: 'تحكّم مصمم لستة تطبيقات: هنقرستيشن، جاهز، تويو، كيتا، نينجا، وذا شيفز. كل تطبيق بيتربط رسميًا بواجهة برمجة التطبيقات (API) بعد التعاقد معاه واستلام مفاتيح الربط.',
      en: 'Tahakkum is built for six platforms: HungerStation, Jahez, ToYou, Keeta, Ninja, and The Chefz. Each one connects officially through its API after you contract with it and receive integration keys.',
      follow: ['api','features'] },
    { id: 'pricing', keys: ['السعر','الاسعار','الأسعار','بكام','التكلفه','التكلفة','الاشتراك','price','pricing','cost','how much','subscription fee'],
      ar: 'سعر الاشتراك لسه ما اتعلنش رسميًا، فمش هقدر أقولك رقم مؤكد. الأفضل تتواصل مع إدارة تحكّم وهي هتبلغك بالسعر ومدة الترخيص المناسبة لمطعمك. تحب تعرف إزاي بيتم إنشاء الحساب والترخيص؟',
      en: 'Subscription pricing has not been officially announced yet, so I cannot give you a confirmed figure. Please contact the Tahakkum administration for the price and licence term that fit your restaurant. Would you like to know how accounts and licences are created?',
      follow: ['licensing','support'] },
    { id: 'licensing', keys: ['ترخيص','الترخيص','حساب جديد','اشترك','تسجيل','انشاء حساب','إنشاء حساب','license','licence','sign up','signup','register','new account','ازاي اشترك','كيف اشترك'],
      ar: 'الحساب ما بيتعملش بتسجيل ذاتي؛ إدارة تحكّم هي اللي بتنشئ حساب العميل والترخيص باسم المطعم، وبعدها تدخل بنفس رابط تحكّم باسم المستخدم وكلمة المرور. الترخيص خاص بالمطعم المسمى في الحساب فقط، ولو انتهى أو اتوقف بيتمنع الدخول والمزامنة لحد ما يتجدد.',
      en: 'There is no self-signup; the Tahakkum administration creates your client account and licence in the restaurant name, then you sign in at the same Tahakkum link. The licence belongs only to the named restaurant, and if it expires or is suspended, access and sync pause until it is renewed.',
      follow: ['pricing','terms','password'] },
    { id: 'api', keys: ['api','ربط','التعاقد','مفاتيح','keys','integration','connect','اربط','كيف اربط','ازاي اربط','webhook','ويب هوك'],
      ar: 'الربط بيتم رسميًا لكل تطبيق على حدة: أولًا التعاقد مع التطبيق، وبعدها تستلم مفاتيح الربط (API Key وSecret) ومعرّف التاجر أو السلسلة أو الفرع، ومستندات مسارات الطلبات وقائمة الطعام والعروض والعمليات، ورابط Webhook للطلبات الجديدة والملغاة وتحديثات الحالة، وبيئة اختبار. بتدخل البيانات دي في إعدادات التطبيق داخل تحكّم، والمزامنة بتبدأ فورًا وبتتكرر كل 10 دقائق. ملحوظة مهمة: اسم مستخدم وكلمة مرور بوابة التطبيق مش كفاية للربط.',
      en: 'Each platform connects officially: first you contract with the platform, then you receive API keys (API Key and Secret), your merchant/chain/branch ID, endpoint documentation for orders, menu, offers and operations, a webhook for new/cancelled orders and status updates, and a test environment. You enter these in the platform settings inside Tahakkum and sync starts immediately, then repeats every 10 minutes. Note: a portal username and password alone are not enough.',
      follow: ['sync','menu','pos'] },
    { id: 'orders', keys: ['الطلبات','طلب جديد','قبول الطلب','orders','accept order','auto accept','تلقائي','الغاء طلب','إلغاء'],
      ar: 'الطلبات بتوصل تحكّم من التطبيقات المرتبطة وبتتقبل تلقائيًا دائمًا، عشان الموظف ما يضيعش وقت في القبول اليدوي، وبعدها بتتبعت لنظام نقطة البيع لو مربوط. الطلبات الملغاة بيوصلك بيها تنبيه، وتقدر تفعّل أو توقف تنبيهات الطلب الجديد والملغي لكل تطبيق.',
      en: 'Orders arrive from connected platforms and are always accepted automatically, so staff never waste time on manual acceptance, then they are pushed to your POS if connected. You get alerts for cancelled orders, and you can toggle new/cancelled order alerts per platform.',
      follow: ['pos','inventory','commissions'] },
    { id: 'menu', keys: ['قائمة الطعام','المنيو','منتج','منتجات','menu','products','اضافة صنف','إضافة صنف','86','ايقاف صنف','إيقاف صنف','bulk','استيراد'],
      ar: 'من قسم قائمة الطعام تقدر تضيف منتج واحد أو منتجات كتير مرة واحدة، أو تلصق صفوف من Excel، وبعد الحفظ بيتبعت لكل التطبيقات الستة وبيظهر جنب كل تطبيق وصل ولا بانتظار التعاقد. المنتج بيفضل مسودة لحد ما كل التطبيقات تأكد وصوله. ولإيقاف صنف (86) بتختاره من قائمة منسدلة فيها كل أصناف قائمتك بالظبط وتدوس إيقاف.',
      en: 'In the menu section you can add one product or many at once, or paste rows from Excel; after saving, it is sent to all six platforms with a per-platform status. A product stays a draft until every platform confirms. To deactivate an item (86), pick it from a dropdown listing exactly your menu items and tap deactivate.',
      follow: ['offers','inventory','api'] },
    { id: 'offers', keys: ['عروض','عرض','خصم','offers','discount','promotion','كوبون'],
      ar: 'تقدر تنشئ العروض والخصومات من تحكّم مرة واحدة، وهي بتتنشر على التطبيقات المرتبطة مع متابعة حالة وصولها لكل تطبيق، بدل ما تعيد إدخال العرض في كل بوابة.',
      en: 'You create offers and discounts once in Tahakkum and they are published to the connected platforms, with delivery status per platform, instead of re-entering the offer in every portal.',
      follow: ['menu','commissions'] },
    { id: 'inventory', keys: ['مخزون','المخزون','inventory','stock','كمية','الكميه','نفد','خلص'],
      ar: 'في قائمة الطعام تقدر تدخل كمية كل صنف، وتحكّم بيخصم منها مع كل طلب ويريك المتبقي، وبينبّهك قبل ما الصنف يخلص حسب حد التنبيه اللي تحدده. لو الكمية وصلت صفر الصنف بيقف تلقائيًا، ولما تزود الكمية بيرجع يشتغل، ولو طلب اتلغى الكمية بترجع.',
      en: 'Enter a quantity for each menu item and Tahakkum deducts it with every order, shows what remains, and warns you before it runs out based on your threshold. At zero the item deactivates automatically, restocking reactivates it, and cancelled orders restore the quantity.',
      follow: ['menu','orders'] },
    { id: 'commissions', keys: ['عمولة','العمولة','عمولات','commission','صافي','فواتير','فاتورة','invoice','تقارير','reports','مبيعات','sales'],
      ar: 'تقدر تدخل نسبة عمولة كل تطبيق، وتحكّم بيحسب العمولة وصافي المبيعات بعد العمولة بنفس الطريقة في لوحة المتابعة والفواتير والتقارير عشان الأرقام ما تختلفش. وفيه محاكي عمولة يجرب النسب قبل ما تعتمدها، مع إمكانية حساب ضريبة القيمة المضافة على العمولة.',
      en: 'Enter each platform commission percentage and Tahakkum calculates commission and net sales consistently across the dashboard, invoices, and reports so numbers never disagree. A commission simulator lets you test rates first, including optional VAT on commission.',
      follow: ['brands','features'] },
    { id: 'pos', keys: ['pos','كاشير','نقطة البيع','نقطه البيع','cashier','point of sale'],
      ar: 'تحكّم يستقبل الطلب ويقبله تلقائيًا وبعدين يبعته لنظام نقطة البيع (الكاشير)، ويرجع منه حالة الطلب: مقبول، بيتحضر، جاهز، اتسلم للمندوب، اتوصل، أو اتلغى. التفعيل الرسمي محتاج تعاقد ومستندات من شركة نظام نقطة البيع.',
      en: 'Tahakkum receives and auto-accepts the order, pushes it to your POS (cashier system), and receives status back: accepted, preparing, ready, picked up, delivered, or cancelled. Official activation needs a contract and documentation from your POS provider.',
      follow: ['orders','api'] },
    { id: 'brands', keys: ['علامات','علامة تجارية','براند','brands','مقارنة','مقارنه','compare','اكثر من مطعم','أكثر من مطعم'],
      ar: 'تقدر تضيف أي عدد من العلامات التجارية في حسابك، وتتنقل بينها من الأعلى فتظهر بيانات وتطبيقات كل علامة لوحدها. وفي المقارنة بتعلّم على العلامات اللي عاوز تقارنها فتظهر أرقامها بس: الطلبات والمبيعات والصافي ومتوسط الطلب ونسبة الإلغاء، مع الأقوى والأضعف.',
      en: 'You can add any number of brands to your account and switch between them at the top, each with its own data and platforms. In comparison, tick the brands you want and only their numbers show: orders, sales, net, average order, cancellation rate, plus strongest and weakest.',
      follow: ['commissions','licensing'] },
    { id: 'password', keys: ['كلمة المرور','كلمه المرور','نسيت','password','forgot','reset','تغيير كلمة'],
      ar: 'لو نسيت كلمة المرور دوس «نسيت كلمة المرور؟» في صفحة الدخول وهيوصلك رابط تعيين كلمة جديدة صالح 30 دقيقة ويستخدم مرة واحدة، ولو الإيميل ما وصلش إدارة تحكّم تقدر تولّد لك رابط استعادة. كلمة المرور الأولى للعميل لازم تكون 8 أحرف على الأقل أو تتساب فاضية فيتولد واحدة مؤقتة.',
      en: 'Tap "Forgot your password?" on the login page to get a reset link valid for 30 minutes and single use; if the email does not arrive, the Tahakkum administration can generate a reset link for you. A client initial password must be at least 8 characters, or left blank to generate a temporary one.',
      follow: ['login','terms'] },
    { id: 'login', keys: ['تسجيل الدخول','مش عارف ادخل','لا استطيع الدخول','login','sign in','الدخول','مش بيفتح'],
      ar: 'الدخول من نفس رابط تحكّم للمالك والعميل: المالك بيفتح مباشرة، والعميل بعد ما يدخل بياناته الصحيحة بتظهر له شروط الاستخدام يوافق عليها وبعدين يفتح التطبيق. لو البيانات غلط هتظهر رسالة خطأ بس من غير الشروط. ولو ترخيصك منتهي أو موقوف الدخول بيتمنع لحد التجديد.',
      en: 'Owner and client use the same Tahakkum link: the owner opens directly, while a client with correct credentials sees the terms of use to agree to before the app opens. Wrong credentials only show an error, no terms. An expired or suspended licence blocks sign-in until renewed.',
      follow: ['password','terms','licensing'] },
    { id: 'terms', keys: ['شروط','الشروط','مشاركة الحساب','مشاركه','terms','share account','اعادة بيع','إعادة بيع'],
      ar: 'شروط الاستخدام: هذا الترخيص خاص بالمطعم/العميل المسمى في الحساب فقط. ممنوع إعادة بيع الحساب أو مشاركته أو نقله لطرف آخر، وممنوع استخدام تحكم لمطعم غير المرخص له. يحق لإدارة تحكم إيقاف الترخيص عند المخالفة أو انتهاء مدة الاشتراك. وكمان الحساب بيشتغل في جلسة واحدة بس، فدخول جديد بيخرج الجلسة القديمة.',
      en: 'Terms of use: this licence is only for the restaurant/client named in the account. Reselling, sharing, or transferring the account is prohibited, as is using Tahakkum for an unlicensed restaurant. Tahakkum administration may suspend the licence on violation or subscription expiry. The account also allows one active session, so a new sign-in ends the old session.',
      follow: ['licensing','login'] },
    { id: 'sync', keys: ['مزامنة','المزامنه','sync','مش بيسمع','لا يصل','ما وصلش','تاخير','تأخير','بيانات قديمة'],
      ar: 'المزامنة بتبدأ فور إدخال مفاتيح ربط كاملة، وبعدين بتتكرر كل 10 دقائق ومع تشغيل النظام، والطلبات الجديدة بتوصل لحظيًا بالـ Webhook. لو تطبيق لسه «بانتظار التعاقد» أو مفاتيحه ناقصة، مش هيحصل أي اتصال بيه لحد ما التعاقد والمفاتيح والمسارات المؤكدة تكتمل. لو المزامنة واقفة رغم اكتمال البيانات، تواصل مع الدعم.',
      en: 'Sync starts as soon as complete keys are entered, repeats every 10 minutes and on startup, and new orders arrive instantly via webhook. If a platform is still awaiting contract or its keys are incomplete, no connection is made until contract, keys, and confirmed endpoints are complete. If sync is stuck despite complete data, contact support.',
      follow: ['api','support'] },
    { id: 'mobile', keys: ['موبايل','جوال','هاتف','mobile','phone','تطبيق تحكم','app'],
      ar: 'تحكّم بيشتغل من متصفح الموبايل أو الكمبيوتر بنفس الرابط، والواجهة متظبطة للشاشات الصغيرة، ومتاحة بالعربي والإنجليزي من زر اللغة.',
      en: 'Tahakkum runs in your phone or computer browser at the same link, the interface is optimized for small screens, and it is available in Arabic and English from the language button.',
      follow: ['features','login'] },
    { id: 'support', keys: ['دعم','الدعم','تواصل','مساعدة','مساعده','support','contact','help','مشكلة','مشكله','عطل'],
      ar: 'أنا أقدر أجاوبك عن كل ما يخص تحكّم هنا، لكن لو مشكلتك محتاجة تدخل بشري — زي تجديد ترخيص أو رابط استعادة كلمة مرور أو ربط تطبيق — تواصل مع إدارة تحكّم واشرح لها اسم المطعم والمشكلة بالظبط، وهي هتتابع معاك.',
      en: 'I can answer Tahakkum questions here, but if your issue needs a human — licence renewal, a password reset link, or platform integration — contact the Tahakkum administration with your restaurant name and the exact problem, and they will follow up.',
      follow: ['licensing','password','api'] }
  ];

  var QUICK = {
    ar: ['ما هو تحكّم؟','إيه المميزات؟','إزاي أربط التطبيقات؟','بكام الاشتراك؟','نسيت كلمة المرور'],
    en: ['What is Tahakkum?','What are the features?','How do I connect platforms?','How much is it?','I forgot my password']
  };
  var FOLLOW_Q = {
    features: { ar: 'إيه المميزات؟', en: 'What are the features?' },
    api: { ar: 'إزاي أربط التطبيقات؟', en: 'How do I connect platforms?' },
    pricing: { ar: 'بكام الاشتراك؟', en: 'How much is it?' },
    licensing: { ar: 'إزاي أعمل حساب وترخيص؟', en: 'How do I get an account and licence?' },
    menu: { ar: 'إزاي أدير قائمة الطعام؟', en: 'How do I manage the menu?' },
    offers: { ar: 'إزاي أعمل عروض؟', en: 'How do I create offers?' },
    inventory: { ar: 'إزاي بيشتغل المخزون؟', en: 'How does inventory work?' },
    pos: { ar: 'إزاي يرتبط بالكاشير؟', en: 'How does POS integration work?' },
    orders: { ar: 'الطلبات بتتقبل إزاي؟', en: 'How are orders accepted?' },
    commissions: { ar: 'إزاي تتحسب العمولة؟', en: 'How is commission calculated?' },
    brands: { ar: 'أقدر أضيف أكتر من علامة؟', en: 'Can I add more than one brand?' },
    password: { ar: 'نسيت كلمة المرور', en: 'I forgot my password' },
    login: { ar: 'مش عارف أدخل', en: 'I cannot sign in' },
    terms: { ar: 'إيه شروط الاستخدام؟', en: 'What are the terms of use?' },
    sync: { ar: 'المزامنة بتشتغل إزاي؟', en: 'How does sync work?' },
    support: { ar: 'أتواصل مع الدعم إزاي؟', en: 'How do I contact support?' }
  };

  function normalize(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[؟?!.,،؛:;()«»"']/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function detectLang(q, fallback) {
    if (/[\u0600-\u06FF]/.test(q)) return 'ar';
    if (/[a-z]/i.test(q)) return 'en';
    return fallback || 'ar';
  }

  var lastTopic = null;
  function answer(question, fallbackLang) {
    var lang = detectLang(question, fallbackLang);
    var q = ' ' + normalize(question) + ' ';
    var greet = /(^|\s)(سلام|مرحبا|اهلا|هاي|صباح الخير|مساء الخير|hello|hi|hey)(\s|$)/;
    var thanks = /(شكرا|تسلم|ممتاز|رائع|thanks|thank you|great)/;
    var bye = /(^|\s)(مع السلامه|باي|bye|goodbye)(\s|$)/;
    if (greet.test(q) && q.trim().split(' ').length <= 4) {
      return { lang: lang, topic: 'greet', follow: ['features','pricing','api'],
        text: lang === 'ar' ? 'أهلًا وسهلًا بيك في تحكّم! أنا روبوت تحكّم، اسألني عن المميزات أو الربط أو الترخيص أو أي حاجة تخص النظام.' : 'Welcome to Tahakkum! I am the Tahakkum robot — ask me about features, integration, licensing, or anything about the system.' };
    }
    if (thanks.test(q) && q.trim().split(' ').length <= 5) {
      return { lang: lang, topic: 'thanks', follow: ['features','support'],
        text: lang === 'ar' ? 'العفو، سعيد إني قدرت أساعدك! لو احتجت أي حاجة تانية عن تحكّم أنا موجود.' : 'You are welcome, glad I could help! If you need anything else about Tahakkum, I am here.' };
    }
    if (bye.test(q)) {
      return { lang: lang, topic: 'bye', follow: [],
        text: lang === 'ar' ? 'مع السلامة، ونشوفك قريب في تحكّم!' : 'Goodbye, see you soon in Tahakkum!' };
    }
    var best = null, bestScore = 0;
    KB.forEach(function (item) {
      var score = 0;
      item.keys.forEach(function (k) {
        var nk = normalize(k);
        if (nk && q.indexOf(nk) >= 0) score += nk.split(' ').length * 2 + (nk.length > 6 ? 1 : 0);
      });
      if (score > bestScore) { bestScore = score; best = item; }
    });
    // Short follow-ups like "وبكام؟" / "and the price?" reuse context.
    if (!best && lastTopic && /^\s*(و|طيب|تمام|and|what about)\b/.test(normalize(question))) {
      best = KB.filter(function (i) { return i.id === lastTopic; })[0] || null;
    }
    if (best) {
      lastTopic = best.id;
      return { lang: lang, topic: best.id, follow: best.follow || [], text: best[lang] || best.ar };
    }
    return { lang: lang, topic: 'fallback', follow: ['features','api','support'],
      text: lang === 'ar'
        ? 'سؤال حلو! أنا متخصص في تحكّم بس، فجرّب تسألني عن المميزات، ربط التطبيقات، الترخيص، قائمة الطعام، المخزون، العمولات، أو كلمة المرور. ولو موضوعك محتاج تدخل بشري، إدارة تحكّم تقدر تساعدك مباشرة.'
        : 'Good question! I specialize in Tahakkum, so try asking about features, platform integration, licensing, menu, inventory, commissions, or passwords. If your topic needs a human, the Tahakkum administration can help directly.' };
  }

  var api = { KB: KB, QUICK: QUICK, FOLLOW_Q: FOLLOW_Q, answer: answer, normalize: normalize };
  if (typeof globalThis !== 'undefined') globalThis.TahakkumRobot = api;
  if (typeof document === 'undefined') return;

  var CSS = ''
    + '#tkRobot{position:fixed;bottom:calc(18px + env(safe-area-inset-bottom));inset-inline-end:18px;z-index:9999;font-family:inherit}'
    + '#tkRobotBtn{width:64px;height:64px;border-radius:50%;border:3px solid #fff;background:linear-gradient(145deg,#00c2a8,#00796f 60%,#0b3552);box-shadow:0 16px 34px -12px rgba(0,121,111,.75);cursor:pointer;display:grid;place-items:center;padding:0;animation:tkBob 2.6s ease-in-out infinite}'
    + '#tkRobotBtn:hover{transform:scale(1.06)}'
    + '@keyframes tkBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}'
    + '#tkRobotBtn svg{width:44px;height:44px}'
    + '#tkRobotDot{position:absolute;top:-2px;inset-inline-end:-2px;width:16px;height:16px;border-radius:50%;background:#ffb020;border:3px solid #fff}'
    + '#tkRobotPanel{position:absolute;bottom:76px;inset-inline-end:0;width:min(370px,calc(100vw - 28px));height:min(540px,calc(100dvh - 120px));background:#fff;border-radius:24px;box-shadow:0 30px 70px -24px rgba(7,26,44,.55);display:none;flex-direction:column;overflow:hidden;border:1px solid #dbe6ee}'
    + '#tkRobot.open #tkRobotPanel{display:flex}'
    + '#tkRobotHead{background:linear-gradient(135deg,#071a2c,#0b4a67 60%,#008f84);color:#fff;padding:14px 16px;display:flex;align-items:center;gap:11px}'
    + '#tkRobotHead svg{width:40px;height:40px;flex:0 0 auto}'
    + '#tkRobotHead b{font-size:16px;display:block;line-height:1.3}'
    + '#tkRobotHead span{font-size:12px;color:#b9f1e8}'
    + '#tkRobotClose{margin-inline-start:auto;background:rgba(255,255,255,.16);color:#fff;border:0;width:34px;height:34px;border-radius:50%;font-size:17px;cursor:pointer;box-shadow:none}'
    + '#tkRobotMsgs{flex:1;overflow-y:auto;padding:14px;background:linear-gradient(180deg,#f2fbf8,#fff8ea);display:flex;flex-direction:column;gap:9px}'
    + '.tkMsg{max-width:86%;padding:10px 13px;border-radius:17px;font-size:14px;line-height:1.75;white-space:pre-wrap;word-break:break-word}'
    + '.tkBot{background:#fff;color:#173b3a;border:1px solid #d9ece7;border-bottom-inline-start-radius:5px;align-self:flex-start;box-shadow:0 6px 16px -12px rgba(7,26,44,.4)}'
    + '.tkUser{background:linear-gradient(135deg,#00a99d,#00796f);color:#fff;border-bottom-inline-end-radius:5px;align-self:flex-end}'
    + '.tkTyping{display:inline-flex;gap:4px;padding:13px 15px}.tkTyping i{width:7px;height:7px;border-radius:50%;background:#00a99d;animation:tkBlink 1s infinite}.tkTyping i:nth-child(2){animation-delay:.18s}.tkTyping i:nth-child(3){animation-delay:.36s}'
    + '@keyframes tkBlink{0%,100%{opacity:.25;transform:translateY(0)}50%{opacity:1;transform:translateY(-3px)}}'
    + '#tkRobotChips{display:flex;flex-wrap:wrap;gap:7px;padding:10px 12px 4px;background:#fff}'
    + '.tkChip{border:1.5px solid #bfe3dc;background:#f2fbf8;color:#00796f;border-radius:999px;padding:7px 12px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:none;min-height:0}'
    + '.tkChip:hover{background:#e2f5ef}'
    + '#tkRobotForm{display:flex;gap:8px;padding:10px 12px calc(12px + env(safe-area-inset-bottom));background:#fff}'
    + '#tkRobotInput{flex:1;border:1.5px solid #dbe6ee;border-radius:999px;padding:11px 15px;font-size:15px;font-family:inherit;background:#f8fbfd;min-height:0}'
    + '#tkRobotSend{width:46px;height:46px;border-radius:50%;border:0;background:linear-gradient(135deg,#ffb020,#ff8a00);color:#fff;font-size:19px;cursor:pointer;flex:0 0 auto;box-shadow:0 10px 20px -10px rgba(255,138,0,.8)}'
    + '@media(max-width:520px){#tkRobotPanel{height:min(560px,calc(100dvh - 104px))}#tkRobotBtn{width:58px;height:58px}}'
    + '@media(prefers-reduced-motion:reduce){#tkRobotBtn{animation:none}}';

  var ROBOT_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true">'
    + '<line x1="32" y1="6" x2="32" y2="15" stroke="#ffb020" stroke-width="3.5" stroke-linecap="round"/>'
    + '<circle cx="32" cy="5" r="4" fill="#ffb020"/>'
    + '<rect x="7" y="26" width="6" height="13" rx="3" fill="#ffb020"/><rect x="51" y="26" width="6" height="13" rx="3" fill="#ffb020"/>'
    + '<rect x="12" y="14" width="40" height="36" rx="13" fill="#ffffff"/>'
    + '<rect x="17" y="20" width="30" height="24" rx="9" fill="#071a2c"/>'
    + '<circle cx="26" cy="30" r="3.6" fill="#2ee6c8"/><circle cx="38" cy="30" r="3.6" fill="#2ee6c8"/>'
    + '<circle cx="27.3" cy="28.7" r="1.2" fill="#fff"/><circle cx="39.3" cy="28.7" r="1.2" fill="#fff"/>'
    + '<path d="M26 38 Q32 43 38 38" stroke="#ffb020" stroke-width="3" fill="none" stroke-linecap="round"/>'
    + '<circle cx="20" cy="37" r="2.6" fill="#ffb3c1" opacity=".85"/><circle cx="44" cy="37" r="2.6" fill="#ffb3c1" opacity=".85"/>'
    + '<rect x="24" y="52" width="16" height="6" rx="3" fill="#ffb020"/></svg>';

  function uiLang() { return document.documentElement.lang === 'en' ? 'en' : 'ar'; }
  var TEXT = {
    ar: { title: 'روبوت تحكّم', sub: 'متصل — بيرد عليك فورًا', ph: 'اسألني عن تحكّم…', open: 'افتح روبوت تحكّم', close: 'إغلاق',
      hello: 'أهلًا بيك! أنا روبوت تحكّم 🤖 اسألني عن أي حاجة تخص النظام، أو اختار سؤال من تحت.' },
    en: { title: 'Tahakkum Robot', sub: 'Online — replies instantly', ph: 'Ask me about Tahakkum…', open: 'Open Tahakkum robot', close: 'Close',
      hello: 'Hello! I am the Tahakkum robot 🤖 Ask me anything about the system, or pick a question below.' }
  };

  function init() {
    var style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    var root = document.createElement('div'); root.id = 'tkRobot'; root.setAttribute('data-no-i18n', '');
    root.innerHTML = '<div id="tkRobotPanel" role="dialog" aria-modal="false">'
      + '<div id="tkRobotHead">' + ROBOT_SVG + '<div><b id="tkRobotTitle"></b><span id="tkRobotSub"></span></div>'
      + '<button id="tkRobotClose" type="button">✕</button></div>'
      + '<div id="tkRobotMsgs"></div><div id="tkRobotChips"></div>'
      + '<form id="tkRobotForm"><input id="tkRobotInput" autocomplete="off"><button id="tkRobotSend" type="submit" aria-label="Send">➤</button></form></div>'
      + '<button id="tkRobotBtn" type="button">' + ROBOT_SVG + '<span id="tkRobotDot"></span></button>';
    document.body.appendChild(root);
    var msgs = root.querySelector('#tkRobotMsgs'), chips = root.querySelector('#tkRobotChips');
    var input = root.querySelector('#tkRobotInput'), greeted = false;

    function renderChrome() {
      var t = TEXT[uiLang()];
      root.querySelector('#tkRobotTitle').textContent = t.title;
      root.querySelector('#tkRobotSub').textContent = t.sub;
      root.querySelector('#tkRobotBtn').setAttribute('aria-label', t.open);
      root.querySelector('#tkRobotClose').setAttribute('aria-label', t.close);
      input.placeholder = t.ph;
    }
    function addMsg(text, cls) {
      var d = document.createElement('div'); d.className = 'tkMsg ' + cls; d.textContent = text;
      msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d;
    }
    function setChips(list, lang) {
      chips.innerHTML = '';
      list.forEach(function (q) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'tkChip'; b.textContent = q;
        b.onclick = function () { ask(q); };
        chips.appendChild(b);
      });
    }
    function ask(q) {
      q = String(q || '').trim(); if (!q) return;
      addMsg(q, 'tkUser'); input.value = '';
      var typing = addMsg('', 'tkBot tkTyping'); typing.innerHTML = '<i></i><i></i><i></i>';
      setTimeout(function () {
        var r = answer(q, uiLang());
        typing.className = 'tkMsg tkBot'; typing.textContent = r.text;
        msgs.scrollTop = msgs.scrollHeight;
        var followQs = (r.follow || []).map(function (id) { return FOLLOW_Q[id] && FOLLOW_Q[id][r.lang]; }).filter(Boolean);
        setChips(followQs.length ? followQs : QUICK[r.lang], r.lang);
      }, 650);
    }
    root.querySelector('#tkRobotBtn').onclick = function () {
      root.classList.toggle('open');
      var dot = root.querySelector('#tkRobotDot'); if (dot) dot.remove();
      if (root.classList.contains('open')) {
        renderChrome();
        if (!greeted) { greeted = true; addMsg(TEXT[uiLang()].hello, 'tkBot'); setChips(QUICK[uiLang()], uiLang()); }
        setTimeout(function () { input.focus(); }, 60);
      }
    };
    root.querySelector('#tkRobotClose').onclick = function () { root.classList.remove('open'); };
    root.querySelector('#tkRobotForm').onsubmit = function (e) { e.preventDefault(); ask(input.value); };
    new MutationObserver(renderChrome).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    renderChrome();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
