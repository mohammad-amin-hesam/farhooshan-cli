<div dir="rtl">

# خط فرمان فرهوشان

[English](README.md)

ساخت محتوای فارسی از ترمینال و با ایجنت هوش مصنوعی: تبدیل متن به صدا، ریلز، زیرنویس متحرک، کاروسل اینستاگرام، تبدیل صدا به متن، لوگو، سند و همه ابزارهای دیگر **[فرهوشان](https://www.farhooshan.ir)**.

- **یک فایل، بدون وابستگی:** فقط `Node.js` نسخه ۱۸٫۱۷ یا بالاتر.
- **آماده برای ایجنت‌ها:** خروجی `JSON`، کد خروج دقیق، [اسکیل آماده](skill/SKILL.md) و [سرور MCP](docs/agents.md).
- **اول قیمت، بعد پرداخت:** با `--quote` قیمت را ببینید و با `--max-credits` سقف بگذارید.
- **تکرار بی‌خطر:** اگر اتصال قطع شود، اعتبار دو بار کم نمی‌شود.

## نصب

</div>

```bash
npm i -g farhooshan
farhooshan login
```

<div dir="rtl">

برای سرور و ایجنت، در صفحه [کلید API](https://www.farhooshan.ir/app/api) کلید بسازید و در `FARHOOSHAN_API_KEY` بگذارید. اعتبار از [قیمت‌ها](https://www.farhooshan.ir/pricing) خریده می‌شود.

بدون نصب هم می‌شود: `npx farhooshan help`. پکیج در [npm](https://www.npmjs.com/package/farhooshan) است.

## استفاده

</div>

```bash
farhooshan tts script.txt --voice shirin --quote
farhooshan tts script.txt --voice shirin -o voice.mp3
farhooshan reel script.txt --music auto -o reel.mp4
farhooshan caption video.mp4 -o captioned.mp4
farhooshan carousel "پنج اشتباه در قهوه دم‌کردن" -o slides.zip
farhooshan transcribe meeting.mp3 -o meeting.docx
```

<div dir="rtl">

## مستندات

- [مستندات کامل فارسی](https://www.farhooshan.ir/developers)
- [راهنمای قدم‌به‌قدم API](https://www.farhooshan.ir/guide/api)، [نصب خط فرمان](https://www.farhooshan.ir/guide/api/cli) و [اتصال ایجنت و MCP](https://www.farhooshan.ir/guide/api/agents)
- [تبدیل متن به صدا با خوش‌خوان](https://www.farhooshan.ir/khoshkhan) و [ساخت ریلز با کلیپ‌یار](https://www.farhooshan.ir/clipyar)
- [پشتیبانی](https://www.farhooshan.ir/contact)

</div>
