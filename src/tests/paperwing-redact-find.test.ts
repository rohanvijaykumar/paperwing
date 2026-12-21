import { describe, expect, it } from 'vitest';
import {
  PAGE_LIMIT,
  checkRegex,
  cleanTerms,
  compileSpec,
  coveredBy,
  findAll,
  findInText,
  findPage,
  looksSlow,
  luhn,
  parseWordList,
  partOf,
  prepareText,
  rectsFor,
  snippet,
  termSource,
  type FindSpec,
  type PatternId,
} from '../acro/redact-find';
import {
  NoWorker,
  PageFinder,
  TooSlow,
  readPageText,
  searchDocument,
  type WorkerLike,
} from '../acro/redact-find-run';

/** The texts found, in order */
const found = (text: string, spec: FindSpec) =>
  findAll(text, spec).map((h) => text.slice(h.start, h.end));
const pattern = (text: string, id: PatternId) =>
  found(text, { patterns: [id] });

describe('prepareText', () => {
  it('makes runs of spaces one space and line breaks one break', () => {
    const p = prepareText('a  \t b\r\n\r\nc \n d');
    expect(p.text).toBe('a b\nc\nd');
    // every unit knows the page character it came from
    expect(p.map).toHaveLength(p.text.length);
    expect(p.map[0]).toBe(0);
    expect('a  \t b\r\n\r\nc \n d'[p.map[p.text.indexOf('c')]]).toBe('c');
  });

  it('spells out ligatures, keeping their place', () => {
    const src = 'ﬁnal oﬃce';
    const p = prepareText(src);
    expect(p.text).toBe('final office');
    expect(p.map[0]).toBe(0);
    expect(p.map[1]).toBe(0);
    expect(src[p.map[p.text.indexOf('n')]]).toBe('n');
  });

  it('reads a soft hyphen at a line end as a hyphen, else drops it', () => {
    expect(prepareText('exam­\r\nple').text).toBe('exam-\nple');
    expect(prepareText('exam­ple').text).toBe('example');
    // PDFium's own mark for a line-end hyphen
    expect(prepareText('exam\u0002ple').text).toBe('example');
  });

  it('makes every dash a hyphen and drops zero-width characters', () => {
    expect(prepareText('a–b—c−d').text).toBe('a-b-c-d');
    expect(prepareText('ab​c﻿d').text).toBe('abcd');
  });

  it('puts a separate accent back on its letter', () => {
    const p = prepareText('café ok');
    expect(p.text).toBe('café ok');
    expect(p.map[3]).toBe(3);
  });

  it('can take accents off', () => {
    expect(prepareText('Crème brûlée', true).text).toBe('Creme brulee');
  });

  it('drops spaces at the start and end', () => {
    expect(prepareText('  \r\n hello \n').text).toBe('hello');
  });

  it('keeps a character outside the BMP whole', () => {
    const p = prepareText('a😀b');
    expect(p.text).toBe('a😀b');
    expect(p.map).toEqual([0, 1, 1, 3]);
  });
});

