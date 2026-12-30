# Rihal — Hotel Booking System

**Next.js · NestJS · TypeScript · PostgreSQL · Playwright**

A hotel booking app with nightly inventory, shared inventory across rate plans, expiring room holds, retry-safe confirmations, flexible date changes, and a staff calendar. An isolated race lab lets two guests compete for the same night.

**Measured locally** — In each of two 100-request HTTP races for the last room, one hold was created, 99 requests returned a sold-out conflict, and no technical errors occurred. The second run used two different three-night stays sharing only one night. Each run verified all 100 lock waiters and the winner’s three stored nights. [HTTP results](http-result.json) · [Harness](../tests/race.ts)

![Explore stays](screens/explore.png)

[Mobile view](screens/mobile.png) · [Race lab](screens/lab.png)

## شرح النتيجة بالعربية

بدأ القياس في `2026-12-30T06:07:02.770Z` على جهاز محلي بنظام Windows وNode v24.24.0 وPostgreSQL 18.7. استخدمت بيانات جديدة لكل جولة و100 جلسة ضيف ومفتاح مستقل لكل طلب.

| الفترة | طلبات متداخلة | حجز مؤقت | تعارض نفاد | أخطاء تقنية | الليالي المخزنة |
|---|---:|---:|---:|---:|---:|
| نفس الليالي الثلاث | 100 | 1 | 99 | 0 | 3 |
| فترتان تتقاطعان في ليلة واحدة | 100 | 1 | 99 | 0 | 3 |

احتجز اتصال تحكم ليلة مشتركة حتى رصد الاختبار 100 عملية انتظار قفل في PostgreSQL، ثم حررها. يقيس ذلك صحة الحجز عند التنافس، ولا يقيس معدل الإنتاجية أو زمن الاستجابة الاعتيادي. استُخدم مجمّع اتصالات موسّع بحد 108 في القياس، بينما يستخدم خادم العرض حد 24. العملية المقاسة هي حفظ غرفة مؤقتًا. تُختبر إعادة التأكيد بعد فقد الرد ضمن [رحلة المتصفح](../tests/guest.spec.ts). يوجد أيضًا [مختبر SQL منفصل](../lab/result.json) يعرض الحجز المزدوج عند غياب القفل.

**سؤال المقابلة** لماذا لم تستخدم المفتاح الفريد وحده؟ يحمي المفتاح من تنفيذ نية الشخص نفسه مرتين، ويستطيع شخصان إرسال نيتين صحيحتين مختلفتين. أقفل صفوف الليالي المطلوبة بترتيب موحّد وأعيد التحقق بعد الانتظار. في حال امتلاء ليلة واحدة لا أكتب أي جزء من الإقامة.
