# مولدتي

## النشر على Render (حساب جديد)
1. Render > New > **Blueprint** > اختر هذا المستودع. يُنشئ `render.yaml` الخدمة وقاعدة PostgreSQL ويربطهما تلقائياً (`DATABASE_URL`).
2. الخطة المجانية لقاعدة البيانات تنتهي بعد 30 يوماً؛ رقِّها من لوحة Render للاستمرار.
3. بدون `DATABASE_URL` (تشغيل محلي) تُحفظ البيانات في `data/db.json`.

## الدخول التجريبي
`/?demo=1` أو الإعدادات > «الدخول التجريبي»: بيانات وهمية محفوظة على جهاز الزائر فقط ولا تمسّ البيانات الحقيقية.

## تطبيق Google Play
الموقع PWA جاهز (manifest + service worker + أيقونات). للتغليف:
1. افتح https://www.pwabuilder.com وأدخل رابط الموقع على Render > Package for Android، ثم نزّل ملف AAB.
2. ارفعه في Play Console (حساب مطوّر 25$ مرة واحدة).
3. ضع بصمة SHA-256 للتوقيع في `public/.well-known/assetlinks.json` (يعرضها PWABuilder/Play Console) وانشر التحديث، ليفتح التطبيق بدون شريط المتصفح.