describe('words and phrases', () => {
  const text =
    'John Smith signed. JOHN SMITH and johnsmith and Johnny Smithers.\r\nJohn\r\nSmith again.';

  it('finds a phrase in any case by default', () => {
    expect(found(text, { terms: ['john smith'] })).toEqual([
      'John Smith',
      'JOHN SMITH',
      'John\r\nSmith',
    ]);
  });

  it('can be case sensitive', () => {
    expect(found(text, { terms: ['John Smith'], caseSensitive: true })).toEqual(
      ['John Smith', 'John\r\nSmith']
    );
  });

  it('finds parts of words unless whole words only', () => {
    expect(found('Smithers, Smith, blacksmith', { terms: ['smith'] })).toEqual([
      'Smith',
      'Smith',
      'smith',
    ]);
    expect(
      found('Smithers, Smith, blacksmith', {
        terms: ['smith'],
        wholeWords: true,
      })
    ).toEqual(['Smith']);
  });

  it('whole words: a term ending in a symbol still counts', () => {
    expect(
      found('pay $100 now, $1000 later', { terms: ['$100'], wholeWords: true })
    ).toEqual(['$100']);
    expect(
      found('(b)(6) and (b)(6)x', { terms: ['(b)(6)'], wholeWords: true })
    ).toEqual(['(b)(6)', '(b)(6)']);
  });

  it('finds a word hyphenated at a line end', () => {
    expect(found('An exam-\r\nple here', { terms: ['example'] })).toEqual([
      'exam-\r\nple',
    ]);
    // PDFium's way: the hyphen's text left out, no line break
    expect(found('An exam\u0002ple here', { terms: ['example'] })).toEqual([
      'exam\u0002ple',
    ]);
    // a hyphenated term broken after its hyphen
    expect(found('a well-\r\nknown fact', { terms: ['well-known'] })).toEqual([
      'well-\r\nknown',
    ]);
  });

  it('a hyphenated term also finds it broken by PDFium', () => {
    expect(found('a well\u0002known fact', { terms: ['well-known'] })).toEqual([
      'well\u0002known',
    ]);
  });

  it('does not join words across a plain line break', () => {
    expect(found('exam\r\nple', { terms: ['example'] })).toEqual([]);
  });

  it('finds through ligatures and returns the page characters', () => {
    const src = 'The ﬁnal oﬃce';
    const hits = findAll(src, { terms: ['final', 'office'] });
    expect(hits.map((h) => src.slice(h.start, h.end))).toEqual([
      'ﬁnal',
      'oﬃce',
    ]);
  });

  it('typed with a ligature finds the plain letters', () => {
    expect(found('final', { terms: ['ﬁnal'] })).toEqual(['final']);
  });

  it('accents: matched as typed, or ignored when asked', () => {
    const src = 'Café and cafe and CAFÉ';
    expect(found(src, { terms: ['café'] })).toEqual(['Café', 'CAFÉ']);
    expect(found(src, { terms: ['café'], ignoreAccents: true })).toEqual([
      'Café',
      'cafe',
      'CAFÉ',
    ]);
    expect(found(src, { terms: ['cafe'], ignoreAccents: true })).toHaveLength(
      3
    );
    // an accent drawn separately still matches the composed letter
    expect(found('café', { terms: ['café'] })).toEqual(['café']);
  });

  it('finds every term of a list, overlapping ones too, each range once', () => {
    const src = 'Acme Corp and Acme and Corp';
    const hits = findAll(src, { terms: ['Acme Corp', 'Acme', 'Corp', 'acme'] });
    expect(hits.map((h) => [src.slice(h.start, h.end), h.by])).toEqual([
      ['Acme Corp', 'Acme Corp'],
      ['Acme', 'Acme'],
      ['Corp', 'Corp'],
      ['Acme', 'Acme'],
      ['Corp', 'Corp'],
    ]);
  });

  it('treats regex characters in a term as plain text', () => {
    expect(
      found('a.c abc a*c (x) [y] a+b', {
        terms: ['a.c', 'a*c', '(x)', '[y]', 'a+b'],
      })
    ).toEqual(['a.c', 'a*c', '(x)', '[y]', 'a+b']);
  });

  it('a term with extra spaces matches single spaces', () => {
    expect(found('John Smith', { terms: ['  John    Smith '] })).toEqual([
      'John Smith',
    ]);
  });

  it('termSource lets breaks and hyphens through', () => {
    const re = new RegExp(termSource('ab cd'), 'u');
    expect(re.test('ab\ncd')).toBe(true);
    expect(re.test('a-\nb cd')).toBe(true);
  });
});

describe('cleanTerms and parseWordList', () => {
  it('drops blanks and repeats', () => {
    expect(cleanTerms([' a ', '', 'a', 'b  c', '\t'])).toEqual(['a', 'b c']);
  });

  it('reads one per line, or comma/semicolon/tab separated, quotes off', () => {
    expect(parseWordList('﻿alpha\r\nbeta\n\ngamma delta\n')).toEqual([
      'alpha',
      'beta',
      'gamma delta',
    ]);
    expect(parseWordList('"Smith, John";Acme\tFoo')).toEqual([
      'Smith, John',
      'Acme',
      'Foo',
    ]);
    expect(parseWordList('"say ""hi"""')).toEqual(['say "hi"']);
  });
});

describe('phone numbers', () => {
  const yes = [
    '(555) 234-5678',
    '555-234-5678',
    '555.234.5678',
    '555 234 5678',
    '+1 555 234 5678',
    '+1-555-234-5678',
    '1-555-234-5678',
    '+15552345678',
    '(555) 234-5678 ext. 123',
    '+44 20 7946 0958',
    '+44 (0)20 7946 0958',
    '+91 98765 43210',
    '+33 1 23 45 67 89',
    '+49 30 1234567',
    '+919876543210',
    '020 7946 0958',
    '07700 900123',
    '01 23 45 67 89',
    '(030) 1234567',
    '202/555-0160',
  ];
  for (const n of yes)
    it(`finds ${n}`, () => {
      expect(pattern(`Call ${n} today.`, 'phone')).toEqual([n]);
    });

  const no = [
    '555-1234',
    '5552345678',
    '(155) 234-5678',
    '555-034-5678',
    '123-45-6789',
    '078-05-1120',
    '078-05-1120 77',
    '000-12-3456',
    '2024-01-31',
    '4111 1111 1111 1111',
    'ISBN 978-3-16-148410-0',
    '+12',
    'v1.2.3',
    '0 12 34',
    '12345',
  ];
  for (const n of no)
    it(`does not find ${n}`, () => {
      expect(pattern(`Ref ${n} end`, 'phone')).toEqual([]);
    });

  it('finds two numbers in a row as two', () => {
    expect(pattern('555-234-5678, 555-876-5432', 'phone')).toEqual([
      '555-234-5678',
      '555-876-5432',
    ]);
  });

  it('finds a number split over two lines', () => {
    expect(pattern('Tel (555)\r\n234-5678', 'phone')).toEqual([
      '(555)\r\n234-5678',
    ]);
  });
});

