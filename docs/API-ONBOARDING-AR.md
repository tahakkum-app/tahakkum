# تحكم — التعاقد وربط API لكل تطبيق

القرار (2026-12-23): لا دخول بوابات ولا اسم مستخدم/كلمة مرور. كل التطبيقات في واجهة تحكم واحدة، وكل تطبيق ربط رسمي مستقل بالـAPI بعد التعاقد معه.

## حالة كل تطبيق داخل تحكم
`not_started` لم يبدأ التعاقد → `in_negotiation` جاري التعاقد → `contracted` تم التعاقد → `keys_received` استلمنا المفاتيح → `live` يعمل رسميًا.
المزامنة التلقائية لا تعمل إلا في `keys_received` أو `live` مع مفاتيح ورابط مكتملين، أو وضع `mock` التجريبي صراحة.

## ما نطلبه من كل تطبيق عند التعاقد
- هنقرستيشن: Partner API، chainID، client_id/client_secret، روابط sandbox/live ووثائق الطلبات والمنيو والمدفوعات.
- جاهز: Integration API، API key + Secret Key، مسارات الطلبات المؤكدة أو Webhook، ومعرّف الفرع.
- كيتا: Open Platform، app key/secret، shop/merchant id، روابط sandbox/live ووثائق الطلبات.
- نينجا: Partner API، مفاتيح API، restaurant id، روابط sandbox/live ووثائق الطلبات.
- ذا شيفز: Partner API، مفاتيح API، branch id، روابط sandbox/live ووثائق الطلبات.
- تويو: موقوف بقرار المالك 2026-12-19. لا دخول ولا مزامنة ولا اختبار ولا استخدام مفاتيح حتى يلغي المالك الإيقاف صراحة ويوجد تعاقد.

## إعدادات لكل حساب
Merchant/Chain/Branch ID، API Key/Client ID، API Secret/Client Secret (مشفرة ولا تظهر)، Base URL (HTTPS فقط)، Orders Path، حالة التعاقد، ووضع Live/Mock.
بديل بيئي اختياري لكل تطبيق: `<PREFIX>_API_BASE`, `<PREFIX>_API_ORDERS_PATH`, `<PREFIX>_API_KEY`, `<PREFIX>_API_SECRET`, `<PREFIX>_MERCHANT_ID` حيث البادئات HS/JZ/KT/NJ/CZ. تويو لا يُفعّل بالبيئة.

## Mock
اختر Mock في بطاقة التطبيق أو `TAHAKKUM_API_MOCK=1` لاختبار الواجهة والتقارير بطلبات تجريبية موسومة demo، بدون أي اتصال شبكي بالتطبيقات.

## ربط الكاشير POS
تحكم يستقبل طلبات التطبيقات بالـAPI ثم يدفع كل طلب جديد إلى POS المطعم (`POST {base_url}{orders_path}` بمفتاح Bearer مشفر)، ويستقبل حالة الطلب من الكاشير على `POST /api/webhooks/pos` بهيدر `x-tahakkum-pos-key` وحالات: accepted, preparing, ready, picked_up, delivered, cancelled, rejected. الإعداد من بطاقة «ربط الكاشير» في الواجهة، ووضع Mock للتجربة بدون شبكة. التفعيل الرسمي يحتاج تعاقد/وثائق شركة الكاشير لتأكيد المسارات وشكل البيانات.
