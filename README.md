# Rihal · Hotel Booking System

Search six demo hotels, compare nightly rates, hold a room for 30 seconds and confirm or manage a booking. **Race lab** sends two overlapping requests for the last available room. The staff calendar lets you change prices and inventory. No real payments or hotel integrations are involved.

## Quick start with Docker

Install Git and Docker Desktop with Linux containers, or Docker Engine with Docker Compose v2 or newer. Start Docker first. The first build needs an internet connection. No local database, Node.js, Python, VS Code extensions or .env file are required.

```sh
git clone https://github.com/M7MDRAUF/Booking.git
cd Booking
docker compose up --build -d --wait
```

Open [Explore](http://127.0.0.1:3418/), [Race lab](http://127.0.0.1:3418/#lab) or [Hotel portal](http://127.0.0.1:3418/#admin).

**Staff access** is unique to each installation. Run this from the cloned folder and paste the result into **Staff access code**.

```sh
docker compose exec -T app npm run --silent admin-code
```

- The setup container exits with code 0 after generating credentials. The app and PostgreSQL should show `healthy` in `docker compose ps -a`. If startup fails, check `docker compose logs --tail=60 app db setup` locally.
- To stop the stack, run `docker compose down`. Start it again with `docker compose up -d --wait`. Named volumes preserve bookings and staff access. Keep all three volumes together. Removing them deletes the demo data and credentials.
- If port 3418 is busy, set `$env:RIHAL_PORT='3482'` in PowerShell or `export RIHAL_PORT=3482` on macOS/Linux before starting. Use [port 3482](http://127.0.0.1:3482/) in that case. Only the local web port is published.
- A new clone includes source code and demo content. It does not transfer your private bookings, cookies or staff credentials. The Docker and native installations use separate data stores.

![Rihal — Explore](docs/screens/explore.png)

## التشغيل بالعربية

بعد تثبيت Git وتشغيل Docker، نفّذ أوامر النسخ والتشغيل أعلاه. يُنشئ التطبيق قاعدة بيانات جديدة ويملأها تلقائيًا. رمز الموظف مستقل لكل تثبيت. لا تشارك الرمز أو ترفعه إلى GitHub.

[خطة المراحل](docs/hotel-plan.md) · [الفحوص والأدلة](docs/verification.md) · [دليل أسئلة المقابلة](docs/interview-guide.md) · [بطاقة البورتفوليو](docs/portfolio.md) · [المصطلحات](GLOSSARY.md) · [الصور](docs/photos.md)

## التشغيل المباشر دون Docker

استخدم Node.js 24 وnpm 10 أو أحدث مع أدوات PostgreSQL 18. شغّل الأوامر بحساب مستخدم عادي. يبحث السكربت عن `initdb` و`pg_ctl` في PATH ومسارات التثبيت الشائعة على Windows وmacOS وLinux. يمكن تعيين `PG_BIN` إلى المجلد الذي يحتوي على الأداتين.

```sh
npm ci
npm run dev
```

يشغّل الأمر الثاني قاعدة محلية خاصة بالمستخدم على المنفذ 55483، ويبني الواجهة ثم يبدأ الخادم على [127.0.0.1:3418](http://127.0.0.1:3418/). لإعادة تشغيل البناء الموجود استخدم `npm run db` ثم `npm start`. أعد البناء والتشغيل بعد تعديل الواجهة. لإيقاف الخادم استخدم Ctrl+C ثم `npm run db:stop`. تستطيع ضبط `PORT` للخادم و`RIHAL_DB_PORT` قبل التهيئة الأولى للقاعدة، وتحديد `RIHAL_HOME` كمجلد مستقل خارج المشروع. على Windows تحفظ الإعدادات افتراضيًا في `%LOCALAPPDATA%\.rihal-stays` وعلى macOS وLinux في `~/.rihal-stays`. احتفظ بمسار تثبيت واحد لكل نسخة مستقلة.

- **Explore** ابحث بالمدينة أو الفندق أو الدولة والتواريخ وعدد الضيوف. ابحث عن Dubai لتجربة فندقين. حد السعر في الفلاتر للإقامة كلها. سعر الليلة المعروض متوسط، والتفصيل النهائي محسوب بالسنت.
- **My trips** اختر Flexible rate ثم Hold room وأكّد خلال 30 ثانية. عدّل التواريخ بعد مراجعة السعر أو ألغِ قبل يوم الوصول بتوقيت الفندق. Saver rate لا يقبل تعديلًا أو إلغاء بعد التأكيد. لكل متصفح جلسة ضيف موقّعة لمدة تصل إلى 30 يومًا. يتحقق الخادم من الموعد. عند الترقية تُقبل صيغة الجلسة القديمة حتى 30 يومًا من إنشاء الإعداد المحلي، ثم تُستبدل بملف ارتباط محدود بما تبقّى من هذه المدة. حذف ملف الارتباط يفقدك الوصول للحجوزات. المفضلة محلية للمتصفح.
- **Hotel portal** عند التشغيل المباشر نفّذ `npm run --silent admin-code` لعرض رمز الموظف الخاص بهذا التثبيت. لا تشاركه. يمنح دخولًا لمدة ساعتين لفندق Pearl Beach Resort وحده. يميّز سجل التغيير جلسات الموظفين بمعرّف مختصر، ولا ينسب التعديل إلى هوية بشرية مسمّاة. راجع التواريخ والسعة والتعرفة وسجل التعديلات.
- **Race lab** اضغط Race for the last room، ثم انتظر انتهاء المهلة أو أكّد للفائز وأعد ضبط العرض. لكل جلسة مخزون تجريبي مستقل بينما يشترك الضيفان داخله في ليلة واحدة. تتجدد الحالة دوريًا كل 1.2 ثانية وعند انتهاء العدّاد. يقرر الخادم النتيجة.

## عقد التطبيق المنفّذ

| المسار | الوظيفة |
|---|---|
| `GET /api/init` | تهيئة جلسة موقعة وإرجاع ستة فنادق عامة |
| `GET /api/offers?arrival=YYYY-MM-DD&departure=YYYY-MM-DD&guests=2` | فحص الإتاحة والأسعار لكل الليالي. يصفّي المتصفح الوجهة والمرافق والميزانية |
| `POST /api/quotes` | يستقبل hotel وkind وplan وarrival وdeparture وguests. يحدد الخادم السعر ويصدر عرضًا لعشر دقائق |
| `POST /api/holds` | يستقبل id الخاص بالعرض ومفتاح إعادة المحاولة، ويحفظ الليالي 30 ثانية |
| `GET /api/reservations` | إقامات صاحب الجلسة |
| `POST /api/reservations/{id}/{op}` | confirm أو preview أو modify أو cancel. يتطلب التعديل تواريخ ومبلغًا يطابق إعادة الحساب |
| `POST /api/admin/login` و`POST /api/admin/logout` | جلسة الموظف |
| `GET /api/admin/1/calendar` و`PATCH /api/admin/1/calendar` | قراءة أسبوع باليوم والنوع، وتحديث ليلة بنسخة متوقعة |
| `GET /api/demo` و`POST /api/demo/attempt/{A,B}` و`POST /api/demo/finish/{confirm,reset}` | الحالة والسباق والقرار في العرض الخاص. أرسل `id` الحجز النشط في طلب التأكيد أو إعادة الضبط لمنع إجراء قديم من تعديل سباق أحدث |

أرسل ترويسة `X-Rihal: web` واحفظ ملف تعريف الارتباط. استخدم `Idempotency-Key` ثابتًا للنية الواحدة عند الحفظ والتأكيد والتعديل والإلغاء. لا تُعد استخدام المفتاح مع معطيات جديدة. توجد أمثلة قابلة للتنفيذ في [اختبارات HTTP](tests/http.test.ts).

## إعادة التحقق

من مجلد النسخة المحلية مع Node وPostgreSQL شغّل الحزمة التالية. أدوات فحص المحرر ومختبر Python اختيارية ومستقلة عن تشغيل الموقع.

```sh
npm ci
npm ci --prefix tools/lint
npx playwright install chromium
npm run verify
```

يشمل ذلك Prettier وESLint وOxlint وtsc وVitest، واختبارات Node مع تغطية الخادم، والبناء وPlaywright والسباق الشبكي وتدقيق شجرة npm الرئيسية وشجرة محلل ESLint. يشغّل الاختبار خادمًا خاصًا على 3419. تشغّل `npm run race` الجولتين فقط وتستبدل [التقرير المحلي](docs/http-result.json) بعد اجتيازهما. لا تستخدم هذه الأوامر أي حساب فندقي حقيقي.

للمختبر التاريخي المستقل وفحص Python، مع تثبيت uv وPython 3.13، استخدم الآتي.

```powershell
uv venv --python 3.13 .venv
uv pip install --python .venv/Scripts/python.exe -r lab/requirements-dev.txt
.\.venv\Scripts\ruff.exe format .
.\scripts\check-python.ps1
uv run --python 3.13 lab/hotel_race.py
```

ينشئ المختبر عنقود PostgreSQL مؤقتًا منفصلًا ويحذفه بعد انتهاء الاختبار. يطبع الأمر الأخير JSON. [النتيجة المرجعية](lab/result.json) تخص اختبار SQL، و[تقرير HTTP](docs/http-result.json) يخص التطبيق المبني.

## حدود النسخة

الحجز لغرفة واحدة من نوع قابل للتبادل، حتى 4 ضيوف و30 ليلة، والتسعير بالدولار. تُنشأ ليالي التقويم حتى 400 يوم من تاريخ التهيئة ويتجدد الأفق عند بدء الخادم. يعتمد المخزون على حالة السجلات الفعالة، فلا يتوقف تحرير المؤقت المنتهي على مهمة تنظيف. تتشارك خطتا السعر السعة نفسها. [قرار المخزون](docs/adr/0001-hotel-inventory.md).

نسخة محلية للتعلّم والعرض. تظل إدارة حسابات حقيقية وتفويض عدة فنادق ومزوّد الدفع والاتصال بأنظمة إدارة الفنادق والتخصيص الفعلي للغرف وسياسة حذف السجلات القديمة والبنية الإنتاجية خارج النطاق المنفّذ. يستخدم Compose حسابًا منفصلًا للتطبيق. وضع التشغيل المباشر مخصص للتطوير المحلي ويستخدم حساب التهيئة. تبقى أفكار مثل Redis وSSE وOutbox توسعات مناقشة في دليل المقابلة.