describe('credit card numbers', () => {
  it('Luhn', () => {
    expect(luhn('4111111111111111')).toBe(true);
    expect(luhn('4111111111111112')).toBe(false);
    expect(luhn('79927398713')).toBe(true);
    expect(luhn('12a4')).toBe(false);
  });

  const yes = [
    '4111 1111 1111 1111',
    '4111-1111-1111-1111',
    '4111111111111111',
    '5500 0000 0000 0004',
    '2223 0000 4841 0010',
    '3782 822463 10005',
    '3714 496353 98431',
    '6011 1111 1111 1117',
    '3530 1113 3330 0000',
    '30569309025904',
    '4222222222222',
    '6011000990139420007',
  ];
  for (const n of yes)
    it(`finds ${n}`, () => {
      expect(pattern(`Card: ${n}.`, 'card')).toEqual([n]);
    });

  const no = [
    '4111 1111 1111 1112',
    '1234 5678 9012 3456',
    '0000 0000 0000 0000',
    '7111 1111 1111 1111',
    '4111 1111-1111 1111',
    '41 1111 1111 1111 11',
    '411111111111',
    '12345678901234567890123',
    'phone 555-234-5678',
  ];
  for (const n of no)
    it(`does not find ${n}`, () => {
      expect(pattern(`Card: ${n}.`, 'card')).toEqual([]);
    });
});

describe('social security numbers', () => {
  const yes = ['123-45-6789', '123 45 6789', '078-05-1120'];
  for (const n of yes)
    it(`finds ${n}`, () => {
      expect(pattern(`SSN ${n} on file`, 'ssn')).toEqual([n]);
    });

  it('finds nine digits only when named', () => {
    expect(pattern('SSN: 123456789', 'ssn')).toEqual(['123456789']);
    expect(pattern('Social Security Number 123456789.', 'ssn')).toEqual([
      '123456789',
    ]);
    expect(pattern('Order 123456789', 'ssn')).toEqual([]);
  });

  const no = [
    '000-12-3456',
    '666-12-3456',
    '900-12-3456',
    '123-00-4567',
    '123-45-0000',
    '123-45 6789',
    '1234-56-7890',
    '123-45-67890',
    '555-234-5678',
  ];
  for (const n of no)
    it(`does not find ${n}`, () => {
      expect(pattern(`No ${n} here`, 'ssn')).toEqual([]);
    });
});

describe('email addresses', () => {
  const yes = [
    'name@example.com',
    'first.last@sub.example.co.uk',
    'a+tag@x.io',
    'o_brien-2@mail-server.org',
    'jose@exämple.de',
    'MIXED.Case@Example.COM',
  ];
  for (const n of yes)
    it(`finds ${n}`, () => {
      expect(pattern(`Write to ${n}.`, 'email')).toEqual([n]);
    });

  const no = [
    'name@',
    '@example.com',
    'name@localhost',
    'name@example.c',
    'name at example.com',
    'a@b@c.com',
    '.name@example.com',
  ];
  for (const n of no)
    it(`does not find ${n}`, () => {
      expect(pattern(`Write to ${n} soon`, 'email')).toEqual([]);
    });

  it('stops before a sentence’s full stop and finds two', () => {
    expect(pattern('Mail a@b.com, c@d.org.', 'email')).toEqual([
      'a@b.com',
      'c@d.org',
    ]);
  });
});

