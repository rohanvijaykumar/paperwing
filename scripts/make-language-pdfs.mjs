// Test PDFs for Edit a PDF in many languages (src/tests/edit-languages.test.ts):
// a title and two paragraphs per language, printed by Chrome with the
// system's fonts (embedded subsets, ActualText spans, as in most real PDFs).
// They aren't kept in the repository: the fonts they embed are the system's.
//   node scripts/make-language-pdfs.mjs <out-dir>
// CHROME: Chrome or Chromium to use (default: the usual place on each OS).
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// [direction, title, first paragraph, second paragraph]
export const LANGS = {
  english: [
    'ltr',
    'Test report',
    'This is a test document for editing text.',
    'The second line has the number 456 in it.',
  ],
  vietnamese: [
    'ltr',
    'Báo cáo thử nghiệm',
    'Đây là một tài liệu thử nghiệm để chỉnh sửa văn bản.',
    'Dòng thứ hai có số 456 và nhiều dấu thanh.',
  ],
  greek: [
    'ltr',
    'Δοκιμαστική αναφορά',
    'Αυτό είναι ένα δοκιμαστικό έγγραφο για επεξεργασία κειμένου.',
    'Η δεύτερη γραμμή έχει τον αριθμό 456.',
  ],
  russian: [
    'ltr',
    'Тестовый отчёт',
    'Это тестовый документ для редактирования текста.',
    'Во второй строке есть число 456.',
  ],
  georgian: [
    'ltr',
    'სატესტო ანგარიში',
    'ეს არის სატესტო დოკუმენტი ტექსტის რედაქტირებისთვის.',
    'მეორე ხაზში არის რიცხვი 456.',
  ],
  armenian: [
    'ltr',
    'Փորձնական զեկույց',
    'Սա փորձնական փաստաթուղթ է տեքստը խմբագրելու համար։',
    'Երկրորդ տողում կա 456 թիվը։',
  ],
  arabic: [
    'rtl',
    'تقرير تجريبي',
    'هذا مستند تجريبي لاختبار تحرير النصوص.',
    'يحتوي السطر الثاني على الرقم 456 وكلمة English أيضا.',
  ],
  persian: [
    'rtl',
    'گزارش آزمایشی',
    'این یک سند آزمایشی برای ویرایش متن است.',
    'خط دوم عدد ۴۵۶ را دارد.',
  ],
  urdu: [
    'rtl',
    'آزمائشی رپورٹ',
    'یہ متن میں ترمیم کے لیے ایک آزمائشی دستاویز ہے۔',
    'دوسری سطر میں عدد 456 ہے۔',
  ],
  hebrew: [
    'rtl',
    'דוח ניסיון',
    'זהו מסמך ניסיון לעריכת טקסט.',
    'בשורה השנייה יש את המספר 456 ואת המילה English.',
  ],
  hindi: [
    'ltr',
    'परीक्षण रिपोर्ट',
    'यह पाठ संपादन के लिए एक परीक्षण दस्तावेज़ है।',
    'दूसरी पंक्ति में संख्या 456 है।',
  ],
  marathi: [
    'ltr',
    'चाचणी अहवाल',
    'हा मजकूर संपादनासाठी एक चाचणी दस्तऐवज आहे.',
    'दुसऱ्या ओळीत 456 ही संख्या आहे.',
  ],
  bengali: [
    'ltr',
    'পরীক্ষামূলক প্রতিবেদন',
    'এটি লেখা সম্পাদনার জন্য একটি পরীক্ষামূলক নথি।',
    'দ্বিতীয় লাইনে ৪৫৬ সংখ্যাটি আছে।',
  ],
  punjabi: [
    'ltr',
    'ਟੈਸਟ ਰਿਪੋਰਟ',
    'ਇਹ ਲਿਖਤ ਸੋਧਣ ਲਈ ਇੱਕ ਟੈਸਟ ਦਸਤਾਵੇਜ਼ ਹੈ।',
    'ਦੂਜੀ ਲਾਈਨ ਵਿੱਚ 456 ਨੰਬਰ ਹੈ।',
  ],
  gujarati: [
    'ltr',
    'પરીક્ષણ અહેવાલ',
    'આ લખાણ સંપાદન માટેનો એક પરીક્ષણ દસ્તાવેજ છે.',
    'બીજી લીટીમાં 456 નંબર છે.',
  ],
  tamil: [
    'ltr',
    'சோதனை அறிக்கை',
    'இது உரையைத் திருத்துவதற்கான ஒரு சோதனை ஆவணம்.',
    'இரண்டாவது வரியில் 456 என்ற எண் உள்ளது.',
  ],
  telugu: [
    'ltr',
    'పరీక్ష నివేదిక',
    'ఇది పాఠ్యాన్ని సవరించడానికి ఒక పరీక్ష పత్రం.',
    'రెండవ పంక్తిలో 456 సంఖ్య ఉంది.',
  ],
  kannada: [
    'ltr',
    'ಪರೀಕ್ಷಾ ವರದಿ',
    'ಇದು ಪಠ್ಯ ಸಂಪಾದನೆಗಾಗಿ ಒಂದು ಪರೀಕ್ಷಾ ದಾಖಲೆ.',
    'ಎರಡನೇ ಸಾಲಿನಲ್ಲಿ 456 ಸಂಖ್ಯೆ ಇದೆ.',
  ],
  malayalam: [
    'ltr',
    'പരീക്ഷണ റിപ്പോർട്ട്',
    'ഇത് വാചകം തിരുത്താനുള്ള ഒരു പരീക്ഷണ രേഖയാണ്.',
    'രണ്ടാമത്തെ വരിയിൽ 456 എന്ന സംഖ്യയുണ്ട്.',
  ],
  sinhala: [
    'ltr',
    'පරීක්ෂණ වාර්තාව',
    'මෙය පෙළ සංස්කරණය සඳහා පරීක්ෂණ ලේඛනයකි.',
    'දෙවන පේළියේ අංක 456 ඇත.',
  ],
  thai: [
    'ltr',
    'รายงานทดสอบ',
    'นี่คือเอกสารทดสอบสำหรับการแก้ไขข้อความ',
    'บรรทัดที่สองมีตัวเลข 456',
  ],
  lao: [
    'ltr',
    'ບົດລາຍງານທົດສອບ',
    'ນີ້ແມ່ນເອກະສານທົດສອບສຳລັບການແກ້ໄຂຂໍ້ຄວາມ',
    'ແຖວທີສອງມີຕົວເລກ 456',
  ],
  khmer: [
    'ltr',
    'របាយការណ៍សាកល្បង',
    'នេះជាឯកសារសាកល្បងសម្រាប់កែសម្រួលអត្ថបទ',
    'បន្ទាត់ទីពីរមានលេខ 456',
  ],
  myanmar: [
    'ltr',
    'စမ်းသပ်အစီရင်ခံစာ',
    'ဤသည်မှာ စာသားပြင်ဆင်ရန် စမ်းသပ်စာရွက်စာတမ်း ဖြစ်သည်။',
    'ဒုတိယစာကြောင်းတွင် 456 နံပါတ်ပါသည်။',
  ],
  amharic: [
    'ltr',
    'የሙከራ ሪፖርት',
    'ይህ ጽሑፍ ለማረም የሙከራ ሰነድ ነው።',
    'ሁለተኛው መስመር 456 ቁጥር አለው።',
  ],
  chinese: [
    'ltr',
    '测试报告',
    '这是一个用于编辑文本的测试文档。',
    '第二行包含数字456。',
  ],
  japanese: [
    'ltr',
    'テスト報告書',
    'これはテキストを編集するためのテスト文書です。',
    '二行目には数字456があります。',
  ],
  korean: [
    'ltr',
    '테스트 보고서',
    '이것은 텍스트 편집을 위한 테스트 문서입니다.',
    '두 번째 줄에는 숫자 456이 있습니다.',
  ],
};

