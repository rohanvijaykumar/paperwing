/**
 * annotations/: every common annotation type (with and without appearance
 * streams), comment threads, flags and file attachments.
 */
import { PDFLib, SIZES, newDoc, PNG } from '../lib/common.mjs';
import { prose } from '../lib/text.mjs';
import { logo } from '../lib/electron.mjs';
import { N, S, T, addAnnot, fileSpec, xobject } from '../lib/pdfutil.mjs';
import { wrap } from './basic.mjs';

const { StandardFonts } = PDFLib;
const DATE = 'D:20260105093000Z';
const DATE2 = 'D:20260106141500Z';

/** Annotation builders. Each returns a dict for addAnnot; ap=false leaves out /AP */
function kit(d, { ap = true } = {}) {
  const helv = d.context.register(
    d.context.obj({
      Type: 'Font',
      Subtype: 'Type1',
      BaseFont: 'Helvetica',
      Encoding: 'WinAnsiEncoding',
    })
  );
  const helvB = d.context.register(
    d.context.obj({
      Type: 'Font',
      Subtype: 'Type1',
      BaseFont: 'Helvetica-Bold',
      Encoding: 'WinAnsiEncoding',
    })
  );
  const multiply = d.context.obj({
    GS0: d.context.obj({ Type: 'ExtGState', BM: 'Multiply', CA: 1, ca: 1 }),
  });
  const semi = d.context.obj({
    GS0: d.context.obj({ Type: 'ExtGState', CA: 0.6, ca: 0.35 }),
  });
  let nm = 0;
  const base = (sub, rect, o = {}) => ({
    Type: 'Annot',
    Subtype: sub,
    Rect: rect,
    F: o.F ?? 4,
    NM: S(`corpus-${sub.toLowerCase()}-${++nm}`),
    M: S(o.M || DATE),
    CreationDate: S(DATE),
    T: T(o.author || 'Avery Lindqvist'),
    Contents: T(o.contents ?? `${sub} annotation`),
    ...(o.subj ? { Subj: T(o.subj) } : {}),
    ...(o.color ? { C: o.color } : {}),
  });
  const apRef = (rect, ops, res = {}) => {
    const w = rect[2] - rect[0];
    const h = rect[3] - rect[1];
    return { N: xobject(d, [0, 0, w, h], ops, res) };
  };
  const quads = (x, y, w, h) => [x, y + h, x + w, y + h, x, y, x + w, y];
  const col = (c) => c.map((v) => v.toFixed(3)).join(' ');
  return {
    helv,
    markup(sub, x, y, w, h, color, o = {}) {
      const rect = [x - 1, y - 2, x + w + 1, y + h + 2];
      const dict = {
        ...base(sub, rect, { color, ...o }),
        QuadPoints: quads(x, y, w, h),
      };
      if (ap) {
        const W = w + 2;
        const H = h + 4;
        let ops;
        if (sub === 'Highlight')
          ops = `/GS0 gs ${col(color)} rg 1 2 ${w} ${h} re f`;
        else if (sub === 'Underline')
          ops = `${col(color)} RG 1 w 1 2.6 m ${w + 1} 2.6 l S`;
        else if (sub === 'StrikeOut')
          ops = `${col(color)} RG 1 w 1 ${2 + h * 0.42} m ${w + 1} ${2 + h * 0.42} l S`;
        else {
          ops = `${col(color)} RG 0.8 w 1 2 m`;
          for (let xx = 1; xx < w; xx += 3)
            ops += ` ${xx + 1.5} ${xx % 6 < 3 ? 4 : 2} l`;
          ops += ' S';
        }
        dict.AP = apRef(
          [0, 0, W, H],
          ops,
          sub === 'Highlight' ? { ExtGState: multiply } : {}
        );
      }
      return dict;
    },
    note(x, y, o = {}) {
      const rect = [x, y, x + 20, y + 20];
      const dict = {
        ...base('Text', rect, { color: o.color || [1, 0.85, 0.2], ...o }),
        Name: o.icon || 'Comment',
        Open: false,
      };
      if (o.irt) {
        dict.IRT = o.irt;
        dict.RT = 'R';
      }
      if (o.state) {
        dict.State = T(o.state);
        dict.StateModel = T(o.stateModel || 'Review');
      }
      if (ap)
        dict.AP = apRef(
          rect,
          `${col(o.color || [1, 0.85, 0.2])} rg 0.3 0.3 0.3 RG 0.6 w 1 4 18 15 re B 4 4 m 4 0 l 9 4 l f 0 0 0 RG 4 14 m 16 14 l 4 10.5 m 16 10.5 l 4 7 m 12 7 l S`
        );
      return dict;
    },
    popup(parent, rect, open = false) {
      return {
        Type: 'Annot',
        Subtype: 'Popup',
        Rect: rect,
        Parent: parent,
        Open: open,
        F: 28,
      };
    },
    freeText(rect, text, o = {}) {
      const dict = {
        ...base('FreeText', rect, { contents: text, ...o }),
        DA: S(`/Helv ${o.size || 12} Tf ${col(o.textColor || [0, 0, 0.6])} rg`),
        Q: 0,
      };
      let box = rect;
      if (o.callout) {
        dict.IT = 'FreeTextCallout';
        dict.CL = o.callout;
        dict.LE = 'OpenArrow';
        const xs = [rect[0], rect[2], o.callout[0], o.callout[2], o.callout[4]];
        const ys = [rect[1], rect[3], o.callout[1], o.callout[3], o.callout[5]];
        const full = [
          Math.min(...xs) - 6,
          Math.min(...ys) - 6,
          Math.max(...xs),
          Math.max(...ys),
        ];
        dict.Rect = full;
        dict.RD = [
          rect[0] - full[0],
          rect[1] - full[1],
          full[2] - rect[2],
          full[3] - rect[3],
        ];
        box = full;
      }
      if (o.border) dict.BS = d.context.obj({ W: 1, S: 'S' });
      if (ap) {
        const w = rect[2] - rect[0];
        const h = rect[3] - rect[1];
        const ox = rect[0] - box[0];
        const oy = rect[1] - box[1];
        let ops = `1 0 0 1 ${ox} ${oy} cm `;
        if (o.fill) ops += `${col(o.fill)} rg 0 0 ${w} ${h} re f `;
        if (o.border) ops += `0 0 0 RG 1 w 0.5 0.5 ${w - 1} ${h - 1} re S `;
        ops += `BT /Helv ${o.size || 12} Tf ${col(o.textColor || [0, 0, 0.6])} rg 4 ${h - (o.size || 12) - 3} Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`;
        if (o.callout) {
          const [x1, y1, x2, y2, x3, y3] = o.callout.map(
            (v, i) => v - (i % 2 ? rect[1] : rect[0])
          );
          const ang = Math.atan2(y1 - y2, x1 - x2);
          ops += ` 0 0 0 RG 1 w ${x3} ${y3} m ${x2} ${y2} l ${x1} ${y1} l S ${x1 + 8 * Math.cos(ang + Math.PI - 0.5)} ${y1 + 8 * Math.sin(ang + Math.PI - 0.5)} m ${x1} ${y1} l ${x1 + 8 * Math.cos(ang + Math.PI + 0.5)} ${y1 + 8 * Math.sin(ang + Math.PI + 0.5)} l S`;
        }
        dict.AP = apRef(box, ops, { Font: { Helv: helv } });
      }
      return dict;
    },
    ink(strokes, color, o = {}) {
      const xs = strokes.flat().filter((_, i) => i % 2 === 0);
      const ys = strokes.flat().filter((_, i) => i % 2 === 1);
      const rect = [
        Math.min(...xs) - 3,
        Math.min(...ys) - 3,
        Math.max(...xs) + 3,
        Math.max(...ys) + 3,
      ];
      const dict = {
        ...base('Ink', rect, { color, ...o }),
        InkList: strokes,
        BS: d.context.obj({ W: 2.5 }),
      };
      if (ap) {
        let ops = `${col(color)} RG 2.5 w 1 J 1 j `;
        for (const s of strokes) {
          ops += `${(s[0] - rect[0]).toFixed(1)} ${(s[1] - rect[1]).toFixed(1)} m `;
          for (let i = 2; i < s.length; i += 2)
            ops += `${(s[i] - rect[0]).toFixed(1)} ${(s[i + 1] - rect[1]).toFixed(1)} l `;
          ops += 'S ';
        }
        dict.AP = apRef(rect, ops);
      }
      return dict;
    },
    shape(sub, rect, color, fill, o = {}) {
      const dict = {
        ...base(sub, rect, { color, ...o }),
        BS: d.context.obj({ W: 2, ...(o.dash ? { S: 'D', D: [4, 2] } : {}) }),
        ...(fill ? { IC: fill } : {}),
      };
      if (ap) {
        const w = rect[2] - rect[0];
        const h = rect[3] - rect[1];
        const paint = fill ? 'B' : 'S';
        const dash = o.dash ? '[4 2] 0 d ' : '';
        let ops = `${dash}${col(color)} RG ${fill ? col(fill) + ' rg ' : ''}2 w `;
        if (sub === 'Square') ops += `1 1 ${w - 2} ${h - 2} re ${paint}`;
        else {
          const k = 0.5523;
          const rx = (w - 2) / 2;
          const ry = (h - 2) / 2;
          const cx = w / 2;
          const cy = h / 2;
          ops += `${cx + rx} ${cy} m ${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry} c ${cx - rx * k} ${cy + ry} ${cx - rx} ${cy + ry * k} ${cx - rx} ${cy} c ${cx - rx} ${cy - ry * k} ${cx - rx * k} ${cy - ry} ${cx} ${cy - ry} c ${cx + rx * k} ${cy - ry} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy} c ${paint}`;
        }
        dict.AP = apRef(rect, ops, fill ? {} : {});
      }
      return dict;
    },
    line(x1, y1, x2, y2, color, o = {}) {
      const rect = [
        Math.min(x1, x2) - 8,
        Math.min(y1, y2) - 8,
        Math.max(x1, x2) + 8,
        Math.max(y1, y2) + 8,
      ];
      const dict = {
        ...base('Line', rect, { color, ...o }),
        L: [x1, y1, x2, y2],
        LE: o.le || ['None', 'OpenArrow'],
        BS: d.context.obj({ W: 2 }),
      };
      if (ap) {
        const ox = rect[0];
        const oy = rect[1];
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const a1 = ang + Math.PI - 0.45;
        const a2 = ang + Math.PI + 0.45;
        const ex = x2 - ox;
        const ey = y2 - oy;
        let ops = `${col(color)} RG 2 w ${x1 - ox} ${y1 - oy} m ${ex} ${ey} l S`;
        if ((o.le || ['None', 'OpenArrow'])[1] !== 'None')
          ops += ` ${ex + 10 * Math.cos(a1)} ${ey + 10 * Math.sin(a1)} m ${ex} ${ey} l ${ex + 10 * Math.cos(a2)} ${ey + 10 * Math.sin(a2)} l S`;
        dict.AP = apRef(rect, ops);
      }
      return dict;
    },
    poly(sub, pts, color, fill, o = {}) {
      const xs = pts.filter((_, i) => i % 2 === 0);
      const ys = pts.filter((_, i) => i % 2 === 1);
      const rect = [
        Math.min(...xs) - 3,
        Math.min(...ys) - 3,
        Math.max(...xs) + 3,
        Math.max(...ys) + 3,
      ];
      const dict = {
        ...base(sub, rect, { color, ...o }),
        Vertices: pts,
        BS: d.context.obj({ W: 2 }),
        ...(fill ? { IC: fill } : {}),
      };
      if (ap) {
        let ops = `${col(color)} RG ${fill ? col(fill) + ' rg ' : ''}2 w ${pts[0] - rect[0]} ${pts[1] - rect[1]} m`;
        for (let i = 2; i < pts.length; i += 2)
          ops += ` ${pts[i] - rect[0]} ${pts[i + 1] - rect[1]} l`;
        ops += sub === 'Polygon' ? (fill ? ' b' : ' s') : ' S';
        dict.AP = apRef(rect, ops);
      }
      return dict;
    },
    stamp(rect, name, label, color, o = {}) {
      const dict = {
        ...base('Stamp', rect, { color, contents: label, ...o }),
        Name: name,
      };
      if (ap || o.image) {
        const w = rect[2] - rect[0];
        const h = rect[3] - rect[1];
        if (o.image) {
          dict.AP = {
            N: xobject(d, [0, 0, w, h], `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`, {
              XObject: { Im0: o.image },
            }),
          };
        } else {
          const fs = Math.min(h * 0.42, (w * 0.84) / (label.length * 0.68));
          const ops = `/GS0 gs ${col(color)} RG ${col(color)} rg 3 w 4 4 ${w - 8} ${h - 8} re S BT /HB ${fs.toFixed(1)} Tf ${col(color)} rg ${w * 0.08} ${(h - fs * 0.7) / 2} Td (${label}) Tj ET`;
          dict.AP = {
            N: xobject(d, [0, 0, w, h], ops, {
              Font: { HB: helvB },
              ExtGState: semi,
            }),
          };
        }
      }
      return dict;
    },
    caret(x, y, color, o = {}) {
      const rect = [x - 6, y - 2, x + 6, y + 12];
      const dict = { ...base('Caret', rect, { color, ...o }), Sy: 'None' };
      if (ap)
        dict.AP = apRef(rect, `${col(color)} rg 0 0 m 6 14 l 12 0 l 6 4 l f`);
      return dict;
    },
    attachment(x, y, spec, o = {}) {
      const rect = [x, y, x + 16, y + 22];
      const dict = {
        ...base('FileAttachment', rect, { color: [0.2, 0.4, 0.9], ...o }),
        FS: spec,
        Name: o.icon || 'PushPin',
      };
      if (ap)
        dict.AP = apRef(
          rect,
          `0.2 0.4 0.9 RG 1.5 w 8 2 m 8 12 l S 0.9 0.2 0.2 rg 4 13 8 8 re f`
        );
      return dict;
    },
    redact(x, y, w, h, o = {}) {
      const dict = {
        ...base('Redact', [x, y, x + w, y + h], {
          color: [1, 0, 0],
          contents: 'Marked for redaction',
          ...o,
        }),
        QuadPoints: quads(x, y, w, h),
        IC: [0, 0, 0],
        OverlayText: T(o.overlay || 'REDACTED'),
        DA: S('/Helv 9 Tf 1 1 1 rg'),
      };
      // Unapplied redaction marks show as a red outline (like Acrobat)
      if (ap)
        dict.AP = apRef(
          [x, y, x + w, y + h],
          `1 0 0 RG 1.2 w 0.6 0.6 ${w - 1.2} ${h - 1.2} re S`
        );
      return dict;
    },
    multiHighlight(boxes, color, o = {}) {
      const rect = [
        Math.min(...boxes.map((b) => b[0])) - 1,
        Math.min(...boxes.map((b) => b[1])) - 2,
        Math.max(...boxes.map((b) => b[0] + b[2])) + 1,
        Math.max(...boxes.map((b) => b[1] + b[3])) + 2,
      ];
      const dict = {
        ...base('Highlight', rect, { color, ...o }),
        QuadPoints: boxes.flatMap((b) => quads(...b)),
      };
      if (ap)
        dict.AP = apRef(
          rect,
          `/GS0 gs ${col(color)} rg ` +
            boxes
              .map(
                (b) =>
                  `${b[0] - rect[0]} ${b[1] - rect[1]} ${b[2]} ${b[3]} re f`
              )
              .join(' '),
          { ExtGState: multiply }
        );
      return dict;
    },
  };
}