describe('dates', () => {
  const yes = [
    '2026-03-05',
    '2026/3/5',
    '03/05/2026',
    '3/5/2026',
    '31/12/2026',
    '12-31-26',
    '31.12.2026',
    '05.03.26',
    'March 5, 2026',
    'Mar. 5, 2026',
    'March 5th 2026',
    'Sept 30, 2026',
    '5 March 2026',
    '5th of March, 2026',
    '1er janvier 2026',
    '5. März 2026',
    '5 de marzo de 2026',
    '29 February 2024',
    'March 2026',
    'Février 2026',
    // Month and year, short forms too
    'Jan 2026',
    'Jan. 2026',
    'January, 2026',
    'Sept 2026',
    'Sep 2026',
    'Mar 2026',
    'May 2026',
    'Dec 1999',
    "Jan '26",
    'janvier 2026',
    'Januar 2026',
    'Mai 2026',
    'Juni 2026',
    'März 2026',
    'mars 2026',
    'enero de 2026',
    'gennaio 2026',
    'mei 2026',
    'Okt 2026',
    'déc. 2026',
    '03/2026',
    '12/1999',
    // Other common forms
    '5 Jan 2026',
    'Jan 5th 2026',
    'Jan 5, 2026',
    'January 5th, 2026',
    '2026/01/05',
    '2026.01.05',
    '05.01.2026',
    '1/5/26',
    '05-Jan-2026',
    '5-Jan-26',
    '05/Jan/2026',
    '5 set 2026',
    '5 ago 2026',
    '3 abr 2026',
    '7 mrt 2026',
    '1 gen 2026',
  ];
  for (const n of yes)
    it(`finds ${n}`, () => {
      expect(pattern(`Dated ${n} here`, 'date')).toEqual([n]);
    });

  const no = [
    '2026-13-05',
    '2026-02-30',
    '13/13/2026',
    '2026-02-29',
    '1.2.34',
    '192.168.1.1',
    '10.0.0.1',
    'March 32, 2026',
    '0/5/2026',
    '9999-01-01',
    '12345',
    // Plain years, versions, numbers that aren't dates
    '2026',
    'in 2026',
    'v2.0.2026',
    '1.2026',
    '3/2026',
    '13/2026',
    '00/2026',
    '1/2000',
    '+1 555 201 2026',
    '555-201-2026',
    'Jan 26',
    'Jan 1066',
    'set 2026',
    'out 2026',
    'ago 2026',
    'May 3000',
    'Mar 1500',
    "Mar '2026",
    'Marcus 2026',
    'Decree 2026',
    'Jan-2026',
    '32-Jan-2026',
  ];
  for (const n of no)
    it(`does not find ${n}`, () => {
      expect(pattern(`Ref ${n} end`, 'date')).toEqual([]);
    });

  it('a written date is found once, whole', () => {
    expect(pattern('On Monday, January 5, 2026 at noon', 'date')).toEqual([
      'January 5, 2026',
    ]);
  });

  it('a day, month and year are one date, not a month and year too', () => {
    expect(pattern('Paid 5 Jan 2026 and Jan 2026.', 'date')).toEqual([
      '5 Jan 2026',
      'Jan 2026',
    ]);
  });

  it('a month and year in a sentence', () => {
    expect(
      pattern('Started in Jan 2026, ended Sept. 2026, billed 03/2026.', 'date')
    ).toEqual(['Jan 2026', 'Sept. 2026', '03/2026']);
  });

  it('a date split over lines', () => {
    expect(pattern('until March\r\n5, 2026.', 'date')).toEqual([
      'March\r\n5, 2026',
    ]);
  });
});

describe('several patterns at once', () => {
  it('lists each find in reading order, tagged with its pattern', () => {
    const src =
      'Jane (555) 234-5678, jane@example.com, SSN 123-45-6789, card 4111 1111 1111 1111, born 1990-04-01.';
    const hits = findAll(src, {
      patterns: ['phone', 'card', 'ssn', 'email', 'date'],
    });
    expect(hits.map((h) => [src.slice(h.start, h.end), h.by])).toEqual([
      ['(555) 234-5678', 'pattern:phone'],
      ['jane@example.com', 'pattern:email'],
      ['123-45-6789', 'pattern:ssn'],
      ['4111 1111 1111 1111', 'pattern:card'],
      ['1990-04-01', 'pattern:date'],
    ]);
  });
});

describe('the user’s own expression', () => {
  it('is checked: valid, not empty, not too long', () => {
    expect(checkRegex('').ok).toBe(false);
    const bad = checkRegex('(abc');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.message).toMatch(/isn't a valid pattern/);
    const empty = checkRegex('x*');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.message).toMatch(/empty text/);
    expect(checkRegex('a'.repeat(600)).ok).toBe(false);
    expect(checkRegex('\\D\\D\\D\\d\\d\\d').ok).toBe(true);
  });

  it('takes the older escapes too', () => {
    expect(checkRegex('a\\-b').ok).toBe(true);
  });

  it('finds what it describes (a worked example)', () => {
    expect(
      found('ABC123 123ABC A12345 XYZ999', { regex: '[A-Z]{3}\\d{3}' })
    ).toEqual(['ABC123', 'XYZ999']);
  });

  it('follows case sensitive and whole words', () => {
    expect(found('acct-778 ACCT-779', { regex: 'acct-\\d+' })).toEqual([
      'acct-778',
      'ACCT-779',
    ]);
    expect(
      found('acct-778 ACCT-779', { regex: 'acct-\\d+', caseSensitive: true })
    ).toEqual(['acct-778']);
    expect(found('ab12 x12', { regex: '\\d+', wholeWords: true })).toEqual([]);
  });

  it('sees line breaks as spaces it can match', () => {
    expect(
      found('Account\r\nNo. 42', { regex: 'Account\\sNo\\. \\d+' })
    ).toEqual(['Account\r\nNo. 42']);
  });

  it('marks nested repeats as maybe slow', () => {
    expect(looksSlow('(a+)+')).toBe(true);
    expect(looksSlow('(\\w+\\s?)*$')).toBe(true);
    expect(looksSlow('(.*)*')).toBe(true);
    expect(looksSlow('((ab)+c)*')).toBe(true);
    expect(looksSlow('\\d{3}-\\d{4}')).toBe(false);
    expect(looksSlow('(ab|cd)+')).toBe(false);
    expect(looksSlow('[(a+)+]')).toBe(false);
    expect(looksSlow('\\(a+\\)+')).toBe(false);
    const c = checkRegex('(a+)+b');
    expect(c.ok && c.slow).toBe(true);
  });

  it('compileSpec says when there is nothing to look for', () => {
    const c = compileSpec({ terms: ['  '] });
    expect(c.ok).toBe(false);
    expect(compileSpec({ regex: '(' }).ok).toBe(false);
  });

  it('compileSpec ignores pattern names it does not know, inherited ones too', () => {
    const odd = [
      'constructor',
      'toString',
      '__proto__',
      'nope',
    ] as string[] as PatternId[];
    expect(compileSpec({ patterns: odd }).ok).toBe(false);
    const c = compileSpec({ patterns: [...odd, 'email'] });
    expect(c.ok && c.compiled.patterns).toEqual(['email']);
  });
});

