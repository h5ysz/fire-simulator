# تجهيز النشر — محاكي سلامة الحرائق GCC LAB

هذا الدليل يغطي الخطوات المتبقية: جعل سؤال اختيار الطفاية ظاهراً في الغرف المنشورة، وتفعيل إرسال رابط إعادة تعيين كلمة المرور.

## 1) تحضير Vercel على جهازك (مرة واحدة)

```powershell
npm i -g vercel
vercel login
cd "C:\Users\h5ysz\OneDrive\Documents\GCCLAB-Fire-Simulator"
vercel link
```

اختر المشروع `fire-simulator`، ثم اسحب متغيرات الإنتاج:

```powershell
vercel env pull .env.production.local
```

> الملف `.env.production.local` مستبعد من Git. لا تفتحه أو تشارك محتواه في المحادثة.

## 2) تطبيق المخطط وإصلاح مراحل الغرف على قاعدة بيانات النشر

```powershell
npm run db:prod:push
npm run db:prod:ensure-stages
```

الأمر الثاني يضيف مرحلة `EXTINGUISHER` وسؤالها إلى السيناريوهات السبعة إن كانت ناقصة، ويصحّح مسارات `SAFE_PATH` و`RISK_PATH` إليها. لا يلمس الحسابات، ولا كلمات المرور، ولا المحاولات السابقة ولقطاتها المجمدة. يمكن إعادة تشغيله بأمان في أي وقت.

## 3) متغيرات البيئة المطلوبة في Vercel

| المتغير | القيمة |
| --- | --- |
| `DATABASE_URL` | رابط قاعدة libSQL/Turso الخاصة بالإنتاج |
| `TURSO_AUTH_TOKEN` | رمز الوصول لقاعدة Turso |
| `AUTH_SECRET` | قيمة عشوائية لا تقل عن 32 حرفاً |
| `APP_URL` | `https://<domain>` |
| `NEXT_PUBLIC_APP_URL` | `https://<domain>` |
| `ADMIN_EMAIL` | `yaser.alzahrani@gccelab.com` |
| `RESEND_API_KEY` | مفتاح Resend من لوحة الحساب |
| `PASSWORD_RESET_FROM` | `GCC LAB <noreply@gccelab.com>` |
| `PASSWORD_RESET_TOKEN_TTL_MINUTES` | `60` |

بعد إضافة المتغيرات أو تغييرها، أعد النشر (`Deployments → Redeploy`) لأن Next.js يقرأ المتغيرات وقت البناء.

## 4) التحقق من نطاق الإرسال في Resend

في لوحة Resend → Domains أضف `gccelab.com`، ثم انسخ سجلات DNS التي تعرضها (SPF وDKIM وDMARC) إلى إعدادات النطاق وانتظر حالة `Verified`. بعدها يصبح المرسل `noreply@gccelab.com` جاهزاً.

## 5) اختبار بعد النشر

1. افتح `الإدارة ← غرف المحاكاة`， واضغط **عرض الباركود للبروجيكتور**.
2. من الجوال امسح الباركود، سجّل بياناتك، وادخل غرفة مفتوحة.
3. أجب عن سؤال الإجراء الأول، وتخطّ المشهد القصير الذي يليه؛ يظهر سؤال: «ما الطفاية المناسبة؟» بأربعة خيارات.
4. في صفحة الدخول جرّب **نسيت كلمة المرور؟** وتأكد وصول الرسالة إلى بريد الموظف.

## ملاحظة

أمر البناء في Vercel هو `prisma generate && next build` ولا يشغّل الـ seed. لذلك خطوة `db:prod:ensure-stages` مطلوبة مرة واحدة على قاعدة بيانات النشر؛ حتى لو رُفع الكود وحده فالغرف القديمة قد لا تحتوي السؤال.