/** Lines of real text on a page; returns positions to put markup on */
function textBlock(page, font, lines, x, y, size = 12, lead = 18) {
  const out = [];
  lines.forEach((t, i) => {
    page.drawText(t, { x, y: y - i * lead, size, font });
    out.push({
      t,
      x,
      y: y - i * lead,
      size,
      w: font.widthOfTextAtSize(t, size),
    });
  });
  return out;
}

const wordBox = (font, line, word) => {
  const i = line.t.indexOf(word);
  const x = line.x + font.widthOfTextAtSize(line.t.slice(0, i), line.size);
  return [
    x,
    line.y - line.size * 0.22,
    font.widthOfTextAtSize(word, line.size),
    line.size * 1.05,
  ];
};

async function allTypes(c, withAp) {
  const d = await newDoc({
    title: withAp
      ? 'All annotation types'
      : 'Annotations without appearance streams',
  });
  const font = await d.embedFont(StandardFonts.Helvetica);
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  const k = kit(d, { ap: withAp });
  const p = prose(303);
  // Page 1: text markup
  const p1 = d.addPage(SIZES.Letter);
  p1.drawText('Page 1 · Text markup', { x: 60, y: 740, size: 18, font: bold });
  const lines = textBlock(
    p1,
    font,
    [
      'The quarterly forecast shows strong growth in every region.',
      'Highlight colours: yellow, green, pink and blue on this line.',
      'This sentence is underlined by an Underline annotation.',
      'This phrase is struck out with a StrikeOut annotation.',
      'Squiggly marks a possible spelling mistaek here.',
      'Insert a word here ^ using a Caret annotation.',
      'Customer SSN 123-45-6789 and card 4111 1111 1111 1111 are marked.',
      ...wrap(p.paragraph(3, 3), font, 12, 490),
    ],
    60,
    700
  );
  const add = (pg, dict) => addAnnot(d, pg, dict);
  add(
    p1,
    k.markup(
      'Highlight',
      ...wordBox(font, lines[0], 'quarterly forecast'),
      [1, 1, 0],
      { contents: 'Check these numbers' }
    )
  );
  [
    ['yellow', [1, 1, 0]],
    ['green', [0.5, 1, 0.5]],
    ['pink', [1, 0.6, 0.8]],
    ['blue', [0.6, 0.85, 1]],
  ].forEach(([w, cc]) =>
    add(
      p1,
      k.markup('Highlight', ...wordBox(font, lines[1], w), cc, {
        contents: `${w} highlight`,
      })
    )
  );
  add(
    p1,
    k.markup(
      'Underline',
      ...wordBox(font, lines[2], 'underlined'),
      [0, 0.4, 1],
      { contents: 'Underline' }
    )
  );
  add(
    p1,
    k.markup('StrikeOut', ...wordBox(font, lines[3], 'struck out'), [1, 0, 0], {
      contents: 'Delete this',
    })
  );
  add(
    p1,
    k.markup(
      'Squiggly',
      ...wordBox(font, lines[4], 'mistaek'),
      [0.9, 0.1, 0.1],
      { contents: 'Spelling: mistake' }
    )
  );
  const [cx] = wordBox(font, lines[5], '^');
  add(
    p1,
    k.caret(cx + 3, lines[5].y - 2, [0, 0.3, 0.9], { contents: 'insert "new"' })
  );
  add(
    p1,
    k.redact(...wordBox(font, lines[6], '123-45-6789'), {
      contents: 'Redact SSN',
    })
  );
  add(
    p1,
    k.redact(...wordBox(font, lines[6], '4111 1111 1111 1111'), {
      contents: 'Redact card',
      overlay: 'CARD',
    })
  );
  // a highlight over two lines (multiple quads)
  const b1 = wordBox(font, lines[7], lines[7].t.split(' ').slice(-2).join(' '));
  const b2 = wordBox(
    font,
    lines[8],
    lines[8].t.split(' ').slice(0, 3).join(' ')
  );
  add(
    p1,
    k.multiHighlight([b1, b2], [1, 0.8, 0.3], {
      contents: 'Two-line highlight',
    })
  );

  // Page 2: notes, free text, stamps, attachments
  const p2 = d.addPage(SIZES.Letter);
  p2.drawText('Page 2 · Notes, free text, stamps, attachments', {
    x: 60,
    y: 740,
    size: 18,
    font: bold,
  });
  const icons = [
    'Comment',
    'Note',
    'Help',
    'Insert',
    'Key',
    'NewParagraph',
    'Paragraph',
  ];
  icons.forEach((icon, i) => {
    const ref = add(
      p2,
      k.note(70 + i * 60, 680, {
        icon,
        contents: `Sticky note with the ${icon} icon`,
        color: [
          [1, 0.85, 0.2],
          [0.6, 0.9, 1],
          [0.7, 1, 0.6],
          [1, 0.7, 0.8],
        ][i % 4],
      })
    );
    const pop = add(p2, k.popup(ref, [300, 560, 520, 660]));
    d.context.lookup(ref).set(N('Popup'), pop);
    p2.drawText(icon, { x: 66 + i * 60, y: 668, size: 7, font });
  });
  add(
    p2,
    k.freeText([70, 600, 330, 625], 'Typewriter text (FreeText)', {
      contents: 'Typewriter text (FreeText)',
    })
  );
  add(
    p2,
    k.freeText([70, 555, 330, 585], 'Text box with border and fill', {
      border: true,
      fill: [1, 1, 0.85],
      contents: 'Text box with border and fill',
    })
  );
  add(
    p2,
    k.freeText([330, 500, 540, 530], 'Callout pointing left', {
      border: true,
      fill: [0.9, 0.95, 1],
      callout: [200, 470, 300, 515, 330, 515],
      contents: 'Callout pointing left',
    })
  );
  add(
    p2,
    k.freeText([70, 440, 400, 470], 'Large red free text', {
      size: 20,
      textColor: [0.8, 0, 0],
      contents: 'Large red free text',
    })
  );
  add(
    p2,
    k.stamp([70, 340, 250, 400], 'Approved', 'APPROVED', [0.1, 0.6, 0.2])
  );
  add(p2, k.stamp([280, 340, 460, 400], 'Draft', 'DRAFT', [0.2, 0.3, 0.8]));
  add(
    p2,
    k.stamp(
      [70, 260, 250, 320],
      'Confidential',
      'CONFIDENTIAL',
      [0.8, 0.1, 0.1]
    )
  );
  {
    const png = (await logo({ w: 360, h: 120, seed: 4, text: 'OK' })).bytes;
    const img = await d.embedPng(png);
    add(
      p2,
      k.stamp([280, 250, 460, 310], 'Image', 'image stamp', [0, 0, 0], {
        image: img.ref,
        contents: 'Custom image stamp',
      })
    );
  }
  const spec1 = fileSpec(
    d,
    'meeting-notes.txt',
    Buffer.from('Meeting notes\n- Approve budget\n- Ship v2 on Feb 3\n'),
    { mime: 'text/plain', desc: 'Notes attached to a comment' }
  );
  const spec2 = fileSpec(
    d,
    'figures.csv',
    Buffer.from('region,q1,q2\nNorth,420,510\nSouth,380,400\n'),
    { mime: 'text/csv', desc: 'Data behind the chart' }
  );
  add(
    p2,
    k.attachment(80, 180, spec1, {
      contents: 'File attachment annotation: meeting-notes.txt',
      icon: 'PushPin',
    })
  );
  add(
    p2,
    k.attachment(140, 180, spec2, {
      contents: 'File attachment annotation: figures.csv',
      icon: 'Paperclip',
    })
  );
  p2.drawText('<- two FileAttachment annotations (pushpin, paperclip)', {
    x: 170,
    y: 186,
    size: 10,
    font,
  });

  // Page 3: drawing
  const p3 = d.addPage(SIZES.Letter);
  p3.drawText('Page 3 · Drawing and shapes', {
    x: 60,
    y: 740,
    size: 18,
    font: bold,
  });
  const wave = [];
  for (let x = 0; x <= 200; x += 5)
    wave.push(80 + x, 640 + Math.sin(x / 15) * 25);
  add(
    p3,
    k.ink(
      [wave, [90, 580, 120, 610, 150, 580, 180, 610, 210, 580]],
      [0.1, 0.2, 0.8],
      { contents: 'Freehand ink, two strokes' }
    )
  );
  add(
    p3,
    k.shape('Square', [330, 570, 520, 680], [0.9, 0.2, 0.2], null, {
      contents: 'Rectangle',
    })
  );
  add(
    p3,
    k.shape('Square', [350, 590, 500, 660], [0.1, 0.5, 0.1], [0.8, 1, 0.8], {
      contents: 'Filled rectangle',
      dash: true,
    })
  );
  add(
    p3,
    k.shape('Circle', [80, 420, 250, 540], [0.5, 0.1, 0.7], null, {
      contents: 'Ellipse',
    })
  );
  add(
    p3,
    k.shape('Circle', [330, 430, 430, 530], [0.9, 0.5, 0], [1, 0.9, 0.6], {
      contents: 'Filled circle',
    })
  );
  add(p3, k.line(80, 360, 280, 380, [0, 0, 0], { contents: 'Arrow' }));
  add(
    p3,
    k.line(330, 360, 520, 360, [0.2, 0.2, 0.8], {
      contents: 'Plain line',
      le: ['None', 'None'],
    })
  );
  add(
    p3,
    k.poly(
      'Polygon',
      [90, 200, 160, 300, 240, 260, 220, 180, 130, 160],
      [0.8, 0.1, 0.4],
      [1, 0.85, 0.9],
      { contents: 'Polygon' }
    )
  );
  add(
    p3,
    k.poly(
      'PolyLine',
      [330, 180, 370, 300, 420, 200, 470, 300, 520, 180],
      [0, 0.5, 0.6],
      null,
      { contents: 'Polyline' }
    )
  );
  const name = withAp
    ? 'annotation-types-all.pdf'
    : 'annotations-no-appearance-streams.pdf';
  c.write(`annotations/${name}`, await d.save({ useObjectStreams: false }), {
    desc: withAp
      ? 'Three pages, every common annotation type with appearance streams: highlights (4 colours, one over two lines), underline, strikeout, squiggly, caret, unapplied Redact marks; 7 sticky-note icons with popups, typewriter/boxed/callout/large FreeText, Approved/Draft/Confidential and image stamps, two FileAttachment annotations; ink, rectangles, ellipses, arrow, line, polygon, polyline.'
      : 'The same annotations as annotation-types-all.pdf but WITHOUT /AP appearance streams, so the viewer must draw them itself (many real files are like this).',
    tools: [
      'comments panel',
      'edit/delete annotations',
      'flatten annotations',
      'print with/without comments',
      'export comments / summary',
      'apply redactions',
      'remove annotations',
      'merge (annotations survive)',
    ],
    expect: {
      pages: 3,
      annotations: 36,
      annotTypes: [
        'Highlight',
        'Underline',
        'StrikeOut',
        'Squiggly',
        'Caret',
        'Text',
        'FreeText',
        'Stamp',
        'FileAttachment',
        'Ink',
        'Square',
        'Circle',
        'Line',
        'Polygon',
        'PolyLine',
      ],
    },
  });
}