const FONTS = [
  // Windows
  'Segoe UI',
  'Nirmala UI',
  'Leelawadee UI',
  'Khmer UI',
  'Lao UI',
  'Myanmar Text',
  'Ebrima',
  'Sylfaen',
  'Microsoft YaHei',
  'Yu Gothic',
  'Malgun Gothic',
  // Mac
  'Helvetica Neue',
  'Geeza Pro',
  'Kohinoor Devanagari',
  'Thonburi',
  'PingFang SC',
  'Hiragino Sans',
  'Apple SD Gothic Neo',
  // Linux
  'Noto Sans',
  'Noto Sans Arabic',
  'Noto Sans Hebrew',
  'Noto Sans Devanagari',
  'Noto Sans Bengali',
  'Noto Sans Gurmukhi',
  'Noto Sans Gujarati',
  'Noto Sans Tamil',
  'Noto Sans Telugu',
  'Noto Sans Kannada',
  'Noto Sans Malayalam',
  'Noto Sans Sinhala',
  'Noto Sans Thai',
  'Noto Sans Lao',
  'Noto Sans Khmer',
  'Noto Sans Myanmar',
  'Noto Sans Ethiopic',
  'Noto Sans Georgian',
  'Noto Sans Armenian',
  'Noto Sans CJK SC',
];

function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const candidates =
    {
      win32: [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      ],
      darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
      linux: [
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
      ],
    }[process.platform] || [];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('No Chrome found; set CHROME');
  return found;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

if (
  process.argv[1] &&
  resolve(process.argv[1]).endsWith('make-language-pdfs.mjs')
) {
  const out = resolve(process.argv[2] || 'language-pdfs');
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'pw-langs-'));
  const chrome = chromePath();
  try {
    for (const [name, [dir, title, p1, p2]] of Object.entries(LANGS)) {
      const html = join(work, name + '.html');
      writeFileSync(
        html,
        `<!doctype html><html dir="${dir}"><meta charset="utf-8">
<style>@page{size:A4;margin:0}html,body{background:#fff;color:#000}
body{font-family:${FONTS.map((f) => `"${f}"`).join(',')},sans-serif;font-size:22px;margin:60px;line-height:1.8}</style>
<body><h1>${esc(title)}</h1><p>${esc(p1)}</p><p>${esc(p2)}</p></body></html>`
      );
      execFileSync(
        chrome,
        [
          '--headless',
          '--disable-gpu',
          '--no-sandbox',
          '--no-pdf-header-footer',
          `--user-data-dir=${join(work, 'profile')}`,
          `--print-to-pdf=${join(out, name + '.pdf')}`,
          pathToFileURL(html).href,
        ],
        { stdio: 'ignore', timeout: 60000 }
      );
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  writeFileSync(join(out, 'langs.json'), JSON.stringify(LANGS, null, 1));
  console.log(`${Object.keys(LANGS).length} PDFs in ${out}`);
}
