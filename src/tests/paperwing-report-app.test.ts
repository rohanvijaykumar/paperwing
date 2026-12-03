// Report a problem, in the app: recent errors without paths, the "Report on
// GitHub instead" link, My reports' status, drafts, the recorder's format
// and the markup editor's maths.
import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  createErrorLog,
  describeStatus,
  draftHasText,
  githubIssueUrl,
  osOption,
  scrubError,
  type IssueStatus,
} from '../acro/report/logic';
import { cropOf, rectFrom } from '../acro/report/markup';
import { pickMime } from '../acro/report/recorder';
import type { ReportInput } from '../../relay/src/report';

describe('recent errors', () => {
  it('cuts folders (and the user name in them) out of paths, keeps file names', () => {
    expect(
      scrubError('Could not open C:\\Users\\Jane Doe\\Documents\\tax 2025.pdf')
    ).toBe('Could not open tax 2025.pdf');
    expect(scrubError('ENOENT: /Users/jane/Desktop/a.pdf: no such file')).toBe(
      'ENOENT: a.pdf: no such file'
    );
    expect(scrubError('at file:///C:/Users/jane/AppData/x.js:10')).toBe(
      'at x.js:10'
    );
    expect(scrubError('copy C:\\a\\one.pdf and D:\\b\\two.pdf')).toBe(
      'copy one.pdf and two.pdf'
    );
    expect(scrubError('\\\\server\\share\\jane\\f.pdf failed')).toBe(
      'f.pdf failed'
    );
    expect(scrubError('/home/jane/x/y.pdf')).toBe('y.pdf');
    expect(scrubError('line1\nline2\u0007')).toBe('line1 line2');
    expect(scrubError('app://paperwing/assets/app.js:1:2')).toBe(
      'app://paperwing/assets/app.js:1:2'
    );
    expect(scrubError('x'.repeat(500))).toHaveLength(300);
  });

  it('keeps the last few, in order, with the time; repeats are one entry', () => {
    const log = createErrorLog(3);
    const at = new Date(2026, 11, 2, 14, 5, 9).getTime();
    log.add('one', at);
    log.add('two', at);
    log.add('two', at);
    log.add('three', at);
    log.add('four', at);
    expect(log.recent(5)).toEqual([
      '14:05:09 two',
      '14:05:09 three',
      '14:05:09 four',
    ]);
    expect(log.recent(1)).toEqual(['14:05:09 four']);
  });
});

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  category: 'broken',
  summary: 'Compress turns photos black',
  fields: { happened: 'Black photos.', steps: '1. Compress' },
  details: {
    version: '1.3.2',
    system: 'Windows 11 (10.0.26100), x64',
    install: 'Windows installer',
    theme: 'Dark, English',
    errors: ['14:00:00 boom'],
  },
  credit: { name: 'Jane', email: 'jane@example.com' },
  images: 0,
  ...over,
});

describe('Report on GitHub instead', () => {
  it("fills in the bug form's fields by their ids", () => {
    const { url, clipboard } = githubIssueUrl('o/paperwing', input(), 2);
    const u = new URL(url);
    expect(u.pathname).toBe('/o/paperwing/issues/new');
    const p = u.searchParams;
    expect(p.get('template')).toBe('bug_report.yml');
    expect(p.get('title')).toBe('[Bug] Compress turns photos black');
    expect(p.get('description')).toBe('Black photos.');
    expect(p.get('steps')).toBe('1. Compress');
    expect(p.get('version')).toBe('1.3.2');
    expect(p.get('os')).toBe('Windows 11');
    expect(p.get('install')).toBe('Windows installer');
    expect(p.get('theme')).toBe('Dark');
    expect(p.get('extra')).toContain('The 2 pictures are in the folder');
    expect(p.get('extra')).toContain('14:00:00 boom');
    // (as text too, for a form that asks with lists)
    expect(p.get('extra')).toContain(
      [
        'Operating system: Windows 11',
        'Installed from: Windows installer',
        'Theme: Dark',
      ].join('\n')
    );
    // Credit never goes in the link
    expect(url).not.toContain('jane');
    expect(clipboard).toBeNull();
  });

  it('uses the feature form for suggestions, extras go in the main field', () => {
    const f = new URL(
      githubIssueUrl(
        'o/p',
        input({
          category: 'feature',
          summary: 'Page numbers please',
          fields: {
            problem: 'Numbering',
            idea: 'A tool',
            elsewhere: 'Acrobat',
          },
        }),
        0
      ).url
    ).searchParams;
    expect(f.get('template')).toBe('feature_request.yml');
    expect(f.get('problem')).toBe('Numbering');
    expect(f.get('solution')).toBe('A tool');
    expect(f.get('extra')).toContain('Acrobat');
    expect(f.get('version')).toBeNull();
    const slow = new URL(
      githubIssueUrl(
        'o/p',
        input({
          category: 'slow',
          fields: { happened: 'Slow', size: '300 pages' },
        }),
        0
      ).url
    ).searchParams;
    expect(slow.get('description')).toBe(
      'Slow\n\n**How big is the PDF?** 300 pages'
    );
  });

  it('puts text too long for a link on the clipboard', () => {
    const long = 'a'.repeat(9000);
    const { url, clipboard } = githubIssueUrl(
      'o/p',
      input({ fields: { happened: long } }),
      0
    );
    expect(url.length).toBeLessThan(7600);
    expect(clipboard).toContain(long);
    expect(new URL(url).searchParams.get('description')).toMatch(
      /Paste the report here/
    );
  });

  it("picks the form's operating system", () => {
    expect(osOption('Windows 10 (10.0.19045), x64')).toBe('Windows 10');
    expect(osOption('macOS 15.2, arm64')).toBe('macOS (Apple Silicon)');
    expect(osOption('macOS 14.1, x64')).toBe('macOS (Intel)');
    expect(osOption('linux 6.1, x64')).toBe('Other');
  });
});