describe('partOf (marking part of each find)', () => {
  const src = 'Card 4111 1111 1111 1234 end';
  const hit = { start: 5, end: 24 };
  it('marks the first n letters and digits', () => {
    const p = partOf(src, hit, { count: 12, from: 'start' });
    expect(src.slice(p.start, p.end)).toBe('4111 1111 1111');
  });
  it('or the last n', () => {
    const p = partOf(src, hit, { count: 4, from: 'end' });
    expect(src.slice(p.start, p.end)).toBe('1234');
  });
  it('the whole find when it has no more than n', () => {
    expect(partOf(src, hit, { count: 99, from: 'end' })).toEqual(hit);
    expect(partOf(src, hit, { count: 0, from: 'end' })).toEqual(hit);
  });
});

describe('rectsFor', () => {
  // "ab cd" on one line, "ef" on the next; the line break has no box
  const boxes = [
    { x: 10, y: 100, w: 5, h: 10 },
    { x: 15, y: 100, w: 5, h: 10 },
    { x: 20, y: 100, w: 3, h: 10 },
    { x: 23, y: 100, w: 5, h: 10 },
    { x: 28, y: 100, w: 5, h: 10 },
    { x: 0, y: 0, w: 0, h: 0 },
    { x: 0, y: 0, w: 0, h: 0 },
    { x: 10, y: 114, w: 5, h: 10 },
    { x: 15, y: 114, w: 5, h: 10 },
  ];
  it('one box per line, the line breaks left out', () => {
    const r = rectsFor(boxes, 0, 9)!;
    expect(r.rects).toEqual([
      { origin: { x: 10, y: 100 }, size: { width: 23, height: 10 } },
      { origin: { x: 10, y: 114 }, size: { width: 10, height: 10 } },
    ]);
    expect(r.rect).toEqual({
      origin: { x: 10, y: 100 },
      size: { width: 23, height: 24 },
    });
  });
  it('exactly the characters asked for', () => {
    const r = rectsFor(boxes, 3, 5)!;
    expect(r.rects).toEqual([
      { origin: { x: 23, y: 100 }, size: { width: 10, height: 10 } },
    ]);
  });
  it('a big gap on a line (another column) is another box', () => {
    const far = [boxes[0], { x: 200, y: 100, w: 5, h: 10 }];
    expect(rectsFor(far, 0, 2)!.rects).toHaveLength(2);
  });
  it('null when nothing is drawn', () => {
    expect(rectsFor(boxes, 5, 7)).toBeNull();
  });
});

describe('snippet', () => {
  it('gives the find with what is around it', () => {
    const src = 'The quick brown fox jumps over the lazy dog and runs far away';
    const at = src.indexOf('jumps');
    const [b, m, a] = snippet(src, at, at + 5, 12);
    expect(m).toBe('jumps');
    expect(b.endsWith('fox ')).toBe(true);
    expect(a.startsWith(' over')).toBe(true);
  });

  it('joins a word PDFium split at a hidden line-end hyphen', () => {
    const src = 'signed the confiden\u0002tial agreement';
    const at = src.indexOf('confiden');
    expect(snippet(src, at, at + 13)[1]).toBe('confidential');
  });
});