export async function build(c) {
  await allTypes(c, true);
  await allTypes(c, false);

  // Comment thread with replies and review states
  {
    const d = await newDoc({ title: 'Comment thread' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const k = kit(d);
    const page = d.addPage(SIZES.Letter);
    page.drawText('Draft press release — for review', {
      x: 60,
      y: 730,
      size: 18,
      font: bold,
    });
    const lines = textBlock(
      page,
      font,
      [
        'Bluepine Logistics today announced a new cold-chain service',
        'covering 14 states, launching on February 3, 2026.',
        'The service cuts spoilage by up to 18 percent.',
      ],
      60,
      690,
      13,
      20
    );
    const root = addAnnot(
      d,
      page,
      k.note(470, 690, {
        contents: 'Is "14 states" right? Sales says 15.',
        author: 'Avery Lindqvist',
      })
    );
    const pop = addAnnot(d, page, k.popup(root, [330, 520, 560, 640], true));
    d.context.lookup(root).set(N('Popup'), pop);
    const r1 = addAnnot(d, page, {
      ...k.note(470, 690, {
        contents: 'Checked with the ops team: it is 14 at launch, 15 by March.',
        author: 'Jordan Okafor',
        irt: root,
        M: DATE2,
      }),
      F: 4,
    });
    addAnnot(
      d,
      page,
      k.note(470, 690, {
        contents: 'Great, then keep 14. Thanks!',
        author: 'Avery Lindqvist',
        irt: r1,
        M: 'D:20260106160000Z',
      })
    );
    addAnnot(
      d,
      page,
      k.note(470, 690, {
        contents: 'Accepted set by Jordan Okafor',
        author: 'Jordan Okafor',
        irt: root,
        state: 'Accepted',
        stateModel: 'Review',
        M: 'D:20260106161000Z',
      })
    );
    addAnnot(
      d,
      page,
      k.note(470, 690, {
        contents: 'Marked set by Avery Lindqvist',
        author: 'Avery Lindqvist',
        irt: root,
        state: 'Marked',
        stateModel: 'Marked',
        M: 'D:20260106161500Z',
      })
    );
    const hl = addAnnot(
      d,
      page,
      k.markup(
        'Highlight',
        ...wordBox(font, lines[2], 'up to 18 percent'),
        [1, 1, 0],
        {
          contents: 'Source for 18%?',
          author: 'Ingrid Solberg',
          subj: 'Highlight',
        }
      )
    );
    {
      const hr = d.context
        .lookup(hl)
        .lookup(N('Rect'))
        .asArray()
        .map((v) => v.asNumber());
      addAnnot(
        d,
        page,
        k.note(hr[2] + 2, hr[1], {
          contents: 'Internal pilot data, Q4 2025 — see appendix.',
          author: 'Ravi Deshpande',
          irt: hl,
          M: DATE2,
        })
      );
    }
    const ceo = addAnnot(
      d,
      page,
      k.note(470, 640, {
        contents: 'Please add a quote from the CEO.',
        author: 'Chloé Fontaine',
      })
    );
    addAnnot(
      d,
      page,
      k.note(470, 640, {
        contents: 'Rejected set by Daniel Mercer: no quote this time.',
        author: 'Daniel Mercer',
        state: 'Rejected',
        irt: ceo,
      })
    );
    c.write(
      'annotations/comment-thread-replies.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'A review thread: a sticky note with two nested replies (IRT/RT), review-state replies (Accepted, Marked), a highlight with its own reply, another note, five authors (one with an accent), modification dates.',
        tools: [
          'comments panel threads',
          'reply / set status',
          'export comments (FDF/XFDF/CSV)',
          'comment summary',
          'flatten',
          'print comments',
        ],
        expect: { pages: 1, annotations: 9 },
      }
    );
  }

  // Flags
  {
    const d = await newDoc({ title: 'Annotation flags' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const k = kit(d);
    const page = d.addPage(SIZES.Letter);
    page.drawText('Annotation flags (/F)', { x: 60, y: 740, size: 18, font });
    const rows = [
      ['Print (4): shown and printed', 4],
      ['No Print flag (0): shown, not printed', 0],
      ['Hidden (2): never shown or printed', 2],
      ['NoView (32): printed but not shown', 36],
      ['ReadOnly (64) + Print', 68],
      ['Locked (128) + Print: cannot be moved/deleted', 132],
      ['LockedContents (512) + Print', 516],
      ['Invisible (1) + Print (unknown-type behaviour)', 5],
      ['NoZoom + NoRotate (8+16) + Print', 28],
    ];
    rows.forEach(([label, f], i) => {
      const y = 690 - i * 60;
      page.drawText(label, { x: 60, y: y + 10, size: 11, font });
      addAnnot(
        d,
        page,
        k.freeText([330, y, 540, y + 30], `F = ${f}`, {
          border: true,
          fill: [1, 0.95, 0.8],
          F: f,
          contents: label,
        })
      );
    });
    c.write(
      'annotations/annotation-flags.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Nine boxed FreeText annotations, each with a different /F flag combination: Print, no Print, Hidden, NoView, ReadOnly, Locked, LockedContents, Invisible, NoZoom/NoRotate. The left column says what should happen.',
        tools: [
          'print with comments (flags honoured?)',
          'flatten (hidden ones must not appear)',
          'edit/delete locked annotations',
          'comments panel',
        ],
        expect: { pages: 1, annotations: 8 },
      }
    );
  }

  // Document-level attachments
  {
    const d = await newDoc({ title: 'Embedded files' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const page = d.addPage(SIZES.Letter);
    page.drawText('This PDF carries six embedded files (attachments panel).', {
      x: 60,
      y: 720,
      size: 14,
      font,
    });
    const inner = await newDoc({ title: 'Inner PDF' });
    const ip = inner.addPage([300, 200]);
    ip.drawText('I am a PDF inside a PDF', {
      x: 30,
      y: 100,
      size: 16,
      font: await inner.embedFont(StandardFonts.Helvetica),
    });
    const png = new PNG({ width: 64, height: 64 });
    for (let i = 0; i < png.data.length; i += 4) {
      const px = (i / 4) % 64;
      const py = Math.floor(i / 4 / 64);
      png.data[i] = px * 4;
      png.data[i + 1] = py * 4;
      png.data[i + 2] = 160;
      png.data[i + 3] = 255;
    }
    const files = [
      [
        'quarterly-figures.csv',
        'text/csv',
        Buffer.from(
          'quarter,revenue,cost\nQ1,420000,310000\nQ2,510000,350000\nQ3,480000,330000\nQ4,600000,390000\n'
        ),
        'Source data for the report',
      ],
      [
        'readme.txt',
        'text/plain',
        Buffer.from('Embedded plain-text file.\nLine two.\n'),
        'Plain text',
      ],
      [
        'config.json',
        'application/json',
        Buffer.from(
          JSON.stringify(
            { name: 'corpus', version: 2, tags: ['a', 'b'] },
            null,
            2
          )
        ),
        'JSON settings',
      ],
      [
        'invoice-data.xml',
        'application/xml',
        Buffer.from(
          '<?xml version="1.0"?><invoice id="INV-2026-00417"><total currency="USD">5412.50</total></invoice>'
        ),
        'Factur-X style XML (not a real e-invoice)',
      ],
      ['gradient.png', 'image/png', PNG.sync.write(png), 'A small PNG image'],
      [
        'inner-document.pdf',
        'application/pdf',
        Buffer.from(await inner.save()),
        'A PDF inside this PDF',
      ],
    ];
    for (const [name, mimeType, bytes, description] of files)
      await d.attach(bytes, name, {
        mimeType,
        description,
        creationDate: new Date(Date.UTC(2026, 0, 5)),
        modificationDate: new Date(Date.UTC(2026, 0, 5)),
      });
    page.drawText(files.map((f) => f[0]).join(', '), {
      x: 60,
      y: 690,
      size: 10,
      font,
    });
    d.catalog.set(N('PageMode'), N('UseAttachments'));
    c.write(
      'annotations/attachments-document-level.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Six document-level embedded files (CSV, TXT, JSON, XML, PNG, and a PDF) with MIME types, descriptions and dates; opens with the attachments panel.',
        tools: [
          'attachments panel (open/save)',
          'add/remove attachments',
          'extract attachments',
          'PDF/A-3 (attachments allowed)',
          'sanitize (remove embedded files)',
          'merge (attachments kept?)',
        ],
        expect: { pages: 1, attachments: 6 },
      }
    );
  }

  // PDF portfolio (collection)
  {
    const d = await newDoc({ title: 'PDF portfolio' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const page = d.addPage(SIZES.Letter);
    page.drawText('PDF Portfolio cover sheet: this file is a /Collection.', {
      x: 60,
      y: 720,
      size: 14,
      font,
    });
    page.drawText(
      'Viewers that support portfolios show the embedded files instead of this page.',
      { x: 60, y: 700, size: 11, font }
    );
    for (let i = 1; i <= 3; i++) {
      const inner = await newDoc({ title: `Portfolio item ${i}` });
      inner
        .addPage(SIZES.A5)
        .drawText(`Portfolio document ${i}`, {
          x: 40,
          y: 500,
          size: 20,
          font: await inner.embedFont(StandardFonts.HelveticaBold),
        });
      await d.attach(await inner.save(), `item-${i}.pdf`, {
        mimeType: 'application/pdf',
        description: `Portfolio item ${i}`,
      });
    }
    d.catalog.set(
      N('Collection'),
      d.context.obj({ Type: 'Collection', View: 'D' })
    );
    c.write(
      'annotations/portfolio-collection.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'A PDF Portfolio (/Collection, details view) holding three small PDFs, with a cover page for viewers that do not support portfolios.',
        tools: [
          'open portfolio / attachments',
          'extract attachments',
          'merge portfolio items',
        ],
        expect: { pages: 1, attachments: 3 },
      }
    );
  }
}