describe('My reports', () => {
  const s = (o: Partial<IssueStatus>): IssueStatus => ({
    state: 'closed' as const,
    reason: 'completed',
    milestone: null,
    url: 'u',
    closedAt: null,
    ...o,
  });
  it('says what became of an issue, and whether this version has the fix', () => {
    expect(describeStatus(s({ state: 'open' }), '1.3.2').label).toBe('Open');
    expect(describeStatus(s({ milestone: '1.3.2' }), '1.3.2')).toMatchObject({
      label: 'Fixed in 1.3.2',
      fixedHere: true,
    });
    expect(describeStatus(s({ milestone: 'v1.3.1' }), '1.3.2')).toMatchObject({
      label: 'Fixed in 1.3.1',
      fixedHere: true,
    });
    expect(describeStatus(s({ milestone: '1.4.0' }), '1.3.2')).toMatchObject({
      label: 'Fixed, coming in 1.4.0',
      fixedHere: false,
    });
    expect(describeStatus(s({}), '1.3.2').label).toBe(
      'Fixed (coming in the next update)'
    );
    expect(
      describeStatus(s({ reason: 'not_planned', milestone: '1.3.2' }), '1.3.2')
        .label
    ).toBe('Closed');
    expect(describeStatus(s({ reason: 'duplicate' }), '1.3.2').kind).toBe(
      'closed'
    );
    expect(describeStatus(undefined, '1.3.2').kind).toBe('unknown');
    expect(describeStatus(s({ milestone: 'Backlog' }), '1.3.2').kind).toBe(
      'coming'
    );
  });

  it('compares versions', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.3', '1.3.0')).toBe(0);
    expect(compareVersions('v1.2.4', '1.3.0')).toBe(-1);
  });
});

describe('drafts', () => {
  it('keeps a draft only when something was typed', () => {
    expect(
      draftHasText({
        category: 'broken',
        summary: '  ',
        fields: {},
        savedAt: 0,
      })
    ).toBe(false);
    expect(
      draftHasText({
        category: 'broken',
        summary: '',
        fields: { happened: 'x' },
        savedAt: 0,
      })
    ).toBe(true);
    expect(draftHasText(null)).toBe(false);
  });
});

describe('recording format', () => {
  it('prefers MP4 (H.264), then WebM', () => {
    expect(pickMime((t) => t.startsWith('video/mp4;codecs=avc1'))).toBe(
      'video/mp4;codecs=avc1.42E01F'
    );
    expect(pickMime((t) => t.startsWith('video/webm'))).toBe(
      'video/webm;codecs=vp9'
    );
    expect(pickMime(() => false)).toBe('');
  });
});

describe('markup', () => {
  it('makes rectangles from any two corners; the last crop counts', () => {
    expect(rectFrom({ x: 50, y: 10 }, { x: 10, y: 40 })).toEqual({
      x: 10,
      y: 10,
      w: 40,
      h: 30,
    });
    const r = { x: 0, y: 0, w: 1, h: 1 };
    expect(cropOf([{ tool: 'box', rect: r }])).toBeNull();
    expect(
      cropOf([
        { tool: 'crop', rect: r },
        { tool: 'crop', rect: { ...r, w: 9 } },
        { tool: 'box', rect: r },
      ])
    ).toEqual({ ...r, w: 9 });
  });
});