describe('PageFinder', () => {
  it('searches here without a worker', async () => {
    const c = compileSpec({ terms: ['x'] });
    if (!c.ok) throw new Error();
    const f = new PageFinder(c.compiled, 1000, () => null);
    expect((await f.find('a x b x', 0)).hits).toHaveLength(2);
    expect(f.mode).toBe('here');
    f.dispose();
  });

  it('stops a page that takes too long', async () => {
    const c = compileSpec({ terms: ['x'] });
    if (!c.ok) throw new Error();
    let terminated = false;
    const silent: WorkerLike = {
      postMessage() {},
      terminate() {
        terminated = true;
      },
      onmessage: null,
      onerror: null,
    };
    const f = new PageFinder(c.compiled, 30, () => silent);
    await expect(f.find('x', 6)).rejects.toBeInstanceOf(TooSlow);
    expect(terminated).toBe(true);
  });

  it('a catastrophic expression still finishes on ordinary text (worker or not)', () => {
    // (the timeout is the guard for the bad cases; this one has no near miss)
    const c = compileSpec({ regex: '(a+)+b' });
    if (!c.ok) throw new Error();
    expect(findInText('xx aab yy', c.compiled)).toHaveLength(1);
  });
});

/** A fake engine: one page of glyphs with PDFium's gaps for line breaks */
function fakeEngine(lines: string[]) {
  const glyphs: any[] = [];
  let text = '';
  lines.forEach((line, li) => {
    if (li) {
      // "\r\n": gaps in the glyph list, there in the text
      glyphs.length += 2;
      text += '\r\n';
    }
    [...line].forEach((c, k) => {
      glyphs.push({
        origin: { x: 10 + k * 6, y: 100 + li * 20 },
        size: { width: 6, height: 16 },
        tightOrigin: { x: 11 + k * 6, y: 103 + li * 20 },
        tightSize: { width: 4, height: 10 },
      });
      text += c;
    });
  });
  return {
    getPageGlyphs: () => ({ toPromise: async () => glyphs }),
    getTextSlices: (
      _d: unknown,
      slices: { charIndex: number; charCount: number }[]
    ) => ({
      // (the whole text one character short, as PDFium's is with a hyphen)
      toPromise: async () =>
        slices.length === 1 && slices[0].charCount > 1
          ? [text.slice(1)]
          : slices.map((s) => text.substr(s.charIndex, s.charCount)),
    }),
  };
}

describe('readPageText and searchDocument', () => {
  it('reads a character a time when the text and glyphs disagree', async () => {
    const engine = fakeEngine(['Call Bob', 'today']);
    const pt = await readPageText(engine, { pages: [{ index: 0 }] }, 0);
    expect(pt.text).toBe('Call Bob\r\ntoday');
    expect(pt.boxes).toHaveLength(pt.text.length);
    // the letters' width, the line's height
    expect(pt.boxes[0]).toEqual({ x: 11, y: 100, w: 4, h: 16 });
    expect(pt.boxes[8]).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });

  it('finds across a line break with a box per line, and stops when asked', async () => {
    const engine = fakeEngine(['Call Bob', 'Smith today']);
    const c = compileSpec({ terms: ['bob smith'] });
    if (!c.ok) throw new Error();
    const doc = { pages: [{ index: 0 }, { index: 1 }] };
    const res = await searchDocument({
      engine,
      doc,
      compiled: c.compiled,
      finder: new PageFinder(c.compiled, 1000, () => null),
    });
    expect(res.found).toHaveLength(2);
    expect(res.found[0].rects).toHaveLength(2);
    expect(res.found[0].text).toBe('Bob Smith');
    let pages = 0;
    const stopped = await searchDocument({
      engine,
      doc,
      compiled: c.compiled,
      finder: new PageFinder(c.compiled, 1000, () => null),
      onPage: () => pages++,
      stop: () => pages >= 1,
    });
    expect(stopped.stopped).toBe(true);
    expect(stopped.found).toHaveLength(1);
  });

  it('lists pages without text', async () => {
    const engine = fakeEngine([]);
    const c = compileSpec({ patterns: ['email'] });
    if (!c.ok) throw new Error();
    const res = await searchDocument({
      engine,
      doc: { pages: [{ index: 0 }] },
      compiled: c.compiled,
      finder: new PageFinder(c.compiled, 1000, () => null),
    });
    expect(res.textless).toEqual([0]);
  });

  it('lists pages with only a little text, for the scans among them (#116)', async () => {
    const c = compileSpec({ terms: ['bob'] });
    if (!c.ok) throw new Error();
    const little = await searchDocument({
      engine: fakeEngine(['ACME-0001234']),
      doc: { pages: [{ index: 0 }] },
      compiled: c.compiled,
      finder: new PageFinder(c.compiled, 1000, () => null),
    });
    expect(little.littleText).toEqual([{ index: 0, text: 'ACME-0001234' }]);
    expect(little.textless).toEqual([]);
    const typed = await searchDocument({
      engine: fakeEngine(['Bob '.repeat(80)]),
      doc: { pages: [{ index: 0 }] },
      compiled: c.compiled,
      finder: new PageFinder(c.compiled, 1000, () => null),
    });
    expect(typed.littleText).toEqual([]);
  });
});

