/**
 * text-and-search/: search and redaction targets, with an answer key
 * (ANSWERS.md) listing every planted value.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFLib, SIZES, fontkit, newDoc, require } from '../lib/common.mjs';
import { htmlToPdf } from '../lib/electron.mjs';
import { doc, footerPageNum } from '../lib/html.mjs';
import { PEOPLE, contact, esc, luhnValid, prose } from '../lib/text.mjs';
import { wrap } from './basic.mjs';

const {
  StandardFonts,
  rgb,
  degrees,
  pushGraphicsState,
  popGraphicsState,
  setTextRenderingMode,
  TextRenderingMode,
  rectangle,
  clip,
  endPath,
  drawObject,
} = PDFLib;

export const PHONES_US = [
  '(212) 555-0147',
  '212-555-0148',
  '212.555.0149',
  '2125550150',
  '212 555 0151',
  '+1 212 555 0152',
  '+1-212-555-0153',
  '+1 (212) 555-0154',
  '1-212-555-0155',
  '1 (212) 555-0156',
  '312-555-0157 ext. 204',
  '(415) 555-0158 x12',
  '+1.617.555.0159',
  '202/555-0160',
  '305 555-0161',
  '1-800-555-0199',
];
export const PHONES_INTL = [
  ['UK', '+44 20 7946 0958'],
  ['UK (national)', '020 7946 0959'],
  ['UK mobile', '07700 900123'],
  ['India', '+91 98765 43210'],
  ['India (national)', '098765 43211'],
  ['Germany', '+49 30 1234 5678'],
  ['France', '+33 1 23 45 67 89'],
  ['Spain', '+34 912 345 678'],
  ['Italy', '+39 06 1234 5678'],
  ['Netherlands', '+31 20 123 4567'],
  ['Australia', '+61 2 5550 1234'],
  ['Japan', '+81 3-1234-5678'],
  ['Brazil', '+55 11 91234-5678'],
  ['Mexico', '+52 55 1234 5678'],
  ['Canada', '+1 (613) 555-0144'],
  ['UAE', '+971 4 123 4567'],
];
export const EMAILS = [
  'jordan.okafor@example.com',
  'priya+invoices@example.org',
  'billing@mail.example.net',
  'AVERY.LINDQVIST@EXAMPLE.COM',
  'support-team@example.com',
  'first_last@example.org',
  'x@example.net',
  'noreply@notifications.example.com',
  'h.kobayashi@test.example',
  "o'brien@example.com",
];
export const SSNS = [
  '123-45-6789',
  '987-65-4321',
  '219-09-9999',
  '457-55-5462',
  '123 45 6789',
  '078-05-1120',
];
export const SSN_NEGATIVES = [
  '000-12-3456',
  '666-12-3456',
  '123-00-4567',
  '123-45-0000',
];
export const CARDS_VALID = [
  ['Visa', '4111 1111 1111 1111'],
  ['Visa', '4012888888881881'],
  ['Visa (13-digit)', '4222222222222'],
  ['Mastercard', '5555-5555-5555-4444'],
  ['Mastercard', '5105 1051 0510 5100'],
  ['Mastercard (2-series)', '2223003122003222'],
  ['American Express', '3782 822463 10005'],
  ['American Express', '371449635398431'],
  ['Discover', '6011 1111 1111 1117'],
  ['Discover', '6011-0009-9013-9424'],
  ['JCB', '3530 1113 3330 0000'],
  ['Diners Club', '3056 9309 0259 04'],
  ['UnionPay', '6200 0000 0000 0005'],
];
export const CARDS_INVALID = [
  '4111 1111 1111 1112',
  '5555-5555-5555-4440',
  '3782 822463 10006',
  '6011 1111 1111 1118',
  '4012888888881882',
  '1234 5678 9012 3456',
];
export const DATES = [
  ['Month + year, short', 'Jan 2026'],
  ['Month + year, long', 'January 2026'],
  ['US, abbreviated with period', 'Jan. 5, 2026'],
  ['US, long', 'January 5, 2026'],
  ['UK, long', '5 January 2026'],
  ['Day-first numeric (UK/EU)', '05/01/2026'],
  ['Month-first numeric (US)', '01/05/2026'],
  ['ISO 8601', '2026-01-05'],
  ['US short year', '1/5/26'],
  ['Ordinal', '5th Jan 2026'],
  ['Ordinal, long', '21st February 2026'],
  ['Weekday, long', 'Monday, 5 January 2026'],
  ['Dashed', '5-Jan-2026'],
  ['Upper-case Oracle style', '05-JAN-26'],
  ['Compact', '20260105'],
  ['Slashed ISO', '2026/01/05'],
  ['Dotted (DE)', '05.01.2026'],
  ['Timestamp', '2026-01-05T09:30:00Z'],
  ['JavaScript Date string', 'Mon Jan 05 2026'],
  ['Written out', 'the fifth of January, 2026'],
  ['Month range', 'Jan–Mar 2026'],
  ['Quarter', 'Q1 2026'],
  ['Fiscal year', 'FY2026'],
  ['No year', 'Jan 5th'],
  ['Sept abbreviation', 'Sept. 30, 2026'],
  ['French', '5 janvier 2026'],
  ['French, abbreviated', 'févr. 2026'],
  ['French, first of month', '1er mars 2026'],
  ['German', '5. Januar 2026'],
  ['German, März', '3. März 2026'],
  ['Spanish', '5 de enero de 2026'],
  ['Spanish, abbreviated', 'ene. 2026'],
  ['Italian', '5 gennaio 2026'],
  ['Portuguese', '5 de janeiro de 2026'],
  ['Portuguese, abbreviated', 'fev. 2026'],
  ['Dutch', '5 januari 2026'],
  ['Dutch, maart', '3 maart 2026'],
  ['Hindi', '5 जनवरी 2026'],
  ['Hindi, month + year', 'फ़रवरी 2026'],
  ['Polish (genitive)', '5 stycznia 2026'],
  ['Russian', '5 января 2026 г.'],
  ['Japanese / Chinese', '2026年1月5日'],
  ['Korean', '2026년 1월 5일'],
  ['Arabic', '5 يناير 2026'],
];

const SCRIPTS = [
  [
    'Hindi (Devanagari)',
    'hi',
    'पेपरविंग एक मुफ़्त पीडीएफ़ संपादक है। यह दस्तावेज़ केवल परीक्षण के लिए बनाया गया है। बैठक 5 जनवरी 2026 को सुबह 10 बजे होगी। चालान संख्या 4417 है।',
  ],
  [
    'Bengali',
    'bn',
    'এই নথিটি কেবল পরীক্ষার জন্য তৈরি করা হয়েছে। সভা ৫ জানুয়ারি ২০২৬ তারিখে সকাল ১০টায় হবে।',
  ],
  [
    'Tamil',
    'ta',
    'இந்த ஆவணம் சோதனைக்காக மட்டுமே உருவாக்கப்பட்டது. கூட்டம் 5 ஜனவரி 2026 அன்று நடைபெறும்.',
  ],
  [
    'Arabic (RTL)',
    'ar',
    'هذا المستند مخصص للاختبار فقط. سيعقد الاجتماع في 5 يناير 2026 الساعة العاشرة صباحاً. رقم الفاتورة 4417.',
  ],
  [
    'Persian (RTL)',
    'fa',
    'این سند فقط برای آزمایش است. جلسه در تاریخ ۱۵ دی ۱۴۰۴ برگزار می‌شود.',
  ],
  [
    'Hebrew (RTL)',
    'he',
    'מסמך זה נועד לבדיקות בלבד. הפגישה תתקיים ב-5 בינואר 2026 בשעה 10:00. מספר חשבונית 4417.',
  ],
  [
    'Chinese (Simplified)',
    'zh-Hans',
    '本文件仅用于测试。会议将于2026年1月5日上午10点举行。发票号码：4417。',
  ],
  [
    'Chinese (Traditional)',
    'zh-Hant',
    '本文件僅用於測試。會議將於2026年1月5日上午10點舉行。發票號碼：4417。',
  ],
  [
    'Japanese',
    'ja',
    'この文書はテスト専用です。会議は2026年1月5日午前10時に開催されます。請求書番号：4417。ひらがな、カタカナ、漢字。',
  ],
  [
    'Korean',
    'ko',
    '이 문서는 테스트 전용입니다. 회의는 2026년 1월 5일 오전 10시에 열립니다. 청구서 번호: 4417.',
  ],
  [
    'Thai',
    'th',
    'เอกสารนี้ใช้สำหรับการทดสอบเท่านั้น การประชุมจะจัดขึ้นในวันที่ 5 มกราคม 2569 เวลา 10.00 น.',
  ],
  [
    'Russian (Cyrillic)',
    'ru',
    'Этот документ предназначен только для тестирования. Встреча состоится 5 января 2026 года в 10:00. Счёт № 4417.',
  ],
  [
    'Ukrainian',
    'uk',
    'Цей документ призначений лише для тестування. Зустріч відбудеться 5 січня 2026 року. Ґанок, їжак, єнот.',
  ],
  [
    'Greek',
    'el',
    'Αυτό το έγγραφο προορίζεται μόνο για δοκιμές. Η συνάντηση θα γίνει στις 5 Ιανουαρίου 2026. Τιμολόγιο 4417.',
  ],
  [
    'Vietnamese',
    'vi',
    'Tài liệu này chỉ dùng để kiểm thử. Cuộc họp sẽ diễn ra vào ngày 5 tháng 1 năm 2026. Hóa đơn số 4417.',
  ],
  [
    'Turkish',
    'tr',
    'Bu belge yalnızca test içindir. Toplantı 5 Ocak 2026 tarihinde yapılacaktır. İğdır, ışık, şeker, çay, öğle.',
  ],
  [
    'Polish',
    'pl',
    'Ten dokument służy wyłącznie do testów. Spotkanie odbędzie się 5 stycznia 2026 r. Zażółć gęślą jaźń.',
  ],
  [
    'Czech',
    'cs',
    'Tento dokument slouží pouze k testování. Schůzka se koná 5. ledna 2026. Příliš žluťoučký kůň úpěl ďábelské ódy.',
  ],
  [
    'German',
    'de',
    'Dieses Dokument dient nur zu Testzwecken. Die Besprechung findet am 5. Januar 2026 statt. Größe, Straße, übermäßig.',
  ],
  [
    'French',
    'fr',
    'Ce document est destiné uniquement aux tests. La réunion aura lieu le 5 janvier 2026. « Très bien », dit-il. Où êtes-vous ?',
  ],
  [
    'Spanish',
    'es',
    'Este documento es solo para pruebas. La reunión será el 5 de enero de 2026. ¿Dónde está el niño? ¡Señor Muñoz!',
  ],
  [
    'Portuguese',
    'pt',
    'Este documento destina-se apenas a testes. A reunião será a 5 de janeiro de 2026. Ação, coração, pão, avó.',
  ],
  [
    'Italian',
    'it',
    'Questo documento è solo per test. La riunione si terrà il 5 gennaio 2026. Perché? Città, caffè, più.',
  ],
  [
    'Dutch',
    'nl',
    'Dit document is alleen bedoeld voor tests. De vergadering is op 5 januari 2026. IJsselmeer, één, coördinatie.',
  ],
  [
    'Swedish',
    'sv',
    'Detta dokument är endast för test. Mötet hålls den 5 januari 2026. Räksmörgås, ö, å, ä.',
  ],
  [
    'Emoji',
    'en',
    'Status: ✅ done, ⚠️ warning, ❌ failed. Weather ☀️ 🌧️ ❄️. Faces 😀 😂 🥲. Flags 🇮🇳 🇺🇸 🇯🇵. Family 👨‍👩‍👧 (ZWJ sequence). Thumbs 👍🏽.',
  ],
  [
    'Mixed direction',
    'en',
    'The order (رقم 4417) was shipped to תל אביב on 05/01/2026 for $1,250.00 — then forwarded to 東京.',
  ],
];

const save = (d) => d.save({ useObjectStreams: false });

export async function build(c) {
  const answers = [];
  const p = prose(4040);

  // 1. US PII
  {
    for (const [, n] of CARDS_VALID)
      if (!luhnValid(n)) throw new Error(`card ${n} should pass Luhn`);
    for (const n of CARDS_INVALID)
      if (luhnValid(n)) throw new Error(`card ${n} should fail Luhn`);
    const rows = PEOPLE.slice(0, 16)
      .map((name, i) => {
        const ct = contact(i);
        return `<tr><td>${i + 1}</td><td>${esc(name)}</td><td class="nw">${esc(PHONES_US[i])}</td><td>${esc(EMAILS[i % EMAILS.length])}</td><td class="nw">${esc(SSNS[i % SSNS.length])}</td><td>${esc(ct.street)}, ${esc(ct.city)}</td><td>${String((i % 12) + 1).padStart(2, '0')}/${String(((i * 7) % 28) + 1).padStart(2, '0')}/19${70 + i}</td></tr>`;
      })
      .join('');
    const body = `<h1>Customer records — export (fictional)</h1><p class="muted">Every value in this file is invented for software testing. Phone numbers use the reserved 555-01xx range; emails use example.com/org/net and .example.</p>
      <table class="small"><thead><tr><th>#</th><th>Name</th><th>Phone</th><th>Email</th><th>SSN</th><th>Address</th><th>DOB</th></tr></thead><tbody>${rows}</tbody></table>
      <h2>Call notes</h2>
      <p>On January 5, 2026 ${esc(PEOPLE[0])} called from ${PHONES_US[0]} about invoice INV-2026-00417. She asked us to email the copy to ${EMAILS[0]} and to update her SSN on file to ${SSNS[1]}. ${esc(p.paragraph(2, 3))}</p>
      <p>${esc(PEOPLE[1])} (tel. ${PHONES_US[11]}, alt. ${PHONES_US[12]}) prefers contact by email at ${EMAILS[1]}. ${esc(p.paragraph(2, 3))} His employer ID is EIN 12-3456789 and his driver licence is D123-4567-8901.</p>
      <p>Please note: the number <b>${SSN_NEGATIVES[0]}</b> is not a valid SSN (area 000), nor is ${SSN_NEGATIVES[1]} (area 666), ${SSN_NEGATIVES[2]} (group 00) or ${SSN_NEGATIVES[3]} (serial 0000). The sequence 1234-5678 is a part number, and 555-0100 on its own is an extension list.</p>
      <p>Someone wrote the address as jordan [at] example [dot] com to avoid spam, and another as priya(at)example.org. Neither is a literal email address.</p>
      <div style="width:2.1in;border:1px solid #ccc;padding:4pt;font-size:10pt">Narrow note box: call Mateo Alvarez on (212) 555-0147 or write to mateo.alvarez@example.com before 5 January 2026.</div>
      <h2>Mailing addresses</h2>${PEOPLE.slice(0, 6)
        .map(
          (n, i) =>
            `<p>${esc(n)}<br>${esc(contact(i).street)}<br>${esc(contact(i).city)}<br>United States</p>`
        )
        .join('')}
      <h2>Other identifiers</h2><table class="small"><tbody>
        <tr><td>Bank account</td><td>Account 000123456789, routing 110000000</td></tr>
        <tr><td>IP addresses</td><td>192.0.2.44, 198.51.100.7, 203.0.113.250, 2001:db8::8a2e:370:7334</td></tr>
        <tr><td>URLs</td><td>https://portal.example.com/account/88213 · http://example.org/reset?token=abc123</td></tr>
        <tr><td>Passport (fictional)</td><td>X12345678</td></tr>
        <tr><td>Medicare-style ID (fictional)</td><td>1EG4-TE5-MK73</td></tr>
        <tr><td>ZIP codes</td><td>62704, 82501-1234, 97024</td></tr>
        <tr><td>Vehicle plate</td><td>7ABC123</td></tr>
      </tbody></table>`;
    const bytes = await htmlToPdf(
      doc(body, {
        title: 'Customer records (fictional PII)',
        css: '.nw{white-space:nowrap}',
      }),
      {
        footer: footerPageNum('CONFIDENTIAL — fictional test data'),
        margins: { bottom: 0.7 },
        meta: {
          title: 'Customer records (fictional PII)',
          author: 'Paperwing test corpus',
        },
      }
    );
    c.write('text-and-search/pii-us-contacts.pdf', bytes, {
      desc: 'US-style personal data in a table and in running prose: 16 phone formats, emails (incl. plus-addressing, upper case, an apostrophe), SSNs, dates of birth, addresses, EIN, IPs, URLs, account numbers; invalid SSNs and obfuscated emails as negatives; a narrow box that wraps an email and phone across lines. See ANSWERS.md.',
      tools: [
        'find & redact (patterns: phone, email, SSN)',
        'redact text',
        'search',
        'apply redactions then verify text is gone',
        'PDF to text',
      ],
      expect: {
        textIncludes: [
          '(212) 555-0147',
          '123-45-6789',
          'jordan.okafor@example.com',
        ],
      },
    });
    answers.push([
      'pii-us-contacts.pdf',
      [
        ['US phone numbers (all formats)', PHONES_US],
        ['Emails', EMAILS],
        ['SSNs (valid format)', SSNS],
        ['Not SSNs (negatives)', SSN_NEGATIVES],
        [
          'Not emails (obfuscated)',
          ['jordan [at] example [dot] com', 'priya(at)example.org'],
        ],
      ],
    ]);
  }

  // 2. Card numbers
  {
    const lines = CARDS_VALID.map(
      ([brand, n]) =>
        `<tr><td>${brand}</td><td style="font-family:Consolas">${n}</td><td>valid (Luhn passes)</td></tr>`
    ).join('');
    const bad = CARDS_INVALID.map(
      (n) =>
        `<tr><td>—</td><td style="font-family:Consolas">${n}</td><td>INVALID (Luhn fails)</td></tr>`
    ).join('');
    const body = `<h1>Payment cards on file (test numbers)</h1><p>These are the publicly documented test card numbers payment processors provide; none can be charged.</p>
      <table><thead><tr><th>Brand</th><th>Number</th><th>Luhn</th></tr></thead><tbody>${lines}${bad}</tbody></table>
      <h2>In running text</h2>
      <p>The customer paid with Visa 4111 1111 1111 1111 (exp. 12/28, CVV 123) and later switched to Mastercard 5555-5555-5555-4444. A refund went to American Express card 3782 822463 10005. ${esc(p.paragraph(2, 3))}</p>
      <p>Look-alikes that are <b>not</b> card numbers: order number 1234 5678 9012 3456, ISBN 978-0-306-40615-7, tracking 1Z 999 AA1 01 2345 6784, IBAN DE89 3704 0044 0532 0130 00, and the phone number +1 212 555 0152.</p>
      <p>Masked on receipts: VISA ************1111 · MC xxxx-xxxx-xxxx-4444 · AMEX ***********0005.</p>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'Payment cards (test numbers)' }),
      { meta: { title: 'Payment cards (test numbers)' } }
    );
    c.write('text-and-search/credit-cards-luhn.pdf', bytes, {
      desc: '13 valid test card numbers (Visa, Mastercard incl. 2-series, Amex, Discover, JCB, Diners, UnionPay) with spaces, dashes or none; 6 Luhn-invalid look-alikes; order/ISBN/IBAN/tracking numbers as false-positive bait; masked numbers.',
      tools: ['find & redact credit cards', 'pattern search', 'redact'],
      expect: {
        pages: 1,
        textIncludes: ['4111 1111 1111 1111', '3782 822463 10005'],
      },
    });
    answers.push([
      'credit-cards-luhn.pdf',
      [
        ['Valid card numbers', CARDS_VALID.map(([b, n]) => `${n} (${b})`)],
        ['Invalid (Luhn fails)', CARDS_INVALID],
        [
          'Look-alikes, not cards',
          [
            '1234 5678 9012 3456',
            '978-0-306-40615-7',
            '1Z 999 AA1 01 2345 6784',
            'DE89 3704 0044 0532 0130 00',
          ],
        ],
      ],
    ]);
  }

  // 3. Dates
  {
    const rows = DATES.map(
      ([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`
    ).join('');
    const body = `<h1>Dates in many formats</h1><p>Every row below means the same day or month in early 2026 (except the ranges and ordinals). A date search should find them; a redaction of "dates" should catch most.</p>
      <table><thead><tr><th>Format</th><th>Example</th></tr></thead><tbody>${rows}</tbody></table>
      <h2>In running text</h2>
      <p>The kickoff moved from Jan 2026 to January 5, 2026, then to Jan. 12, 2026. Invoices dated 05/01/2026 (day first) and 01/05/2026 (month first) are the same document. The audit runs 2026-01-05 to 2026-01-09; the report is due 1/5/26 and the board meets on the 5th Jan 2026 — in Paris that's le 5 janvier 2026, in Berlin am 5. Januar 2026, in Madrid el 5 de enero de 2026, in Rome il 5 gennaio 2026, in Lisbon a 5 de janeiro de 2026, in Amsterdam op 5 januari 2026, and in Delhi 5 जनवरी 2026.</p>
      <p>Not dates: version 1.5.26, ratio 5/1, part 2026-01, room 05-01, score 12/05 (could be!), and the number 20260105 in an order ID ORD-20260105-7.</p>
      <p>Times: 09:30, 9:30 a.m., 21:30 CET, 2026-01-05 09:30:00+05:30, noon, midnight.</p>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'Dates in many formats' }),
      { meta: { title: 'Dates in many formats' } }
    );
    c.write('text-and-search/dates-many-formats.pdf', bytes, {
      desc: `${DATES.length} date formats (US/UK/ISO/compact/ordinal/written, French, German, Spanish, Italian, Portuguese, Dutch, Hindi, Polish, Russian, CJK, Arabic) in a table and in prose, plus look-alikes that are not dates.`,
      tools: ['find & redact dates', 'search', 'pattern redaction'],
      expect: {
        textIncludes: ['2026-01-05', 'Jan. 5, 2026', '5 de enero de 2026'],
      },
    });
    answers.push([
      'dates-many-formats.pdf',
      [['Date formats', DATES.map(([k, v]) => `${v} — ${k}`)]],
    ]);
  }

  // 4. International PII
  {
    const rows = PHONES_INTL.map(
      ([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`
    ).join('');
    const body = `<h1>International contact details (fictional)</h1><table><thead><tr><th>Country</th><th>Phone</th></tr></thead><tbody>${rows}</tbody></table>
      <h2>Identifiers</h2><table><tbody>
      <tr><td>UK National Insurance (example prefix QQ)</td><td>QQ 12 34 56 C</td></tr>
      <tr><td>UK postcode</td><td>SW1A 1AA · EC1A 1BB · M1 1AE</td></tr>
      <tr><td>India PAN (example)</td><td>ABCDE1234F</td></tr>
      <tr><td>India Aadhaar-style (fake)</td><td>2345 6789 0123</td></tr>
      <tr><td>India PIN code</td><td>560001 · 110 001</td></tr>
      <tr><td>IBAN Germany (example)</td><td>DE89 3704 0044 0532 0130 00</td></tr>
      <tr><td>IBAN France (example)</td><td>FR14 2004 1010 0505 0001 3M02 606</td></tr>
      <tr><td>IBAN UK (example)</td><td>GB82 WEST 1234 5698 7654 32</td></tr>
      <tr><td>EU VAT (fictional)</td><td>DE123456789 · FR12345678901 · NL123456789B01</td></tr>
      <tr><td>Canada SIN (test)</td><td>046 454 286</td></tr>
      <tr><td>German Steuer-ID (fictional)</td><td>12 345 678 901</td></tr>
      </tbody></table>
      <h2>Addresses</h2>
      <p>Flat 4, 221 Example Street, London NW1 6XE, United Kingdom</p>
      <p>Musterstraße 12, 10115 Berlin, Deutschland</p>
      <p>12 rue de l'Exemple, 75008 Paris, France</p>
      <p>Plot 42, 3rd Cross, Indiranagar, Bengaluru 560038, Karnataka, India</p>
      <p>〒100-0001 東京都千代田区千代田1-1 (fictional building)</p>
      <h2>Prose</h2><p>Our London office (+44 20 7946 0958) forwards calls to Bengaluru on +91 98765 43210 after 18:00 GMT. Invoices from Berlin quote IBAN DE89 3704 0044 0532 0130 00 and VAT DE123456789. ${esc(p.paragraph(2, 3))}</p>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'International PII (fictional)' }),
      { meta: { title: 'International PII (fictional)' } }
    );
    c.write('text-and-search/pii-international.pdf', bytes, {
      desc: 'International phone formats (UK, India, DE, FR, ES, IT, NL, AU, JP, BR, MX, CA, UAE), IBANs, VAT numbers, NI/PAN/Aadhaar-style IDs, postcodes, multi-script addresses.',
      tools: ['find & redact (international patterns)', 'search', 'redact'],
      expect: { textIncludes: ['+44 20 7946 0958', 'ABCDE1234F'] },
    });
    answers.push([
      'pii-international.pdf',
      [['International phones', PHONES_INTL.map(([k, v]) => `${v} (${k})`)]],
    ]);
  }

  // 5. Split words, hyphenation, ligatures, quotes (Chromium)
  {
    const para =
      'The confidential financial forecast reflects efficient workflows, official offline filings and fluent affiliate communications. Effective reconfiguration of the infrastructure significantly influences profitability.';
    const body = `<h1>Line breaks, hyphenation, ligatures and quotes</h1>
      <h2>1. Narrow justified columns with automatic hyphenation</h2>
      <div style="display:flex;gap:16pt">${[1.25, 1.5, 1.8].map((w) => `<div lang="en" style="width:${w}in;text-align:justify;hyphens:auto;-webkit-hyphens:auto;border:0.5pt solid #ccd;padding:4pt;font-size:10pt">${para} ${para}</div>`).join('')}</div>
      <h2>2. Soft hyphens (U+00AD) inside words</h2>
      <div style="width:1.6in;border:0.5pt solid #ccd;padding:4pt">con&shy;fi&shy;den&shy;tial in&shy;for&shy;ma&shy;tion about re&shy;dac&shy;tion and in&shy;ter&shy;na&shy;tion&shy;al&shy;i&shy;za&shy;tion re&shy;quire&shy;ments</div>
      <h2>3. Hard hyphen at a line end</h2>
      <p style="width:2.6in">The long-term, state-of-the-art, well-known, self-service, re-examined e-mail co-operation policy.</p>
      <h2>4. Words broken across lines with no hyphen</h2>
      <p style="width:1in;word-break:break-all;font-family:Consolas">CONFIDENTIALINFORMATION REDACTME4111111111111111</p>
      <h2>5. Ligatures (Calibri / Cambria use fi, fl, ffi, ffl)</h2>
      <p style="font-family:Calibri;font-size:16pt;font-feature-settings:'liga' 1,'dlig' 1">financial offline official affluent efficient fluffy waffle shuffle difficult</p>
      <p style="font-family:Cambria;font-size:16pt">financial offline official affluent efficient fluffy waffle shuffle difficult</p>
      <p style="font-family:Calibri;font-size:16pt;font-variant-ligatures:none">No ligatures: financial offline official affluent</p>
      <h2>6. Quotes, apostrophes, dashes and spaces</h2>
      <p style="font-size:13pt">Straight: "quoted" and 'single' and it's — Curly: “quoted” and ‘single’ and it’s<br>Guillemets: «bonjour» ‹ok› — German: „Anführungszeichen“ — Japanese: 「かぎ括弧」<br>Hyphen-minus (-), en dash (–), em dash (—), minus sign (−), figure dash (‒)<br>Ellipsis … vs three dots ...; prime ′ and double prime ″ (5′ 11″)<br>Non-breaking space: 10&nbsp;kg, 5&nbsp;January&nbsp;2026; thin space: 1&#8201;000&#8201;000; zero-width space: con&#8203;fidential</p>
      <h2>7. Letter-spaced and small-caps text</h2>
      <p style="letter-spacing:6pt;font-weight:bold">CONFIDENTIAL</p><p style="font-variant:small-caps">Small Caps Heading Text</p>
      <h2>8. Superscript, subscript and full-width forms</h2>
      <p>E = mc², H₂O, x<sup>2</sup> + y<sub>i</sub>, 1st 2nd 3rd, 5ᵗʰ January; full-width: ＣＯＮＦＩＤＥＮＴＩＡＬ ２０２６</p>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'Line breaks, hyphenation, ligatures and quotes' }),
      { meta: { title: 'Hyphenation, ligatures and quotes' } }
    );
    c.write('text-and-search/hyphenation-ligatures-quotes.pdf', bytes, {
      desc: 'Text extraction stress: auto-hyphenated narrow columns, soft hyphens, hard hyphens at line ends, words broken mid-word with no hyphen, fi/fl/ffi ligatures (Calibri, Cambria), straight vs curly quotes, guillemets, dashes, NBSP/thin/zero-width spaces, letter-spacing, small caps, super/subscripts, full-width letters.',
      tools: [
        'find (does "confidential" match across a break?)',
        'copy text',
        'redact',
        'PDF to Word',
        'read aloud',
      ],
      expect: { pages: null, textPages: [0] },
    });
  }

  // 6. Literal ligature code points + glyph-by-glyph positioning (pdf-lib)
  {
    const d = await newDoc({ title: 'Ligature code points and split words' });
    d.registerFontkit(fontkit);
    const arial = await d.embedFont(readFileSync('C:/Windows/Fonts/arial.ttf'));
    const helv = await d.embedFont(StandardFonts.Helvetica);
    const page = d.addPage(SIZES.Letter);
    let y = 740;
    const line = (t, opts = {}) => {
      page.drawText(t, { x: 60, y, size: 13, font: arial, ...opts });
      y -= 22;
    };
    line('1. Ligature code points U+FB01 / U+FB02 written directly:', {
      size: 11,
    });
    line('ﬁnancial ﬂow, oﬃcial ﬀ ﬄ — search "financial" should match ﬁnancial');
    y -= 10;
    line('2. A word split over two lines with a hyphen:', { size: 11 });
    line('The quarterly report is strictly confiden-');
    line('tial and must not leave the building.');
    y -= 10;
    line('3. A word split over two lines with no hyphen:', { size: 11 });
    line('Please redac');
    line('t the account number 000123456789.');
    y -= 10;
    line(
      '4. Every glyph placed separately (no spaces in the content stream):',
      { size: 11 }
    );
    let x = 60;
    for (const ch of 'SECRETPROJECTNIGHTJAR') {
      page.drawText(ch, { x, y, size: 16, font: helv });
      x += helv.widthOfTextAtSize(ch, 16) + 1.5;
    }
    y -= 30;
    line('5. Words placed with gaps but no space characters:', { size: 11 });
    x = 60;
    for (const w of ['Account', 'number', '0004', '5512', '4821']) {
      page.drawText(w, { x, y, size: 14, font: helv });
      x += helv.widthOfTextAtSize(w, 14) + 9;
    }
    y -= 30;
    line(
      '6. Right-to-left word order in the content stream (drawn last word first):',
      { size: 11 }
    );
    const words = ['redaction', 'needs', 'order', 'reading'];
    x = 400;
    for (const w of words) {
      x -= helv.widthOfTextAtSize(w + ' ', 14);
      page.drawText(w, { x, y, size: 14, font: helv });
    }
    c.write(
      'text-and-search/ligature-codepoints-split-words.pdf',
      await save(d),
      {
        desc: 'Literal ligature characters (U+FB01 ﬁ etc.), words hyphenated and unhyphenated across lines, a word drawn one glyph at a time, words positioned with gaps instead of spaces, words drawn in reverse order.',
        tools: [
          'find',
          'copy text',
          'redact (word reconstruction)',
          'read aloud',
        ],
        expect: { pages: 1, textPages: [0] },
      }
    );
  }

  // 7. Repeated words with exact counts (pdf-lib, Helvetica)
  {
    const d = await newDoc({ title: 'Repeated words, 40 pages' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const filler = prose(919);
    const clean = (t) =>
      t.replace(/invoice/gi, 'record').replace(/confidential/gi, 'private');
    for (let i = 0; i < 40; i++) {
      const page = d.addPage(SIZES.Letter);
      page.drawText('CONFIDENTIAL', {
        x: 240,
        y: 750,
        size: 14,
        font: bold,
        color: rgb(0.7, 0, 0),
      });
      let y = 710;
      const paras = [
        `Paperwing page ${i + 1}. ${clean(filler.paragraph(3, 4))}`,
        `${clean(filler.paragraph(3, 4))} The Paperwing team reviewed this page.`,
        `${clean(filler.paragraph(2, 3))}${i % 2 === 1 ? ' See invoice 4417 and invoice 4418.' : ''}`,
        `${clean(filler.paragraph(2, 3))} Signed for Paperwing.`,
      ];
      if (i === 36)
        paras.push('The single needle in this haystack is on page 37.');
      if (i === 4)
        paras.push(
          Array.from({ length: 10 }, () => 'paperwing').join(' ') +
            ' (lower case, ten times).'
        );
      for (const para of paras) {
        for (const ln of wrap(para, font, 11, 480)) {
          page.drawText(ln, { x: 66, y, size: 11, font });
          y -= 15;
        }
        y -= 9;
      }
      page.drawText(`${i + 1}`, { x: 300, y: 40, size: 9, font });
    }
    c.write('text-and-search/repeated-words-40-pages.pdf', await save(d), {
      desc: 'Known counts: "Paperwing" exactly 120 times (3 per page), "paperwing" (lower case) 10 times on page 5, "CONFIDENTIAL" header on all 40 pages, "invoice" 40 times (twice on every even page), "needle" once (page 37).',
      tools: [
        'find all / match count',
        'case-sensitive search',
        'redact all matches',
        'search result navigation',
        'add bookmarks from search',
      ],
      expect: {
        pages: 40,
        textCounts: {
          Paperwing: 120,
          paperwing: 10,
          CONFIDENTIAL: 40,
          invoice: 40,
          needle: 1,
        },
      },
    });
    answers.push([
      'repeated-words-40-pages.pdf',
      [
        [
          'Counts',
          [
            'Paperwing: 120 (case-sensitive)',
            'paperwing: 10 (page 5)',
            'CONFIDENTIAL: 40',
            'invoice: 40 (even pages)',
            'needle: 1 (page 37)',
          ],
        ],
      ],
    ]);
  }

  // 8. Multilingual scripts
  {
    const body =
      `<h1>Many scripts</h1><p class="muted">Each block repeats roughly: "This document is for testing only. The meeting is on 5 January 2026 at 10:00. Invoice number 4417."</p>` +
      SCRIPTS.map(([name, lang, text]) => {
        const rtl = ['ar', 'fa', 'he'].includes(lang);
        return `<div style="margin:6pt 0;padding:5pt 8pt;border-left:3pt solid #2f6fdf;background:#f7f9fc;break-inside:avoid"><div class="small muted">${esc(name)} · lang=${lang}</div><div lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}" style="font-size:13pt;font-family:'Segoe UI','Nirmala UI','Leelawadee UI','Microsoft YaHei','Yu Gothic','Malgun Gothic','Segoe UI Emoji',sans-serif">${esc(text)}</div></div>`;
      }).join('');
    const bytes = await htmlToPdf(doc(body, { title: 'Many scripts' }), {
      footer: footerPageNum('Multilingual test'),
      margins: { bottom: 0.7 },
      meta: { title: 'Many scripts — multilingual test' },
    });
    c.write('text-and-search/multilingual-scripts.pdf', bytes, {
      desc: `${SCRIPTS.length} languages/scripts: Hindi, Bengali, Tamil, Arabic, Persian, Hebrew (RTL), Chinese (both), Japanese, Korean, Thai, Russian, Ukrainian, Greek, Vietnamese, Turkish, Polish, Czech, German, French, Spanish, Portuguese, Italian, Dutch, Swedish, colour emoji (incl. ZWJ and flags) and a mixed-direction paragraph.`,
      tools: [
        'find (Unicode, RTL, CJK)',
        'copy text',
        'OCR language choice (compare)',
        'translate / read aloud',
        'redact non-Latin text',
        'PDF to Word',
      ],
      expect: { textIncludes: ['Straße', 'Встреча'] },
    });
  }

  // 9. Numbers and currencies
  {
    const body = `<h1>Numbers, currencies and units</h1><table><tbody>
      <tr><td>US grouping</td><td>1,234,567.89</td></tr><tr><td>European grouping</td><td>1.234.567,89</td></tr>
      <tr><td>French / SI grouping</td><td>1 234 567,89</td></tr><tr><td>Swiss grouping</td><td>1'234'567.89</td></tr>
      <tr><td>Indian grouping</td><td>₹12,34,567.89 · 1.5 lakh · 2 crore</td></tr><tr><td>Negative (accounting)</td><td>(1,234.56) · −1,234.56 · -1234.56 · 1,234.56-</td></tr>
      <tr><td>Currencies</td><td>$1,250.00 · US$1,250 · USD 1,250 · €1.250,00 · 1 250,00 € · £999.99 · ¥125,000 · ₹1,250 · CHF 1’250.– · R$ 1.250,00 · ₩1,250,000 · ₽1250 · 1,250 AED</td></tr>
      <tr><td>Percentages</td><td>12.5% · 12,5 % · 0.125 · 125‰ · +3.2 pp</td></tr>
      <tr><td>Scientific</td><td>6.022e23 · 6.022 × 10²³ · 1.6E-19 · 0x1F4A · 0b1011</td></tr>
      <tr><td>Fractions</td><td>½ · 1/2 · 3 ¾ · 7⁄8</td></tr>
      <tr><td>Units</td><td>5 kg · 5kg · 12.7 cm · 72°F · 22 °C · 3.5″ · 120 km/h · 1.5 GB · 4 TB</td></tr>
      <tr><td>Times</td><td>09:30 · 9:30am · 21h30 · 1h 15m · 00:01:23.456</td></tr>
      <tr><td>Ordinals</td><td>1st · 2nd · 3rd · 4th · 21st · 1er · 2º · 3ª</td></tr>
      <tr><td>Roman</td><td>MMXXVI · iv · XLII</td></tr>
      <tr><td>Other digits</td><td>Arabic-Indic ٤٤١٧ · Persian ۴۴۱۷ · Devanagari ४४१७ · Bengali ৪৪১৭ · Thai ๔๔๑๗ · full-width ４４１７</td></tr>
      </tbody></table>
      <h2>Totals to check</h2><p>Line items: $1,250.00 + $3,749.50 + $0.50 = $5,000.00. Tax at 8.25% is $412.50. Grand total $5,412.50.</p>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'Numbers and currencies' }),
      { meta: { title: 'Numbers and currencies' } }
    );
    c.write('text-and-search/numbers-currencies-units.pdf', bytes, {
      desc: 'Number formats (US/EU/SI/Swiss/Indian grouping, accounting negatives), 15 currency styles, percentages, scientific, fractions, units, times, ordinals, Roman numerals, non-Latin digits.',
      tools: ['find numbers', 'redact amounts', 'PDF to Excel', 'compare'],
      expect: { pages: 1, textIncludes: ['1,234,567.89', '₹12,34,567.89'] },
    });
  }

  // 10. Hidden-text traps for redaction
  {
    const d = await newDoc({ title: 'Hidden text traps' });
    d.registerFontkit(fontkit);
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const arialBytes = readFileSync('C:/Windows/Fonts/arial.ttf');
    const fk = fontkit.create(arialBytes);
    const page = d.addPage(SIZES.Letter);
    let y = 740;
    const head = (t) => {
      page.drawText(t, { x: 50, y, size: 11, font: bold });
      y -= 20;
    };
    head('1. White text on a white page (selectable, invisible):');
    page.drawText('SSN 987-65-4320 in white text', {
      x: 70,
      y,
      size: 12,
      font,
      color: rgb(1, 1, 1),
    });
    y -= 30;
    head('2. Text covered by an opaque image (still in the text layer):');
    page.drawText('Card 4111 1111 1111 1111 under an image', {
      x: 70,
      y,
      size: 12,
      font,
    });
    page.drawRectangle({
      x: 66,
      y: y - 4,
      width: 280,
      height: 18,
      color: rgb(0.2, 0.2, 0.25),
    });
    y -= 30;
    head('3. Invisible text (render mode 3, like an OCR layer):');
    page.pushOperators(
      pushGraphicsState(),
      setTextRenderingMode(TextRenderingMode.Invisible)
    );
    page.drawText('Invisible phone (212) 555-0147', {
      x: 70,
      y,
      size: 12,
      font,
    });
    page.pushOperators(popGraphicsState());
    page.drawText('[nothing visible here]', {
      x: 330,
      y,
      size: 9,
      font,
      color: rgb(0.5, 0.5, 0.5),
    });
    y -= 30;
    head('4. Tiny 1 pt text:');
    page.drawText('Tiny email avery.lindqvist@example.com', {
      x: 70,
      y,
      size: 1,
      font,
    });
    page.drawText('<- a line of 1 pt text', {
      x: 120,
      y,
      size: 9,
      font,
      color: rgb(0.5, 0.5, 0.5),
    });
    y -= 30;
    head('5. Text clipped away by a clipping path:');
    page.pushOperators(
      pushGraphicsState(),
      rectangle(70, y - 2, 4, 4),
      clip(),
      endPath()
    );
    page.drawText('Clipped account 000123456789', { x: 70, y, size: 12, font });
    page.pushOperators(popGraphicsState());
    y -= 30;
    head('6. Looks like text, but is vector outlines (no text layer):');
    {
      const run = fk.layout('SSN 123-45-6789 as outlines');
      let x = 70;
      const scale = 13 / fk.unitsPerEm;
      for (let i = 0; i < run.glyphs.length; i++) {
        const path = run.glyphs[i].path.scale(scale, -scale).translate(x, 0);
        page.drawSvgPath(path.toSVG(), { x: 0, y, color: rgb(0, 0, 0) });
        x += run.positions[i].xAdvance * scale;
      }
    }
    y -= 30;
    head('7. Text inside a form XObject (reused twice):');
    {
      const xo = d.context.register(
        d.context.flateStream(
          'BT /F1 12 Tf 0 0 Td (Email jordan.okafor@example.com in an XObject) Tj ET',
          {
            Type: 'XObject',
            Subtype: 'Form',
            BBox: [0, 0, 400, 20],
            Resources: { Font: { F1: font.ref } },
          }
        )
      );
      const xn = page.node.newXObject('TX', xo);
      page.pushOperators(
        pushGraphicsState(),
        PDFLib.concatTransformationMatrix(1, 0, 0, 1, 70, y),
        drawObject(xn),
        popGraphicsState()
      );
      page.pushOperators(
        pushGraphicsState(),
        PDFLib.concatTransformationMatrix(1, 0, 0, 1, 70, y - 18),
        drawObject(xn),
        popGraphicsState()
      );
    }
    y -= 50;
    head('8. Rotated and vertical text:');
    page.drawText('Rotated 30 degrees: 212-555-0148', {
      x: 80,
      y: y - 60,
      size: 12,
      font,
      rotate: degrees(30),
    });
    page.drawText('Vertical: 5 January 2026', {
      x: 420,
      y: y - 140,
      size: 12,
      font,
      rotate: degrees(90),
    });
    page.drawText('Upside down: 123-45-6789', {
      x: 380,
      y: y - 40,
      size: 12,
      font,
      rotate: degrees(180),
    });
    y -= 170;
    head('9. Text outside the CropBox (page 2 has a CropBox):');
    const p2 = d.addPage(SIZES.Letter);
    p2.drawText(
      'Visible: this page has a CropBox. Hidden text sits outside it.',
      { x: 80, y: 600, size: 12, font }
    );
    p2.drawText('Outside crop: SSN 457-55-5462', {
      x: 80,
      y: 30,
      size: 12,
      font,
    });
    p2.setCropBox(50, 100, 512, 600);
    c.write('text-and-search/hidden-text-traps.pdf', await save(d), {
      desc: 'Redaction traps: white-on-white text, text under an opaque box, invisible (Tr 3) text, 1 pt text, text clipped out by a clip path, text that is only vector outlines (no text to find), text in a reused form XObject, rotated/vertical/upside-down text, and text outside the CropBox (page 2; pdf.js-based search does not see it, but it is in the file).',
      tools: [
        'redact / find & redact (must remove hidden text too)',
        'sanitize',
        'flatten',
        'copy text',
        'OCR (outlines need OCR)',
      ],
      expect: {
        pages: 2,
        textIncludes: ['987-65-4320', '4111 1111 1111 1111', '(212) 555-0147'],
      },
    });
    answers.push([
      'hidden-text-traps.pdf',
      [
        [
          'Hidden values that a redaction must remove',
          [
            '987-65-4320 (white)',
            '4111 1111 1111 1111 (under a box)',
            '(212) 555-0147 (invisible)',
            'avery.lindqvist@example.com (1 pt)',
            '000123456789 (clipped)',
            'jordan.okafor@example.com (XObject, twice)',
            '212-555-0148 (rotated)',
            '123-45-6789 (upside down; also drawn as outlines, which has no text)',
            '457-55-5462 (outside CropBox, page 2)',
          ],
        ],
      ],
    ]);
  }

  // 11. pdfkit: kerned TJ arrays and WinAnsi text
  {
    const PDFKit = require('pdfkit');
    const kit = new PDFKit({
      size: 'LETTER',
      margin: 72,
      info: {
        Title: 'Kerned text (pdfkit)',
        Author: 'Paperwing test corpus',
        CreationDate: new Date(Date.UTC(2026, 0, 5)),
      },
    });
    const chunks = [];
    kit.on('data', (b) => chunks.push(b));
    const done = new Promise((r) => kit.on('end', r));
    kit
      .font('Times-Roman')
      .fontSize(20)
      .text('Kerned text: AVATAR, WAVE, Toyota, LT Ave.', {
        features: ['kern'],
      });
    kit.moveDown().fontSize(12);
    for (let i = 0; i < 6; i++)
      kit
        .text(
          `${p.paragraph(3, 4)} Contact Yara Haddad at yara.haddad@example.com or (305) 555-0161. Reference 5 January 2026.`,
          { align: 'justify' }
        )
        .moveDown(0.5);
    kit
      .addPage()
      .font('Courier')
      .fontSize(11)
      .text(
        'Monospace page: account 000123456789, routing 110000000, SSN 219-09-9999.\nWAVE AVATAR Typography Kerning Test',
        { characterSpacing: 0.5 }
      );
    kit.end();
    await done;
    c.write('text-and-search/pdfkit-kerned-text.pdf', Buffer.concat(chunks), {
      desc: 'Text written by pdfkit with kerning (TJ arrays with offsets), justified paragraphs (word spacing) and a Courier page with character spacing — a different text-encoding path from the Chromium files.',
      tools: ['find', 'copy text', 'redact (TJ splitting)', 'edit text'],
      expect: {
        pages: 2,
        textIncludes: ['yara.haddad@example.com', '219-09-9999'],
      },
    });
  }

  // Answer key
  let md =
    '# Answer key for text-and-search/\n\nEvery planted value, so search and redaction results can be checked.\n\n';
  for (const [file, groups] of answers) {
    md += `## ${file}\n\n`;
    for (const [title, list] of groups)
      md += `**${title}** (${list.length})\n\n${list.map((v) => `- \`${v}\``).join('\n')}\n\n`;
  }
  writeFileSync(c.path('text-and-search/ANSWERS.md'), md);
  c.add('text-and-search/ANSWERS.md', {
    desc: 'Answer key: every planted phone, email, SSN, card, date and the exact word counts.',
    tools: ['checking search/redaction results'],
  });
}
