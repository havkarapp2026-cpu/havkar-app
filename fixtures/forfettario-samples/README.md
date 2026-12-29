# HAVKAR — ۱۸ فایل نمونه Forfettario برای حسابدار (FAC-SIMILE)

**تاریخ تولید:** 2026-12-14  
**وضعیت:** FAC-SIMILE / CAMPIONE NON FISCALE — هرگز به SdI ارسال نشود — شماره‌گذاری واقعی مصرف نشده — دفترکل نوشته نشده

## ۱۸ فایل دانلودی (۹ PDF + ۹ XML)

| کد | PDF | XML |
|----|-----|-----|
| A01 | `sample-A01.pdf` | `sample-A01.xml` |
| A02 | `sample-A02.pdf` | `sample-A02.xml` |
| A03 | `sample-A03.pdf` | `sample-A03.xml` |
| A04 | `sample-A04.pdf` | `sample-A04.xml` |
| A05 | `sample-A05.pdf` | `sample-A05.xml` |
| A06 | `sample-A06.pdf` | `sample-A06.xml` |
| A07 | `sample-A07.pdf` | `sample-A07.xml` |
| B01 | `sample-B01.pdf` | `sample-B01.xml` |
| B02 | `sample-B02.pdf` | `sample-B02.xml` |

ZIP: `havkar-giovanni-sample-invoices.zip`  
Meta JSON هر مورد نیز موجود است (برای حسابرسی داخلی؛ جزء ۱۸ فایل الزامی Owner نیست).

## موارد

| کد | توضیح |
|----|--------|
| A01 | شخص حقیقی ایتالیا · زیر آستانه bollo |
| A02 | شرکت ایتالیایی · بالای آستانه · HAVKAR می‌پردازد |
| A03 | شخص حقیقی EU · برابر €77,47 · بدون bollo |
| A04 | شرکت EU با VIES معتبر (نمونه) N2.1 · bollo به مشتری (Riaddebito) |
| A05 | مشتری خارج EU |
| A06 | بلیط ۷۰۰ Art.15 N1 + کمیسیون ۳۰ N2.2 + bollo |
| A07 | TD04 credit note روی SAMPLE-A02 |
| B01/B02 | مقایسه bollo customer vs HAVKAR |

## اعتبارسنجی

XMLها با XSD رسمی FatturaPA VFPR12 v1.2.3 (`schemas/fatturapa/` در ریپو) از طریق `xmllint` تأیید شدند.  
مجموع خطوط PDF با `total_amount_cents` هر نمونه مطابقت دارد (`PDF_TOTAL_CENTS=`).