/* -- review fixes -------------------------------------------------- */

const R = (x: number, y: number, w: number, h: number) => ({
  origin: { x, y },
  size: { width: w, height: h },
});

describe('coveredBy (is a find under marks already?)', () => {
  it('needs every bit of every line covered', () => {
    // a mark over half of it isn't enough, nor over most of it
    expect(coveredBy([R(10, 100, 60, 16)], [R(10, 100, 25, 16)])).toBe(false);
    expect(coveredBy([R(10, 100, 60, 16)], [R(10, 100, 55, 16)])).toBe(false);
    expect(coveredBy([R(10, 100, 60, 16)], [R(9, 99, 62, 18)])).toBe(true);
  });

  it('pieces that meet cover it together', () => {
    const find = [R(10, 100, 60, 16)];
    expect(coveredBy(find, [R(10, 100, 30, 16), R(40, 100, 30, 16)])).toBe(
      true
    );
    expect(coveredBy(find, [R(10, 100, 28, 16), R(42, 100, 28, 16)])).toBe(
      false
    );
  });

  it('a find on two lines needs both: one line marked, or a mark on another line, is not it', () => {
    const find = [R(60, 100, 40, 16), R(10, 120, 30, 16)];
    expect(coveredBy(find, [R(0, 100, 200, 16)])).toBe(false);
    // a mark one line down, over where the first line would be
    expect(coveredBy([R(60, 100, 40, 16)], [R(60, 120, 40, 16)])).toBe(false);
    expect(coveredBy(find, [R(0, 100, 200, 16), R(0, 120, 50, 16)])).toBe(true);
  });

  it('a whole-page area covers anything on it', () => {
    expect(
      coveredBy([R(60, 100, 40, 16), R(10, 120, 30, 16)], [R(0, 0, 612, 792)])
    ).toBe(true);
  });

  it('nothing to cover is not covered', () => {
    expect(coveredBy([], [R(0, 0, 612, 792)])).toBe(false);
  });
});

describe('quotes (straight and curly find each other)', () => {
  it('a curly apostrophe finds a straight one and the other way round', () => {
    expect(found('Mr O’Brien called', { terms: ["O'Brien"] })).toEqual([
      'O’Brien',
    ]);
    expect(found("Mr O'Brien called", { terms: ['O’Brien'] })).toEqual([
      "O'Brien",
    ]);
    expect(found('it is ‘quoted’ here', { terms: ["'quoted'"] })).toEqual([
      '‘quoted’',
    ]);
  });

  it('curly double quotes find straight ones', () => {
    expect(found('the “Client” agrees', { terms: ['"Client"'] })).toEqual([
      '“Client”',
    ]);
    expect(found('the "Client" agrees', { terms: ['“Client”'] })).toEqual([
      '"Client"',
    ]);
  });

  it('keeps every character mapped', () => {
    const p = prepareText('O’B');
    expect(p.text).toBe("O'B");
    expect(p.map).toEqual([0, 1, 2]);
  });
});

describe('patterns broken at a line end', () => {
  it('a card number wrapped after a group, with or without its hyphen', () => {
    expect(pattern('Card 4111 1111\r\n1111 1111 on file', 'card')).toEqual([
      '4111 1111\r\n1111 1111',
    ]);
    expect(pattern('Card 4111-1111-\r\n1111-1111 on file', 'card')).toEqual([
      '4111-1111-\r\n1111-1111',
    ]);
    expect(pattern('Card 41111111\r\n11111111 on file', 'card')).toEqual([
      '41111111\r\n11111111',
    ]);
    // still Luhn-checked and grouped as before
    expect(pattern('Card 4111 1111\r\n1111 1112 on file', 'card')).toEqual([]);
    expect(pattern('Card 4111 1111\r\n1111-1111 on file', 'card')).toEqual([]);
  });

  it('a social security number wrapped', () => {
    expect(pattern('SSN 123-45-\r\n6789 on file', 'ssn')).toEqual([
      '123-45-\r\n6789',
    ]);
    expect(pattern('SSN 123\r\n45 6789 on file', 'ssn')).toEqual([
      '123\r\n45 6789',
    ]);
    expect(pattern('SSN 123-45\r\n6789 on file', 'ssn')).toEqual([
      '123-45\r\n6789',
    ]);
    expect(pattern('SSN 123-45 6789 on file', 'ssn')).toEqual([]);
  });

  it('an email address wrapped after the @ or a dot', () => {
    expect(pattern('Mail jane.doe@\r\nexample.com today', 'email')).toEqual([
      'jane.doe@\r\nexample.com',
    ]);
    expect(pattern('Mail jane.\r\ndoe@example.com today', 'email')).toEqual([
      'jane.\r\ndoe@example.com',
    ]);
    expect(pattern('Mail jane@example.\r\ncom today', 'email')).toEqual([
      'jane@example.\r\ncom',
    ]);
  });

  it('a sentence ending in an address is not run on into the next line', () => {
    expect(pattern('Mail jane@example.com.\r\nThe end', 'email')).toEqual([
      'jane@example.com',
    ]);
  });
});

