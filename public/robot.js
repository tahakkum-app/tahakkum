/* Tahakkum robot assistant: rule-based, no external AI key needed.
   Answers Tahakkum inquiries in Arabic/English with a natural tone,
   quick questions and follow-up suggestions. */
(function () {
  'use strict';

  var KB = [
    { id: 'overview', keys: ['اشرحلي كل تفاصيل تحكم','اشرح لي كل تفاصيل تحكم','كل تفاصيل تحكم','تفاصيل تحكم','اشرح تحكم','اشرحلي تحكم','عرفني بتحكم','كل حاجه عن تحكم','كل شيء عن تحكم','شرح كامل','شرح تحكم','تفاصيل النظام','explain tahakkum','full details','all details','tell me everything','overview'],
      ar: 'لو مطعمك شغال على أكتر من تطبيق توصيل، تحكّم هيوفّر عليك وقت ومجهود كل يوم: بدل ما تفتح ست بوابات وتتابع كل تطبيق لوحده، هتلاقي هنقرستيشن وجاهز وتويو وكيتا ونينجا وذا شيفز قدامك في شاشة واحدة، وتتحكم في شغلك كله من مكان واحد.\n\n• طلبات أسرع وغلطات أقل: الطلبات بتوصل وبتتقبل تلقائيًا، مع تنبيهات للجديد والملغي، ففريقك يركّز في التحضير والخدمة بدل القبول اليدوي والمتابعة بين البوابات.\n• منيو واحد لكل التطبيقات: تضيف منتج أو منتجات كتير مرة واحدة أو تلصق من Excel، وتبعتها للتطبيقات مع حالة وصول كل تطبيق. ولو صنف خلص، توقفه (86) من قائمة أصنافك بالظبط بدل ما تلف على كل تطبيق.\n• عروض ومخزون تحت السيطرة: تعمل العرض مرة واحدة وتنشره على التطبيقات المرتبطة، والمخزون بيخصم مع الطلبات وينبّهك قبل النفاد ويوقف الصنف عند صفر ويرجّع الكمية عند الإلغاء، فتقل الطلبات الملغاة وشكاوى الأصناف غير المتاحة.\n• ربحك واضح بالأرقام: تدخل نسبة عمولة كل تطبيق، وتحكّم يحسب العمولة وصافي المبيعات بعدها بنفس الطريقة في المتابعة والفواتير والتقارير، مع محاكي عمولة وضريبة اختيارية على العمولة. يعني تعرف كل تطبيق بيكسبك كام فعلًا، مش بس بيبيع بكام.\n• فواتير وتقارير جاهزة: تتابع المبيعات والطلبات المكتملة والملغاة ومتوسط الطلب ونسبة الإلغاء، وتصدّر تقاريرك، فقراراتك تبقى مبنية على أرقام واضحة بدل التخمين.\n• علاماتك كلها في مكان واحد: تضيف أي عدد من العلامات التجارية، تتنقل بينها بسرعة، وتقارن اللي تختارهم بس في المبيعات والصافي والطلبات، فتعرف أنهي علامة وأنهي تطبيق يستاهلوا تركيزك.\n• مربوط بالكاشير: الطلب المقبول بيتبعت لنظام نقطة البيع POS وترجع حالته، والتفعيل الرسمي بيحتاج تعاقد ومستندات شركة الكاشير.\n• بداية منظمة وآمنة: الإدارة بتنشئ حسابك وترخيصك باسم مطعمك، وتوافق على الشروط قبل الفتح، والحساب جلسة واحدة وممنوع مشاركته أو إعادة بيعه.\n\nملحوظة بصراحة: الربط مع كل تطبيق رسمي عبر API وبيبدأ بعد التعاقد مع التطبيق واستلام مفاتيح الربط والمستندات والمسارات والـ Webhook وبيئة الاختبار، والمزامنة فورية ثم كل 10 دقائق. بيانات بوابة التطبيق لوحدها مش كفاية، وده لحماية حسابك وبياناتك.\n\nلو عاوز تدير مطعمك بوقت أقل وربح أوضح، تواصل مع إدارة تحكّم لمعرفة السعر ومدة الترخيص وبدء إنشاء حسابك. تحب أشرحلك الربط أو الفواتير والعمولات أو المنيو أكتر؟',
      en: 'If your restaurant sells on more than one delivery app, Tahakkum saves you time every day: instead of opening six portals, HungerStation, Jahez, ToYou, Keeta, Ninja, and The Chefz sit in one screen, so you run everything from a single place.\n\n• Faster orders, fewer mistakes: orders arrive and are auto-accepted, with new/cancelled alerts, so your team focuses on preparation and service.\n• One menu for every platform: add one or many products, or paste from Excel, push them with per-platform status, and deactivate a sold-out item (86) from your exact item list instead of visiting every portal.\n• Offers and inventory under control: create an offer once and publish it to connected platforms; inventory deducts with orders, warns before running out, deactivates at zero, and restores on cancellation.\n• Profit you can actually see: enter each platform commission and Tahakkum calculates commission and net sales consistently across dashboard, invoices, and reports, with a simulator and optional VAT on commission. You see what each platform truly earns you, not just what it sells.\n• Invoices and reports ready: track sales, completed and cancelled orders, average order, and cancellation rate, and export reports for decisions based on clear numbers.\n• All your brands together: add any number of brands, switch quickly, and compare only the brands you tick on sales, net, and orders.\n• Connected to your cashier: accepted orders go to your POS and status returns; official activation needs POS provider contract and documentation.\n• Organised, secure start: administration creates your account and licence in your restaurant name, you agree to the terms before opening, and the account is single-session with no sharing or resale.\n\nHonest note: each platform connects officially through its API only after contracting and receiving integration keys, documentation, endpoints, webhook, and a test environment; sync is immediate, then every 10 minutes. Portal credentials alone are not enough, which protects your account and data.\n\nTo run your restaurant with less time and clearer profit, contact Tahakkum administration for pricing, licence term, and account setup. Want more detail on integration, invoices and commissions, or menu?',
      follow: ['api','menu','commissions'] },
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
    { id: "onboarding", keys: ["ابدا ازاي", "أبدأ إزاي", "ابدأ منين", "خطوات البدء", "التشغيل", "onboarding", "get started", "how to start", "اول مره", "أول مرة", "تجهيز المطعم"],
      ar: "من وجهة نظرك كتاجر، البداية خطوة خطوة:\n1) إدارة تحكّم تنشئ حسابك وترخيصك باسم المطعم.\n2) تدخل من نفس رابط تحكّم وتوافق على الشروط.\n3) تضيف علامتك التجارية وفروعك.\n4) تدخل قائمة الطعام: منتج منتج، أو دفعة واحدة، أو لصق من Excel، مع الأسعار والصور والوصف والكميات لو هتستخدم المخزون.\n5) تتعاقد مع كل تطبيق توصيل وتستلم مفاتيح API والمستندات، وتدخلها في إعدادات كل تطبيق.\n6) تراجع حالة كل تطبيق: وصل ولا بانتظار التعاقد، وتظبط العمولات والعروض والتنبيهات.\n7) لو عندك كاشير POS، تربطه بعد تعاقد ومستندات شركته.\nبعدها التشغيل اليومي من مكان واحد.",
      en: "As a merchant, getting started step by step:\n1) Tahakkum administration creates your account and licence in the restaurant name.\n2) Sign in at the same Tahakkum link and agree to the terms.\n3) Add your brand and branches.\n4) Enter your menu one by one, in bulk, or pasted from Excel, with prices, photos, descriptions, and quantities if using inventory.\n5) Contract with each delivery platform, receive API keys and documents, and enter them in each platform settings.\n6) Check each platform status, then set commissions, offers, and alerts.\n7) If you have a POS, connect it after its provider contract and documentation.\nThen daily operation runs from one place.",
      follow: ["api", "menu", "licensing"] },
    { id: "daily", keys: ["الاستخدام اليومي", "كل يوم", "يوميا", "يوميًا", "daily use", "routine", "اشغل المطعم", "تشغيل يومي", "اعمل ايه كل يوم"],
      ar: "يومك كتاجر على تحكّم ببساطة: تفتح مركز العمليات تشوف طلبات اليوم والمبيعات ونسبة الإلغاء والتنبيهات، ومركز الإجراءات يقولك إيه محتاج تدخلك. الطلبات بتتقبل تلقائيًا وتروح للكاشير لو مربوط. لو صنف خلص تعمله 86 من القائمة المنسدلة، ولو قرب يخلص المخزون ينبّهك. تعدّل سعر أو عرض مرة واحدة ويتنشر للتطبيقات المرتبطة، وفي آخر اليوم تراجع العمولات والصافي والفواتير وتقارن علاماتك لو عندك أكتر من علامة.",
      en: "Your merchant day in Tahakkum: open the operations center for today's orders, sales, cancellation rate, and alerts; the action center shows what needs you. Orders auto-accept and go to POS if connected. Deactivate a finished item with 86, and inventory warns before items run out. Change a price or offer once and it publishes to connected platforms; at day end review commissions, net, invoices, and brand comparison.",
      follow: ["orders", "inventory", "commissions"] },
    { id: "whofor", keys: ["لمين", "ينفع لمين", "مناسب لمين", "who is it for", "مطعم صغير", "سلسلة", "فروع", "branch", "branches", "فرع"],
      ar: "تحكّم مناسب لأي مطعم بيبيع على تطبيقات التوصيل: مطعم واحد أو سلسلة، علامة واحدة أو علامات كتير وفروع متعددة. كل علامة ليها بياناتها وتطبيقاتها ومنيوها، وتقدر تقارن بينهم. الشرط الأساسي للربط الفعلي إنك تتعاقد مع كل تطبيق وتستلم مفاتيحه الرسمية.",
      en: "Tahakkum fits any restaurant selling on delivery platforms: single restaurant or chain, one brand or many brands and branches. Each brand has its own data, platforms, and menu, and you can compare them. Real integration requires contracting with each platform and receiving its official keys.",
      follow: ["brands", "onboarding", "api"] },
    { id: "benefits", keys: ["فايدة", "فائدة", "ليه استخدم", "لماذا", "benefit", "why tahakkum", "يوفر", "توفير وقت", "مشكلة البوابات"],
      ar: "الفايدة العملية ليك كتاجر: بدل ما تفتح 6 بوابات وتعيد إدخال المنيو والعروض في كل واحدة وتتابع الطلبات من أماكن مختلفة، كل ده من واجهة واحدة. قبول تلقائي يقلل التأخير، 86 ومخزون يقللوا طلبات أصناف مش موجودة، وعمولات وصافي وفواتير موحّدة تخليك تعرف كل تطبيق بيكسبك كام فعلًا وتقارن علاماتك.",
      en: "The practical merchant benefit: instead of opening six portals and re-entering menu and offers in each, everything is in one interface. Auto-acceptance reduces delay, 86 and inventory reduce unavailable-item orders, and unified commissions, net, and invoices show what each platform really earns you, with brand comparison.",
      follow: ["features", "commissions", "daily"] },
    { id: "actioncenter", keys: ["مركز الاجراءات", "مركز الإجراءات", "ايه محتاج تدخلي", "تنبيهات", "alerts", "action center", "مشاكل اليوم"],
      ar: "مركز الإجراءات في النظرة العامة بيجمع اللي محتاج تدخلك: تطبيق لسه ما اتعاقدش، مزامنة واقفة أو فيها خطأ، مبيعات من غير نسبة عمولة، منتجات مسودة، منيو فاضي، مخزون قليل أو خلص، إلغاء عالي النهاردة، مفيش عرض نشط، أو فشل إرسال للكاشير مع زر إعادة إرسال. يعني تبدأ يومك من أهم حاجة بدل ما تدور.",
      en: "The action center collects what needs you: uncontracted platform, stopped/error sync, sales without commission rate, draft products, empty menu, low/out inventory, high cancellation today, no active offer, or POS push failures with resend. Start your day from the most important item.",
      follow: ["daily", "sync", "support"] },
    { id: "reports", keys: ["تصدير", "csv", "اكسل", "excel", "تقرير", "تقارير", "export", "download report", "تحميل"],
      ar: "تقدر تراجع المبيعات والطلبات والعمولات والصافي والفواتير من تحكّم، ومقارنة العلامات بتتصدّر CSV للعلامات اللي تعلّم عليها بس. الأرقام موحّدة بين المتابعة والفواتير والتقارير عشان ما تلاقيش رقم هنا ورقم تاني هناك. الطلبات المكتملة بس هي اللي بتتحسب مبيعات، والملغاة بتتحسب إلغاء.",
      en: "Review sales, orders, commissions, net, and invoices in Tahakkum; brand comparison exports CSV for ticked brands only. Numbers are consistent across dashboard, invoices, and reports. Only completed orders count as sales; cancelled ones count as cancellations.",
      follow: ["commissions", "brands"] },
    { id: "hours", keys: ["ساعات العمل", "مواعيد", "فتح وقفل", "اغلاق الفرع", "إغلاق", "hours", "open close", "متاح", "توافر"],
      ar: "من العمليات تقدر تتحكم في فتح وقفل الفرع وساعات العمل وتوافر قائمة الطعام، وبتتنشر للتطبيقات المرتبطة لما مساراتها الرسمية تكون مؤكدة في التعاقد. الحقول اللي التطبيق ما بيوفّرهاش قبل التعاقد بتظهر بانتظار بيانات API، ومفيش أرقام تقديرية.",
      en: "From operations you control branch open/close, working hours, and menu availability, published to connected platforms when their official endpoints are confirmed in the contract. Fields a platform does not provide before contracting show as awaiting API data, with no estimated numbers.",
      follow: ["menu", "api", "daily"] },
    { id: "ratings", keys: ["تقييم", "تقييمات", "rating", "reviews", "عملاء", "زبائن", "حملات", "campaign"],
      ar: "مركز العمليات يعرض التقييم لما التطبيق يوفّره عبر API، وكمان الحملات والعروض ومطابقة التحويلات والأصناف الأكثر مبيعًا ومتوسط قيمة السلة. لو التطبيق لسه ما اتربطش رسميًا، الحقول دي بتظهر بانتظار بيانات API بدل أرقام وهمية.",
      en: "The operations center shows ratings when the platform provides them via API, plus campaigns, offers, payout reconciliation, best sellers, and average basket. Before official integration, these fields show as awaiting API data instead of invented numbers.",
      follow: ["commissions", "offers", "api"] },
    { id: "security", keys: ["امان", "أمان", "خصوصية", "بياناتي", "security", "privacy", "حماية", "تسريب", "مفاتيحي"],
      ar: "بياناتك ومفاتيح الربط بتاعتك إنت: مفاتيح API السرية ما بتظهرش في الواجهة بعد حفظها، والحساب جلسة واحدة بس فدخول جديد يخرج القديم، والترخيص المنتهي أو الموقوف بيمنع الدخول والمزامنة. ما تشاركش كلمة مرورك أو مفاتيحك مع أي حد، وإدارة تحكّم مش هتطلبها منك في رسالة.",
      en: "Your data and integration keys are yours: secret API keys are not shown in the interface after saving, the account allows one active session so a new sign-in ends the old, and expired/suspended licences block access and sync. Never share your password or keys; Tahakkum administration will not ask for them in a message.",
      follow: ["terms", "password", "licensing"] },
    { id: "requirements", keys: ["محتاج ايه", "متطلبات", "requirements", "شروط الربط", "اوراق", "أوراق", "سجل تجاري", "عقد"],
      ar: "اللي محتاجه كتاجر: حساب وترخيص من إدارة تحكّم، تعاقد مع كل تطبيق توصيل عاوز تربطه، مفاتيح API ومعرّفات التاجر أو السلسلة أو الفرع ومستندات المسارات والـ Webhook وبيئة اختبار من كل تطبيق، ولو هتربط كاشير يبقى تعاقد ومستندات من شركة POS. من غير التعاقد والمفاتيح الربط الفعلي ما بيبدأش، لكن تقدر تجهز المنيو والعلامات.",
      en: "What you need as a merchant: account and licence from Tahakkum administration, a contract with each delivery platform you connect, API keys, merchant/chain/branch IDs, endpoint documents, webhook and test environment from each platform, and POS provider contract/documents if connecting a cashier. Without contracts and keys real integration does not start, but you can prepare menu and brands.",
      follow: ["onboarding", "api", "pos"] },
    { id: "trial", keys: ["تجربة", "تجريبي", "demo", "trial", "mock", "محاكاة", "اجرب"],
      ar: "تقدر تجهز حسابك ومنيوك وعلاماتك وتشوف الواجهة، وفيه وضع محاكاة Mock للتجربة بس، وده مش ربط حقيقي ولا طلبات حقيقية. الربط الفعلي بيبدأ بس بعد تعاقد كل تطبيق واستلام مفاتيحه ومساراته المؤكدة.",
      en: "You can prepare your account, menu, and brands and see the interface; Mock mode is simulation only, not real integration or real orders. Real integration starts only after each platform contract, keys, and confirmed endpoints.",
      follow: ["onboarding", "api", "pricing"] },
    { id: "troubleshoot", keys: ["مش شغال", "لا يعمل", "خطأ", "error", "طلب ما وصلش", "منيو ما وصلش", "منتج ما ظهرش", "مش بيظهر", "واقف", "تعطل"],
      ar: "خلينا نمشيها بالترتيب: لو الدخول رافض، اتأكد من اسم المستخدم وكلمة المرور وإن ترخيصك ساري. لو منتج ما وصلش لتطبيق، شوف حالته: مسودة أو بانتظار التعاقد يعني التطبيق لسه ما أكدش أو ما اتعاقدش. لو طلب ما وصلش، راجع حالة تعاقد التطبيق والمفاتيح والمزامنة في مركز الإجراءات. لو أرقام العمولة مختلفة، اتأكد إن نسبة كل تطبيق مدخلة صح. ولو المشكلة فضلت، تواصل مع إدارة تحكّم باسم المطعم ووصف دقيق ولقطة شاشة.",
      en: "Troubleshoot in order: if sign-in fails, check username, password, and licence validity. If a product did not reach a platform, check its status: draft or awaiting contract means not confirmed/contracted yet. If an order is missing, check platform contract, keys, and sync in the action center. If commission numbers look off, verify each platform rate. If it persists, contact administration with restaurant name, exact description, and a screenshot.",
      follow: ["support", "sync", "login"] },
    { id: "cancel", keys: ["الغاء الاشتراك", "إلغاء الاشتراك", "انهاء", "cancel subscription", "تجديد", "renew", "انتهاء الترخيص"],
      ar: "الترخيص ليه مدة، ولو انتهى أو اتوقف الدخول والمزامنة بيتمنعوا لحد التجديد. التجديد أو الإنهاء بيتم مع إدارة تحكّم مباشرة، وهي اللي تقدر تأكد لك المدة والسعر لأن السعر لسه ما اتعلنش رسميًا هنا.",
      en: "The licence has a term; if it expires or is suspended, access and sync pause until renewal. Renewal or termination is handled directly with Tahakkum administration, who can confirm term and price since pricing is not officially announced here.",
      follow: ["licensing", "pricing", "support"] },
    { id: "language", keys: ["لغة", "عربي", "انجليزي", "إنجليزي", "language", "english", "arabic", "ترجمة"],
      ar: "تحكّم متاح بالعربي والإنجليزي من زر اللغة، والواجهة بتتقلب اتجاهها RTL وLTR واختيارك بيتحفظ. وأنا كمان أرد عليك بنفس لغة سؤالك.",
      en: "Tahakkum is available in Arabic and English from the language button, direction switches RTL/LTR and your choice is saved. I also reply in your question language.",
      follow: ["mobile", "features"] },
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
    onboarding: { ar: 'أبدأ إزاي خطوة خطوة؟', en: 'How do I start step by step?' },
    daily: { ar: 'استخدمه كل يوم إزاي؟', en: 'How do I use it daily?' },
    troubleshoot: { ar: 'عندي مشكلة، أعمل إيه؟', en: 'I have a problem, what do I do?' },
    overview: { ar: 'اشرحلي كل تفاصيل تحكم', en: 'Explain Tahakkum in full details' },
    whofor: { ar: 'تحكم ينفع لمين؟', en: 'Who is Tahakkum for?' },
    benefits: { ar: 'إيه فايدته ليا كتاجر؟', en: 'What is the merchant benefit?' },
    actioncenter: { ar: 'إيه مركز الإجراءات؟', en: 'What is the action center?' },
    reports: { ar: 'التقارير والتصدير إزاي؟', en: 'How do reports and export work?' },
    hours: { ar: 'ساعات العمل والفتح والقفل؟', en: 'Working hours and open/close?' },
    ratings: { ar: 'التقييمات والحملات؟', en: 'Ratings and campaigns?' },
    security: { ar: 'بياناتي في أمان؟', en: 'Is my data secure?' },
    requirements: { ar: 'محتاج إيه عشان أبدأ؟', en: 'What do I need to start?' },
    trial: { ar: 'فيه تجربة؟', en: 'Is there a trial?' },
    cancel: { ar: 'التجديد والإلغاء إزاي؟', en: 'Renewal and cancellation?' },
    language: { ar: 'متاح عربي وإنجليزي؟', en: 'Arabic and English?' },
    mobile: { ar: 'بيشتغل على الموبايل؟', en: 'Does it work on mobile?' },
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
    var related = /(تحكم|tahakkum|مطعم|تاجر|تطبيق|طلب|منيو|قائمه|عموله|ترخيص|كاشير|مخزون|عرض|علامه|فرع|restaurant|merchant|platform|order|menu)/.test(q);
    if (related) {
      var ov = KB.filter(function (i) { return i.id === 'overview'; })[0];
      return { lang: lang, topic: 'overview', follow: ['onboarding','daily','support'],
        text: (lang === 'ar' ? 'أقدر أساعدك في ده من خلال تحكّم. ' : 'I can help with that through Tahakkum. ') + (ov[lang] || ov.ar) };
    }
    return { lang: lang, topic: 'fallback', follow: ['features','api','support'],
      text: lang === 'ar'
        ? 'أنا روبوت تحكّم، وأقدر أشرحلك أي حاجة عن النظام: قولي «اشرحلي كل تفاصيل تحكم» أو اسألني عن البدء خطوة خطوة، الاستخدام اليومي، ربط التطبيقات، المنيو، المخزون، العمولات، الترخيص، أو كلمة المرور. ولو موضوعك محتاج تدخل بشري، إدارة تحكّم تقدر تساعدك مباشرة.'
        : 'I am the Tahakkum robot and can explain anything about the system: ask me to explain Tahakkum in full details, or about getting started step by step, daily use, platform integration, menu, inventory, commissions, licensing, or passwords. If your topic needs a human, the Tahakkum administration can help directly.' };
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
    + '#tkRobotClose{display:grid;place-items:center;margin-inline-start:auto;background:rgba(255,255,255,.16);color:#fff;border:0;width:34px;height:34px;border-radius:50%;font-size:17px;cursor:pointer;box-shadow:none}'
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
    + '#tkRobotSend{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;border:0;background:linear-gradient(135deg,#ffb020,#ff8a00);color:#fff;font-size:19px;cursor:pointer;flex:0 0 auto;box-shadow:0 10px 20px -10px rgba(255,138,0,.8)}'
    + '@media(max-width:520px){#tkRobotPanel{height:min(560px,calc(100dvh - 104px))}#tkRobotBtn{width:58px;height:58px}}'
    +' .tkFace{position:relative;display:inline-grid;place-items:center;width:46px;height:46px}'+'.tkFace img{width:42px;height:42px;border-radius:50%;object-fit:cover;border:3px solid #ffb020;box-shadow:0 4px 12px -4px rgba(0,0,0,.45)}'+'.tkFace::before{content:"";position:absolute;top:-7px;left:50%;width:3px;height:9px;background:#ffb020;border-radius:3px;transform:translateX(-50%)}'+'.tkFace::after{content:"";position:absolute;top:-13px;left:50%;width:9px;height:9px;border-radius:50%;background:#ffb020;transform:translateX(-50%);box-shadow:0 0 0 2px #fff}'+'#tkRobotHead .tkFace{width:44px;height:44px}'
    + '@media(prefers-reduced-motion:reduce){#tkRobotBtn{animation:none}}';

  var ROBOT_SVG = '<span class="tkFace"><img alt="" src="data:image/jpeg;base64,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"></span>';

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
      + '<button id="tkRobotClose" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
      + '<div id="tkRobotMsgs"></div><div id="tkRobotChips"></div>'
      + '<form id="tkRobotForm"><input id="tkRobotInput" autocomplete="off"><button id="tkRobotSend" type="submit" aria-label="Send"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M3 11.5 21 3l-6.5 18-2.7-7.3L3 11.5z"/></svg></button></form></div>'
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