describe('findPage (a page with too many finds)', () => {
  it('says the page had more than were given', () => {
    const c = compileSpec({ terms: ['x'] });
    if (!c.ok) throw new Error();
    const many = findPage('x '.repeat(PAGE_LIMIT + 10), c.compiled);
    expect(many.hits).toHaveLength(PAGE_LIMIT);
    expect(many.capped).toBe(true);
    const few = findPage('x '.repeat(PAGE_LIMIT), c.compiled);
    expect(few.hits).toHaveLength(PAGE_LIMIT);
    expect(few.capped).toBe(false);
  });
});

describe('PageFinder without a worker', () => {
  const silent = (): WorkerLike & { fail(): void; answer(): void } => {
    const w: any = {
      sent: [] as any[],
      postMessage(m: any) {
        w.sent.push(m);
      },
      terminate() {},
      onmessage: null,
      onerror: null,
      fail() {
        w.onerror?.({ message: 'could not load' });
      },
      answer() {
        for (const m of w.sent.filter((x: any) => x.type === 'page'))
          w.onmessage?.({ data: { id: m.id, hits: [], capped: false } });
      },
    };
    return w;
  };

  it('a custom pattern is never searched on this thread', async () => {
    const c = compileSpec({ regex: 'J\\w+' });
    if (!c.ok) throw new Error();
    const f = new PageFinder(c.compiled, 1000, () => null);
    await expect(f.find('John', 0)).rejects.toBeInstanceOf(NoWorker);
  });

  it('a worker that fails to start: words are searched here, a custom pattern is not', async () => {
    const words = compileSpec({ terms: ['john'] });
    const regex = compileSpec({ regex: 'J\\w+' });
    if (!words.ok || !regex.ok) throw new Error();
    const w1 = silent();
    const f1 = new PageFinder(words.compiled, 1000, () => w1);
    const p1 = f1.find('John', 0);
    w1.fail();
    expect((await p1).hits).toHaveLength(1);
    expect(f1.mode).toBe('here');
    const w2 = silent();
    const f2 = new PageFinder(regex.compiled, 1000, () => w2);
    const p2 = f2.find('John', 0);
    w2.fail();
    await expect(p2).rejects.toBeInstanceOf(NoWorker);
  });

  it('a worker that has answered and then fails stops the search', async () => {
    const c = compileSpec({ terms: ['john'] });
    if (!c.ok) throw new Error();
    const w = silent();
    const f = new PageFinder(c.compiled, 1000, () => w);
    const p1 = f.find('John', 0);
    w.answer();
    await p1;
    expect(f.mode).toBe('worker');
    const p2 = f.find('John', 1);
    w.fail();
    await expect(p2).rejects.not.toBeInstanceOf(NoWorker);
  });
});

/** A page whose characters are code points (PDFium's: one glyph, one
 *  character index, two UTF-16 units outside the BMP) */
function codePointEngine(text: string) {
  const cps = [...text];
  const glyphs = cps.map((_, k) => ({
    origin: { x: 10 + k * 6, y: 100 },
    size: { width: 6, height: 16 },
  }));
  return {
    getPageGlyphs: () => ({ toPromise: async () => glyphs }),
    getTextSlices: (
      _d: unknown,
      slices: { charIndex: number; charCount: number }[]
    ) => ({
      toPromise: async () =>
        slices.map((s) =>
          cps.slice(s.charIndex, s.charIndex + s.charCount).join('')
        ),
    }),
  };
}

describe('characters outside the BMP (emoji, math letters)', () => {
  it('keep the text and the boxes in line', async () => {
    const engine = codePointEngine('𝑥😀 John Smith');
    const pt = await readPageText(engine, { pages: [{ index: 0 }] }, 0);
    expect(pt.text).toBe('𝑥😀 John Smith');
    expect(pt.boxes).toHaveLength(pt.text.length);
    // J is the fourth glyph
    expect(pt.boxes[pt.text.indexOf('J')].x).toBe(10 + 3 * 6);
  });

  it('a find after them is marked exactly', async () => {
    const engine = codePointEngine('𝑥 = 2 😀 John Smith 𝑦');
    const c = compileSpec({ terms: ['john smith'] });
    if (!c.ok) throw new Error();
    const res = await searchDocument({
      engine,
      doc: { pages: [{ index: 0 }] },
      compiled: c.compiled,
      finder: new PageFinder(c.compiled, 1000, () => null),
    });
    expect(res.found.map((f) => f.text)).toEqual(['John Smith']);
    const k = [...'𝑥 = 2 😀 '].length;
    expect(res.found[0].rect).toEqual(R(10 + k * 6, 100, 10 * 6, 16));
  });
});
