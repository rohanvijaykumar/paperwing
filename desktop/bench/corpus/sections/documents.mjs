/**
 * documents/: realistic multi-page documents printed by Chromium.
 */
import { htmlToPdf, photo, pattern } from '../lib/electron.mjs';
import {
  barChart,
  doc,
  footerPageNum,
  headerText,
  lineChart,
  logoSvg,
  pieChart,
} from '../lib/html.mjs';
import { COMPANIES, contact, esc, prose } from '../lib/text.mjs';
import { rng } from '../lib/common.mjs';

const money = (n) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export async function invoiceHtml({
  seed = 1,
  items = 26,
  number = 'INV-2026-00417',
} = {}) {
  const r = rng(seed);
  const seller = contact(2);
  const buyer = contact(5);
  const products = [
    'Pallet racking inspection',
    'Forklift battery service',
    'Cold-chain sensor kit (12 pack)',
    'Route optimisation licence (monthly)',
    'Dock leveller repair, labour',
    'Stretch film, 18" x 1500 ft',
    'Barcode scanner, rugged',
    'Thermal labels 4x6 (roll of 450)',
    'Safety training session (half day)',
    'Container seal, high security',
    'Warehouse LED fixture',
    'Hand truck, convertible',
  ];
  let sub = 0;
  const rows = [];
  for (let i = 0; i < items; i++) {
    const qty = r.int(1, 40);
    const price = r.int(5, 900) + r.int(0, 99) / 100;
    const amt = qty * price;
    sub += amt;
    rows.push(
      `<tr><td>${i + 1}</td><td>SKU-${String(10400 + i * 7)}</td><td>${esc(products[i % products.length])}</td><td class="num">${qty}</td><td class="num">${money(price)}</td><td class="num">${money(amt)}</td></tr>`
    );
  }
  const tax = sub * 0.0825;
  const ship = 145;
  const total = sub + tax + ship;
  const body = `
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
    <div>${logoSvg('Tidewater Marine', 200)}<div class="small muted" style="margin-top:6pt">${esc(seller.street)}<br>${esc(seller.city)}<br>billing@tidewater.example.com · (555) 014-2290</div></div>
    <div style="text-align:right"><h1 style="margin:0;font-size:28pt;letter-spacing:2pt">INVOICE</h1>
      <table style="width:auto;margin-left:auto;margin-top:6pt" class="small"><tr><th>Invoice #</th><td>${number}</td></tr><tr><th>Date</th><td>January 5, 2026</td></tr><tr><th>Due date</th><td>February 4, 2026</td></tr><tr><th>PO number</th><td>PO-88213</td></tr><tr><th>Terms</th><td>Net 30</td></tr></table></div>
  </div>
  <div style="display:flex;gap:24pt;margin:18pt 0">
    <div style="flex:1"><h3>Bill to</h3>${esc(buyer.name)}<br>${esc(buyer.company)}<br>${esc(buyer.street)}<br>${esc(buyer.city)}<br>${esc(buyer.email)}</div>
    <div style="flex:1"><h3>Ship to</h3>${esc(buyer.company)} — Receiving Dock 4<br>${esc(contact(6).street)}<br>${esc(contact(6).city)}<br>Attn: ${esc(contact(7).name)}</div>
  </div>
  <table><thead><tr><th>#</th><th>Item</th><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead><tbody>${rows.join('')}</tbody></table>
  <table style="width:45%;margin-left:auto;margin-top:10pt"><tr><td>Subtotal</td><td class="num">${money(sub)}</td></tr><tr><td>Sales tax (8.25%)</td><td class="num">${money(tax)}</td></tr><tr><td>Shipping</td><td class="num">${money(ship)}</td></tr><tr><th>Total due</th><th class="num" style="font-size:13pt">${money(total)}</th></tr></table>
  <div style="margin-top:16pt;padding:8pt;border:1pt dashed #9ab;background:#f6f9ff" class="small">
    <b>Payment details.</b> Bank: First Example Bank · Account name: Tidewater Marine Supply · Account no. 000123456789 · Routing (ABA) 110000000 · SWIFT EXMPUS33XXX.<br>
    Please quote <b>${number}</b> with your payment. Questions? Email <a href="mailto:billing@tidewater.example.com">billing@tidewater.example.com</a> or visit <a href="https://tidewater.example.com/pay">tidewater.example.com/pay</a>.
  </div>
  <p class="small muted" style="margin-top:10pt">Late payments accrue interest at 1.5% per month. Thank you for your business!</p>`;
  return { html: doc(body, { title: `Invoice ${number}` }), total };
}

function resumeHtml(img) {
  const p = prose(42);
  const job = (title, org, dates, n) =>
    `<div style="margin-bottom:9pt"><div style="display:flex;justify-content:space-between"><b>${title}</b><span class="muted small">${dates}</span></div><div class="muted">${org}</div><ul style="margin:3pt 0 0 14pt;padding:0">${Array.from({ length: n }, () => `<li>${esc(p.sentence())}</li>`).join('')}</ul></div>`;
  const bar = (name, v) =>
    `<div class="small">${name}</div><div style="height:5pt;background:#d8e0ee;border-radius:3pt;margin-bottom:5pt"><div style="height:5pt;width:${v}%;background:#2f6fdf;border-radius:3pt"></div></div>`;
  const body = `
  <div style="display:flex;gap:18pt">
    <aside style="width:34%;background:#eef2f9;padding:14pt;border-radius:6pt;min-height:10.2in">
      <img src="${img}" style="width:100%;border-radius:50%;aspect-ratio:1;object-fit:cover" alt="Portrait placeholder">
      <h2 style="margin-top:10pt">Contact</h2>
      <div class="small">Priya Raman<br>(555) 012-0137<br><a href="mailto:priya.raman@example.com">priya.raman@example.com</a><br><a href="https://portfolio.example.com/priya">portfolio.example.com/priya</a><br>Lakewood, CO 80226</div>
      <h2>Skills</h2>${bar('Data analysis', 92)}${bar('SQL & Python', 88)}${bar('Supply chain planning', 80)}${bar('Stakeholder management', 75)}${bar('Spanish (B2)', 60)}
      <h2>Education</h2><div class="small"><b>M.S. Operations Research</b><br>Example State University, 2018<br><br><b>B.Sc. Mathematics</b><br>Fairview College, 2016</div>
      <h2>Certifications</h2><div class="small">CSCP (2021) · Six Sigma Green Belt · AWS Cloud Practitioner</div>
    </aside>
    <main style="flex:1">
      <h1 style="font-size:28pt;margin-bottom:0">Priya Raman</h1><div style="font-size:13pt;color:#2f6fdf;margin-bottom:10pt">Senior Supply Chain Analyst</div>
      <h2>Profile</h2><p>${esc(p.paragraph(3, 4))}</p>
      <h2>Experience</h2>
      ${job('Senior Supply Chain Analyst', 'Bluepine Logistics LLC, Riverton WY', 'Mar 2022 – present', 5)}
      ${job('Supply Chain Analyst', 'Harborview Analytics Inc., Madison WI', 'Jul 2018 – Feb 2022', 5)}
      ${job('Operations Intern', 'Northgate Engineering GmbH, remote', 'Jun 2017 – Aug 2017', 3)}
      ${job('Research Assistant', 'Example State University', 'Sep 2016 – May 2018', 4)}
    </main>
  </div>
  <div class="break"></div>
  <h2>Selected projects</h2>${Array.from({ length: 5 }, (_, i) => `<h3>Project ${i + 1}: ${esc(p.title())}</h3><p>${esc(p.paragraph(3, 5))}</p>`).join('')}
  <h2>References</h2><p>Available on request. Contact details for Jordan Okafor (former manager) and Ingrid Solberg (professor) can be provided.</p>`;
  return doc(body, { title: 'Résumé — Priya Raman' });
}

export function contractHtml({ variant = 1 } = {}) {
  const v2 = variant === 2;
  const p = prose(777);
  const clause = (n, title, paras) =>
    `<h3>${n}. ${title}</h3>${paras.map((t, i) => `<p><b>${n}.${i + 1}</b> ${t}</p>`).join('')}`;
  const fee = v2 ? '$13,750.00' : '$12,500.00';
  const days = v2 ? 'forty-five (45)' : 'thirty (30)';
  const clauses = [
    [
      'Definitions',
      [
        '“Agreement” means this Master Services Agreement together with every Schedule attached to it.',
        '“Services” means the logistics consulting services described in Schedule A.',
        '“Confidential Information” means any non-public information disclosed by either party, whether oral, written or electronic.',
        '“Effective Date” means the date on which the last party signs this Agreement.',
      ],
    ],
    [
      'Scope of Services',
      [
        `The Provider shall perform the Services described in Schedule A with reasonable skill, care and diligence. ${p.sentence()}`,
        `The Client may request changes to the Services in writing; each change requires a signed change order. ${p.sentence()}`,
        p.paragraph(2, 3),
      ],
    ],
    [
      'Fees and Payment',
      [
        `The Client shall pay the Provider a monthly fee of ${fee} (the “Monthly Fee”), exclusive of applicable taxes.`,
        `Invoices are payable within ${days} days of the invoice date. Late amounts accrue interest at 1.5% per month.`,
        `The Provider may suspend the Services if any undisputed amount remains unpaid for more than sixty (60) days. ${p.sentence()}`,
      ],
    ],
    [
      'Term and Termination',
      [
        'This Agreement starts on the Effective Date and continues for an initial term of twenty-four (24) months.',
        'Either party may terminate this Agreement for convenience on ninety (90) days’ written notice.',
        `Either party may terminate immediately if the other party commits a material breach and fails to cure it within thirty (30) days of notice. ${p.sentence()}`,
      ],
    ],
    [
      'Confidentiality',
      [
        'Each party shall keep the other party’s Confidential Information confidential and use it only to perform this Agreement.',
        v2
          ? 'These obligations survive termination of this Agreement for five (5) years. Confidential Information that is a trade secret remains protected for as long as it remains a trade secret.'
          : 'These obligations survive termination of this Agreement for five (5) years.',
        p.paragraph(2, 3),
      ],
    ],
    [
      'Intellectual Property',
      [
        'Each party retains all rights in its pre-existing intellectual property.',
        `Deliverables created specifically for the Client become the Client’s property upon full payment. ${p.sentence()}`,
      ],
    ],
    [
      'Warranties and Liability',
      v2
        ? [
            'The Provider warrants that the Services will be performed in a professional and workmanlike manner.',
            'Neither party is liable for indirect, incidental or consequential damages, including lost profits.',
            'Each party’s total liability under this Agreement is limited to the fees paid in the twelve (12) months before the claim.',
            'The Provider maintains professional liability insurance of at least $2,000,000 per claim.',
          ]
        : [
            'The Provider warrants that the Services will be performed in a professional and workmanlike manner.',
            'Each party’s total liability under this Agreement is limited to the fees paid in the twelve (12) months before the claim.',
            'The Provider maintains professional liability insurance of at least $2,000,000 per claim.',
            'Neither party is liable for indirect, incidental or consequential damages, including lost profits.',
          ],
    ],
    [
      'Data Protection',
      [
        p.paragraph(3, 4),
        'The Provider shall notify the Client of any personal data breach without undue delay and in any event within seventy-two (72) hours.',
      ],
    ],
    ...(v2
      ? []
      : [
          [
            'Non-Solicitation',
            [
              'During the term and for twelve (12) months after, neither party shall solicit the other party’s employees without prior written consent.',
            ],
          ],
        ]),
    [
      'General',
      [
        'This Agreement is governed by the laws of the State of Colorado.',
        'Notices must be in writing and sent to the addresses set out above, or by email to legal@bluepine.example.com and contracts@harborview.example.com.',
        'This Agreement is the entire agreement between the parties and supersedes all prior discussions.',
        p.paragraph(2, 2),
      ],
    ],
  ];
  const sig = (party, name, title) => `
    <div style="flex:1"><b>${party}</b><div style="height:42pt"></div><div style="border-top:0.8pt solid #000;padding-top:2pt">Signature</div><div style="margin-top:14pt;border-top:0.8pt solid #000;padding-top:2pt">Name: ${name}</div><div style="margin-top:14pt;border-top:0.8pt solid #000;padding-top:2pt">Title: ${title}</div><div style="margin-top:14pt;border-top:0.8pt solid #000;padding-top:2pt">Date: ____ / ____ / ________</div></div>`;
  const body = `
    ${v2 ? '' : `<div style="text-align:center">${logoSvg('Bluepine Logistics', 140)}</div>`}
    <h1 style="text-align:center;margin-top:8pt">MASTER SERVICES AGREEMENT</h1>
    <p style="text-align:center" class="muted">Agreement No. MSA-2026-0193 · ${v2 ? 'Version 2 (revised January 19, 2026)' : 'Version 1 (January 5, 2026)'}</p>
    <p>This Master Services Agreement is made between <b>Bluepine Logistics LLC</b>, a Wyoming limited liability company with offices at 88 Old Mill Road, Suite 300, Riverton, WY 82501 (the “Provider”), and <b>${v2 ? 'Harborview Analytics Inc.' : 'Harborveiw Analytics Inc.'}</b>, a Delaware corporation with offices at 1420 Larkspur Avenue, Springfield, IL 62704 (the “Client”).</p>
    <p>The parties agree as follows:</p>
    ${clauses.map(([t, ps], i) => clause(i + 1, t, ps)).join('')}
    <div class="break"></div>
    <h2>Signatures</h2><p>IN WITNESS WHEREOF, the parties have signed this Agreement on the dates written below.</p>
    <div style="display:flex;gap:40pt;margin-top:20pt">${sig('PROVIDER: Bluepine Logistics LLC', 'Jordan Okafor', 'Managing Director')}${sig('CLIENT: Harborview Analytics Inc.', 'Avery Lindqvist', 'Chief Operating Officer')}</div>
    <div class="break"></div>
    <h2>Schedule A — Services</h2>
    <table><thead><tr><th>Service</th><th>Description</th><th>Frequency</th></tr></thead><tbody>
      <tr><td>Network review</td><td>${esc(p.sentence())}</td><td>Quarterly</td></tr>
      <tr><td>Carrier management</td><td>${esc(p.sentence())}</td><td>Monthly</td></tr>
      <tr><td>Inventory analytics</td><td>${esc(p.sentence())}</td><td>Weekly</td></tr>
      <tr><td>Executive reporting</td><td>${esc(p.sentence())}</td><td>Monthly</td></tr>
    </tbody></table>
    ${v2 ? `<div class="break"></div><h2>Schedule B — Service Levels</h2><table><thead><tr><th>Metric</th><th>Target</th><th>Service credit</th></tr></thead><tbody><tr><td>Report delivery</td><td>By the 5th business day</td><td>2% of Monthly Fee</td></tr><tr><td>Issue response</td><td>Within 4 business hours</td><td>1% per breach</td></tr><tr><td>Forecast accuracy</td><td>≥ 92%</td><td>5% of Monthly Fee</td></tr></tbody></table><p>${esc(p.paragraph(3, 4))}</p>` : ''}
  `;
  return doc(body, {
    title: `Master Services Agreement v${variant}`,
    css: 'body{font-family:Cambria, Georgia, serif;font-size:11pt} h3{font-size:11.5pt}',
  });
}

export async function build(c) {
  const footerC = footerPageNum(
    'MSA-2026-0193 · Confidential · Initials: ______ / ______'
  );

  // Invoice
  {
    const { html } = await invoiceHtml({});
    const bytes = await htmlToPdf(html, {
      footer: footerPageNum('Tidewater Marine Supply · INV-2026-00417'),
      margins: { bottom: 0.7 },
      meta: {
        title: 'Invoice INV-2026-00417',
        author: 'Tidewater Marine Supply',
        subject: 'Invoice',
      },
    });
    c.write('documents/invoice.pdf', bytes, {
      desc: 'Two-page invoice: logo, bill-to/ship-to, 26 line items, subtotal/tax/total, bank details, mailto and web links, page numbers.',
      tools: [
        'edit text',
        'redact (account numbers)',
        'extract tables / PDF to Excel',
        'compress',
        'sign',
        'add stamp',
        'PDF to Word',
      ],
      expect: {
        pages: 2,
        textPages: [0, 1],
        links: 2,
        textIncludes: ['INV-2026-00417'],
      },
    });
  }

  // Résumé
  {
    const img = (await pattern({ w: 400, h: 400, seed: 9, type: 'jpeg' }))
      .dataUrl;
    const bytes = await htmlToPdf(resumeHtml(img), {
      pageSize: 'A4',
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
      meta: { title: 'Résumé — Priya Raman', author: 'Priya Raman' },
    });
    c.write('documents/resume-two-column.pdf', bytes, {
      desc: 'Two-page A4 résumé with a sidebar, image, skill bars, bullet lists, mailto/web links. Accented title in metadata.',
      tools: [
        'edit text',
        'PDF to Word',
        'compress',
        'reading order / read aloud',
        'redact contact details',
      ],
      expect: { pages: 2, textPages: [0, 1], links: 2 },
    });
  }

  // Contract
  {
    const bytes = await htmlToPdf(contractHtml({ variant: 1 }), {
      footer: footerC,
      margins: { top: 0.8, bottom: 0.8, left: 0.9, right: 0.9 },
      meta: {
        title: 'Master Services Agreement',
        author: 'Bluepine Logistics LLC',
        subject: 'MSA-2026-0193',
      },
    });
    c.write('documents/contract-services-agreement.pdf', bytes, {
      desc: 'Master services agreement: numbered clauses (1.1, 1.2...), defined terms, curly quotes, signature blocks with blank lines, schedule table, "Page X of Y" footer with initials. Same text as compare/contract-v1.pdf.',
      tools: [
        'sign / fill & sign',
        'add signature field',
        'form detection (blank lines)',
        'find',
        'redact',
        'add Bates numbers',
        'compare',
      ],
      expect: {
        pages: null,
        textPages: [0],
        textIncludes: ['MASTER SERVICES AGREEMENT'],
      },
    });
  }

  // Business report
  {
    const p = prose(2024);
    const cover = (await photo({ w: 1600, h: 900, seed: 31, quality: 0.85 }))
      .dataUrl;
    const img2 = (await photo({ w: 900, h: 600, seed: 32, quality: 0.85 }))
      .dataUrl;
    const img3 = (await photo({ w: 900, h: 600, seed: 33, quality: 0.85 }))
      .dataUrl;
    const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];
    const regions = ['North', 'South', 'East', 'West', 'Central'];
    const r = rng(5);
    const table = (rows, cols) =>
      `<table><thead><tr><th>Region</th>${cols.map((h) => `<th class="num">${h}</th>`).join('')}</tr></thead><tbody>${rows
        .map(
          (name) =>
            `<tr><td>${name}</td>${cols.map(() => `<td class="num">${(r.int(1200, 98000) / 1).toLocaleString('en-US')}</td>`).join('')}</tr>`
        )
        .join('')}</tbody></table>`;
    const sections = [
      'Executive Summary',
      'Market Overview',
      'Financial Performance',
      'Operations',
      'Customers and Channels',
      'Risks and Mitigations',
      'Outlook for 2026',
    ];
    const toc = sections
      .map((s, i) => `<li><a href="#s${i + 1}">${i + 1}. ${s}</a></li>`)
      .join('');
    let body = `
    <section class="page" style="position:relative;height:10.2in">
      <img src="${cover}" style="width:100%;height:4.6in;object-fit:cover;border-radius:4pt" alt="Cover photo: hills at dusk">
      <div style="margin-top:30pt">${logoSvg('Harborview Analytics', 160)}</div>
      <h1 style="font-size:34pt;margin-top:16pt">Annual Business Report 2025</h1>
      <div style="font-size:15pt" class="muted">Performance, operations and outlook</div>
      <div style="position:absolute;bottom:0" class="small muted">Prepared by the Strategy Office · January 2026 · Internal use only</div>
    </section>
    <section class="page"><h2>Contents</h2><ol style="font-size:12pt;line-height:1.9;list-style:none;padding:0">${toc}</ol></section>`;
    sections.forEach((s, i) => {
      body += `<section${i ? ' class="break"' : ''}><h2 id="s${i + 1}">${i + 1}. ${s}</h2>`;
      body += `<p>${esc(p.paragraph(4, 6))}</p>`;
      body += `<h3>${i + 1}.1 ${esc(p.title())}</h3><p>${esc(p.paragraph(4, 7))}</p>`;
      if (i === 1)
        body += `<figure>${barChart({
          labels: quarters,
          series: [
            [420, 510, 480, 600],
            [380, 400, 450, 520],
            [200, 260, 310, 330],
          ],
          names: ['2025', '2024', '2023'],
          title: 'Revenue by quarter ($k)',
        })}<figcaption>Figure 1. Revenue by quarter, three years.</figcaption></figure>`;
      if (i === 2)
        body += `${table(regions, quarters)}<p class="small muted">Table 1. Revenue by region and quarter (USD).</p><figure>${lineChart(
          {
            labels: [
              'Jan',
              'Feb',
              'Mar',
              'Apr',
              'May',
              'Jun',
              'Jul',
              'Aug',
              'Sep',
              'Oct',
              'Nov',
              'Dec',
            ],
            series: [
              [30, 34, 33, 40, 44, 41, 48, 52, 50, 57, 61, 66],
              [28, 29, 31, 30, 35, 37, 36, 39, 42, 41, 45, 47],
            ],
            names: ['Gross margin %', 'Target %'],
            title: 'Monthly gross margin',
          }
        )}<figcaption>Figure 2. Gross margin vs target.</figcaption></figure>`;
      if (i === 3)
        body += `<figure><img src="${img2}" style="width:60%" alt="Warehouse exterior (illustrative)"><figcaption>Figure 3. Riverton distribution centre (illustrative image).</figcaption></figure>`;
      if (i === 4)
        body += `<figure>${pieChart({ labels: ['Direct', 'Partners', 'Online', 'Wholesale', 'Other'], values: [4200, 2600, 3100, 1500, 400], title: 'Revenue by channel' })}<figcaption>Figure 4. Channel mix.</figcaption></figure>`;
      if (i === 5)
        body += `<table><thead><tr><th>Risk</th><th>Likelihood</th><th>Impact</th><th>Mitigation</th></tr></thead><tbody>${Array.from({ length: 6 }, () => `<tr><td>${esc(p.title())}</td><td>${r.pick(['Low', 'Medium', 'High'])}</td><td>${r.pick(['Low', 'Medium', 'High'])}</td><td>${esc(p.sentence())}</td></tr>`).join('')}</tbody></table>`;
      if (i === 6)
        body += `<figure><img src="${img3}" style="width:60%" alt="Landscape (illustrative)"><figcaption>Figure 5. Looking ahead.</figcaption></figure>`;
      body += `<h3>${i + 1}.2 ${esc(p.title())}</h3><p>${esc(p.paragraph(5, 8))}</p><p>${esc(p.paragraph(4, 6))}</p></section>`;
    });
    body += `<section class="break"><h2 id="appendix">Appendix: Detailed figures</h2>${table(['North', 'South', 'East', 'West', 'Central', 'Online', 'Partners', 'Export'], ['2021', '2022', '2023', '2024', '2025'])}</section>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'Annual Business Report 2025' }),
      {
        pageSize: 'A4',
        header: headerText(
          'Harborview Analytics — Annual Business Report 2025',
          'Internal'
        ),
        footer: footerPageNum('© 2026 Harborview Analytics Inc. (fictional)'),
        margins: { top: 0.8, bottom: 0.8 },
        tagged: true,
        meta: {
          title: 'Annual Business Report 2025',
          author: 'Strategy Office',
          subject: 'Annual report',
          keywords: 'report, revenue, 2025',
        },
      }
    );
    c.write('documents/business-report.pdf', bytes, {
      desc: 'A4 annual report: cover photo, linked table of contents, 7 sections with SVG bar/line/donut charts, tables, photos with alt text, headers and footers. Tagged PDF; bookmarks from headings.',
      tools: [
        'compress',
        'extract images',
        'PDF to Word/Excel',
        'outline/bookmarks',
        'accessibility',
        'split by bookmark',
        'add watermark',
        'page numbers',
      ],
      expect: { pages: null, outline: 8, links: 7, textPages: [0, 2] },
    });
  }

  // Newsletter
  {
    const p = prose(88);
    const pics = [];
    for (let i = 0; i < 6; i++)
      pics.push(
        (await photo({ w: 800, h: 520, seed: 60 + i, quality: 0.82 })).dataUrl
      );
    const story = (i, title) =>
      `<h2 style="column-span:none;break-after:avoid">${esc(title)}</h2><p><b>By ${esc(contact(i).name)}.</b> ${esc(p.paragraph(4, 6))}</p><figure><img src="${pics[i % pics.length]}" style="width:100%" alt="Photo"><figcaption>${esc(p.sentence())}</figcaption></figure><p>${esc(p.paragraph(5, 8))}</p><blockquote style="border-left:3pt solid #e8743b;margin:6pt 0;padding:2pt 8pt;font-size:13pt;font-style:italic;color:#7a3b14">“${esc(p.sentence())}”</blockquote><p>${esc(p.paragraph(5, 8))}</p>`;
    let body = `<header style="border-bottom:3pt solid #13213c;margin-bottom:8pt;display:flex;justify-content:space-between;align-items:end"><div><div style="font-family:Georgia;font-size:38pt;font-weight:bold;line-height:1">The Copperleaf Courier</div><div class="muted">Community & company news · Issue 14 · Winter 2026</div></div>${logoSvg('Copperleaf', 30)}</header>`;
    body += `<div style="columns:3;column-gap:16pt;column-rule:0.5pt solid #ccd;text-align:justify;hyphens:auto">`;
    for (let i = 0; i < 9; i++)
      body += story(
        i,
        p.title() + (i % 2 ? ' wins regional award' : ' opens new site')
      );
    body += `<div style="border:1pt solid #19a979;background:#eefaf4;padding:6pt;break-inside:avoid"><h3 style="margin-top:0">Upcoming events</h3><ul style="padding-left:12pt;margin:0"><li>Jan 14 — Volunteer day</li><li>Feb 2 — Town hall</li><li>Mar 9 — Spring fair</li></ul></div>`;
    body += `</div>`;
    const bytes = await htmlToPdf(
      doc(body, {
        title: 'The Copperleaf Courier — Issue 14',
        css: 'body{font-family:Georgia,serif;font-size:9.5pt} h2{font-size:13pt;font-family:Segoe UI}',
      }),
      {
        footer: footerPageNum('The Copperleaf Courier · Issue 14'),
        margins: { top: 0.5, bottom: 0.7, left: 0.5, right: 0.5 },
        meta: {
          title: 'The Copperleaf Courier — Issue 14',
          author: 'Copperleaf Health Partners',
        },
      }
    );
    c.write('documents/newsletter-3-column.pdf', bytes, {
      desc: 'Multi-page newsletter in three justified columns with photos, captions, pull quotes and a sidebar box.',
      tools: [
        'reading order / copy text across columns',
        'extract images',
        'compress',
        'PDF to Word',
        'OCR (skip pages with text)',
        'n-up / booklet',
      ],
      expect: { pages: null, textPages: [0] },
    });
  }

  // Academic paper (manual pages so footnotes sit at the bottom)
  {
    const p = prose(314);
    const fig = barChart({
      labels: ['A', 'B', 'C', 'D', 'E'],
      series: [
        [12, 19, 7, 15, 22],
        [10, 14, 9, 13, 17],
      ],
      names: ['Proposed', 'Baseline'],
      width: 300,
      height: 180,
    });
    let n = 0;
    const fn = [];
    const note = (text) => {
      n++;
      fn.push(`<div><sup>${n}</sup> ${text}</div>`);
      return `<sup>${n}</sup>`;
    };
    const pages = [];
    const pageHtml = (inner) => {
      const notes = fn.splice(0);
      pages.push(
        `<div class="pp"><div class="cols">${inner}</div>${notes.length ? `<div class="fn">${notes.join('')}</div>` : ''}</div>`
      );
    };
    pageHtml(`<div style="column-span:all;text-align:center"><h1 style="font-size:17pt">Adaptive Route Batching for Cold-Chain Distribution Networks</h1><div>Meera Iyer<sup>1</sup>, Kenji Watanabe<sup>2</sup>, Grace Whitfield<sup>1</sup></div><div class="small muted"><sup>1</sup>Example State University · <sup>2</sup>Lumen Ridge Research Lab · {meera.iyer, grace.whitfield}@example.edu</div><div style="text-align:justify;margin:10pt 30pt;font-size:9pt"><b>Abstract.</b> ${esc(p.paragraph(5, 6))} Our method reduces spoilage by 18.4% (p &lt; 0.01) relative to the baseline${note('All data are synthetic; see Section 5.')} and requires O(n log n) time.</div><div class="small"><b>Keywords:</b> vehicle routing, cold chain, batching, heuristics</div></div>
      <h2>1 Introduction</h2><p>${esc(p.paragraph(6, 8))}${note('A preliminary version appeared at the Example Workshop on Logistics, 2025.')}</p><p>${esc(p.paragraph(6, 8))}</p><p>${esc(p.paragraph(5, 7))} [1, 4]</p><h2>2 Related Work</h2><p>${esc(p.paragraph(6, 8))} [2]${note('We omit work on drone delivery, which addresses a different cost model.')}</p>`);
    pageHtml(
      `<p>${esc(p.paragraph(6, 8))} [3, 5]</p><h2>3 Method</h2><p>${esc(p.paragraph(5, 7))}</p><div class="eq">min Σ<sub>i∈V</sub> Σ<sub>j∈V</sub> c<sub>ij</sub> x<sub>ij</sub> + λ · Σ<sub>k</sub> s<sub>k</sub>(t)  &nbsp;&nbsp;(1)</div><p>where c<sub>ij</sub> is the travel cost, λ ≥ 0 weighs spoilage s<sub>k</sub>(t) = 1 − e<sup>−αt</sup>, and α ≈ 0.037 h<sup>−1</sup>.${note('α was fitted on the synthetic temperature traces; R² = 0.94.')}</p><p>${esc(p.paragraph(6, 8))}</p><figure>${fig}<figcaption>Figure 1. Spoilage events per 1,000 deliveries.</figcaption></figure><p>${esc(p.paragraph(5, 7))}</p>`
    );
    pageHtml(
      `<h2>4 Experiments</h2><p>${esc(p.paragraph(6, 8))}</p><table class="small"><thead><tr><th>Instance</th><th class="num">n</th><th class="num">Baseline</th><th class="num">Ours</th><th class="num">Δ %</th></tr></thead><tbody>${[
        ['R101', 100, 1650.8, 1402.3],
        ['R205', 200, 3021.4, 2577.0],
        ['C110', 100, 1210.5, 1061.2],
        ['RC207', 250, 3988.1, 3299.6],
        ['X-500', 500, 8120.9, 6911.4],
      ]
        .map(
          ([a, b, x, y]) =>
            `<tr><td>${a}</td><td class="num">${b}</td><td class="num">${x.toFixed(1)}</td><td class="num">${y.toFixed(1)}</td><td class="num">−${((1 - y / x) * 100).toFixed(1)}</td></tr>`
        )
        .join(
          ''
        )}</tbody></table><p class="small">Table 1. Mean route cost over 30 seeds.${note('Std. dev. below 1.2% for every instance.')}</p><p>${esc(p.paragraph(6, 8))}</p><h2>5 Discussion</h2><p>${esc(p.paragraph(6, 8))}</p><p>${esc(p.paragraph(5, 7))}</p>`
    );
    pageHtml(
      `<h2>6 Conclusion</h2><p>${esc(p.paragraph(5, 7))}</p><h2>Acknowledgements</h2><p>We thank the anonymous reviewers. This work was funded by the (fictional) Example Science Foundation, grant ESF-2025-0042.</p><h2>References</h2><ol class="refs">${['Lindqvist, A. and Okafor, J. (2021). Heuristics for perishable routing. <i>Journal of Example Logistics</i>, 12(3):45–67. doi:10.5555/jel.2021.0045', 'Raman, P. (2019). Batching strategies revisited. In <i>Proc. Example Conf. on Operations</i>, pp. 101–110.', 'Brandt, E., Marchetti, S. and Ferreira, L. (2022). A survey of cold-chain optimisation. <i>Example Computing Surveys</i> 54(8). https://doi.example.org/10.5555/ecs.2022.8', 'Nwosu, A. (2020). <i>Routing Under Uncertainty</i>. Example University Press.', 'Solberg, I. and Deshpande, R. (2023). Learning spoilage models from sensor data. arXiv:2301.00000 [fictional].', 'Fontaine, C. (2018). Time windows and temperature constraints. <i>Transportation Example</i> 7:1–19.', 'Wierzbicki, T. and Haddad, Y. (2024). Large-scale VRP benchmarks. https://bench.example.org/vrp'].map((t) => `<li>${t}</li>`).join('')}</ol>`
    );
    const css = `
      @page { size: Letter; margin: 0; }
      body { font-family: 'Times New Roman', serif; font-size: 10pt; }
      .pp { width: 8.5in; height: 11in; padding: 0.75in 0.7in 0.6in; position: relative; page-break-after: always; overflow: hidden; }
      .pp:last-child { page-break-after: auto; }
      .cols { columns: 2; column-gap: 0.3in; text-align: justify; height: 8.9in; column-fill: auto; }
      .fn { position: absolute; left: 0.7in; right: 0.7in; bottom: 0.55in; border-top: 0.5pt solid #000; padding-top: 3pt; font-size: 7.5pt; }
      h2 { font-size: 11pt; margin: 8pt 0 3pt; } .eq { text-align:center; margin: 6pt 0; font-style: italic; }
      .refs { padding-left: 14pt; font-size: 8.5pt; } .refs li { margin-bottom: 3pt; }`;
    const bytes = await htmlToPdf(
      doc(pages.join(''), {
        title: 'Adaptive Route Batching for Cold-Chain Distribution Networks',
        css,
      }),
      {
        cssPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        meta: {
          title: 'Adaptive Route Batching for Cold-Chain Distribution Networks',
          author: 'Meera Iyer; Kenji Watanabe; Grace Whitfield',
          keywords: 'vehicle routing; cold chain; batching',
        },
      }
    );
    c.write('documents/academic-paper-two-column.pdf', bytes, {
      desc: 'Four-page two-column academic paper: abstract, footnotes at the bottom of each page, an equation with sub/superscripts, figure, results table, numbered references with DOIs/URLs.',
      tools: [
        'copy text (two-column reading order)',
        'find (sub/superscripts, math symbols)',
        'PDF to Word',
        'read aloud',
        'redact',
        'compare',
      ],
      expect: { pages: 4, textPages: [0, 3] },
    });
  }

  // Slide deck 16:9
  {
    const p = prose(1600);
    const bg = (await photo({ w: 1920, h: 1080, seed: 77, quality: 0.85 }))
      .dataUrl;
    const slide = (inner, style = '') =>
      `<div class="slide" style="${style}">${inner}<div class="sn"></div></div>`;
    const slides = [
      slide(
        `<div style="position:absolute;inset:0;background:url(${bg}) center/cover"></div><div style="position:absolute;left:0.8in;bottom:1.2in;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,0.6)"><div style="font-size:48pt;font-weight:700">Q1 Planning Kick-off</div><div style="font-size:22pt">Lumen Ridge Software · January 2026</div></div>`
      ),
      slide(
        `<h1>Agenda</h1><ol class="big"><li>Where we are</li><li>Customer feedback</li><li>Roadmap themes</li><li>Budget</li><li>Risks</li><li>Next steps</li></ol>`
      ),
      slide(
        `<h1>Where we are</h1><div style="display:flex;gap:0.4in"><ul class="big" style="flex:1">${Array.from({ length: 4 }, () => `<li>${esc(p.sentence())}</li>`).join('')}</ul><div style="flex:1">${barChart({ labels: ['Q1', 'Q2', 'Q3', 'Q4'], series: [[12, 15, 19, 24]], names: ['ARR ($M)'], width: 520, height: 300 })}</div></div>`
      ),
      slide(
        `<h1>Customer feedback</h1><div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.3in">${['“Setup took minutes.”', '“Reporting is the best part.”', '“We need offline mode.”'].map((q, i) => `<div style="background:#eef2f9;border-radius:12pt;padding:0.3in;font-size:20pt">${q}<div style="font-size:12pt;margin-top:10pt" class="muted">— ${esc(contact(i + 3).name)}, ${esc(COMPANIES[i])}</div></div>`).join('')}</div>`
      ),
      slide(
        `<h1>Net Promoter Score</h1>${lineChart({ labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], series: [[31, 34, 38, 41, 45, 52]], names: ['NPS'], width: 1000, height: 380 })}`
      ),
      slide(
        `<h1>Roadmap themes</h1><table style="font-size:16pt"><thead><tr><th>Theme</th><th>Q1</th><th>Q2</th><th>Owner</th></tr></thead><tbody><tr><td>Offline mode</td><td>Design</td><td>Beta</td><td>Hana K.</td></tr><tr><td>Faster reports</td><td>Build</td><td>GA</td><td>Elias B.</td></tr><tr><td>SSO & audit log</td><td>Build</td><td>GA</td><td>Sofia M.</td></tr><tr><td>Mobile app</td><td>Research</td><td>Design</td><td>Noah C.</td></tr></tbody></table>`
      ),
      slide(
        `<h1>Budget</h1><div style="display:flex;align-items:center;gap:0.5in">${pieChart({ labels: ['Engineering', 'Sales', 'Marketing', 'G&A', 'Support'], values: [52, 18, 12, 10, 8], size: 320 })}<div style="font-size:20pt">Total: <b>$4.2M</b><br><span class="muted">+12% vs 2025</span></div></div>`
      ),
      slide(
        `<h1>Risks</h1><ul class="big">${Array.from({ length: 4 }, () => `<li>${esc(p.sentence())}</li>`).join('')}</ul>`
      ),
      slide(
        `<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:40pt;font-style:italic;color:#24427a;text-align:center;padding:1in">“${esc(p.sentence())}”</div>`,
        'background:#f5f1e8'
      ),
      slide(
        `<h1>Next steps</h1><ol class="big"><li>Confirm owners by Jan 12</li><li>Share OKR drafts by Jan 19</li><li>Board review Feb 3</li></ol><p style="font-size:16pt">Questions: <a href="mailto:planning@lumenridge.example.com">planning@lumenridge.example.com</a></p>`
      ),
      slide(
        `<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:60pt;font-weight:700;color:#fff">Thank you</div>`,
        'background:linear-gradient(135deg,#1d3461,#2f6fdf)'
      ),
    ];
    const css = `@page { size: 13.333in 7.5in; margin: 0; } body{counter-reset:s} .slide{width:13.333in;height:7.5in;position:relative;overflow:hidden;page-break-after:always;padding:0.6in 0.8in;counter-increment:s} .slide:last-child{page-break-after:auto} .slide h1{font-size:36pt;border-bottom:3pt solid #2f6fdf;padding-bottom:6pt;margin-bottom:0.3in} .big{font-size:22pt;line-height:1.6} .sn{position:absolute;right:0.3in;bottom:0.2in;font-size:10pt;color:#889} .sn::after{content:counter(s)}`;
    const bytes = await htmlToPdf(
      doc(slides.join(''), { title: 'Q1 Planning Kick-off', css }),
      {
        cssPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        meta: { title: 'Q1 Planning Kick-off', author: 'Lumen Ridge Software' },
      }
    );
    c.write('documents/slide-deck-16x9.pdf', bytes, {
      desc: `${slides.length} landscape 16:9 slides (13.33 x 7.5 in): full-bleed photo, bullets, charts, quote cards, table, gradient backgrounds, slide numbers.`,
      tools: [
        'n-up / handouts',
        'PDF to PowerPoint',
        'PDF to images',
        'print fit',
        'compress',
        'rotate',
        'add page numbers',
      ],
      expect: { pages: slides.length, textPages: [1] },
    });
  }

  // Wide spreadsheet-like table
  {
    const r = rng(99);
    const cols = [
      'Order ID',
      'Date',
      'Region',
      'Rep',
      'Customer',
      'SKU',
      'Category',
      'Qty',
      'Unit $',
      'Discount',
      'Net $',
      'Tax $',
      'Freight $',
      'Total $',
      'Margin %',
      'Status',
      'Ship date',
      'Carrier',
    ];
    let rows = '';
    let total = 0;
    for (let i = 0; i < 240; i++) {
      const qty = r.int(1, 300);
      const unit = r.int(2, 450) + r.int(0, 99) / 100;
      const disc = r.pick([0, 0, 0.05, 0.1, 0.15]);
      const net = qty * unit * (1 - disc);
      const tax = net * 0.07;
      const fr = r.int(0, 250);
      const tot = net + tax + fr;
      total += tot;
      const d = new Date(Date.UTC(2025, 0, 1 + i));
      rows += `<tr><td>SO-${100000 + i * 13}</td><td>${d.toISOString().slice(0, 10)}</td><td>${r.pick(['North', 'South', 'East', 'West'])}</td><td>${contact(i).name.split(' ')[0]}</td><td>${esc(COMPANIES[i % COMPANIES.length].split(' ')[0])}</td><td>SKU-${r.int(1000, 9999)}</td><td>${r.pick(['Hardware', 'Software', 'Services', 'Supplies'])}</td><td class="num">${qty}</td><td class="num">${unit.toFixed(2)}</td><td class="num">${(disc * 100).toFixed(0)}%</td><td class="num">${net.toFixed(2)}</td><td class="num">${tax.toFixed(2)}</td><td class="num">${fr.toFixed(2)}</td><td class="num">${tot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td class="num">${r.int(5, 62)}.${r.int(0, 9)}</td><td>${r.pick(['Shipped', 'Open', 'Back-ordered', 'Cancelled'])}</td><td>${new Date(d.getTime() + r.int(1, 9) * 864e5).toISOString().slice(0, 10)}</td><td>${r.pick(['Carrier A', 'Carrier B', 'Freight Co', 'Pickup'])}</td></tr>`;
    }
    const body = `<h1 style="font-size:16pt">Sales orders FY2025 — export</h1><table style="font-size:7.5pt"><thead><tr>${cols.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody><tfoot><tr><th colspan="13">Grand total</th><th class="num">${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</th><th colspan="4"></th></tr></tfoot></table>`;
    const bytes = await htmlToPdf(doc(body, { title: 'Sales orders FY2025' }), {
      pageSize: 'A3',
      landscape: true,
      footer: footerPageNum('Sales orders FY2025 (fictional data)'),
      margins: { top: 0.4, bottom: 0.6, left: 0.4, right: 0.4 },
      meta: { title: 'Sales orders FY2025', author: 'Finance' },
    });
    c.write('documents/wide-spreadsheet-a3-landscape.pdf', bytes, {
      desc: 'A3 landscape table export: 18 columns x 240 rows, header row repeated on every page, totals row, dates in ISO format.',
      tools: [
        'PDF to Excel / extract tables',
        'resize to Letter/A4',
        'split',
        'find numbers',
        'n-up',
        'print fit',
      ],
      expect: { pages: null, textPages: [0] },
    });
  }

  // Form letters
  {
    const p = prose(55);
    const letters = Array.from({ length: 6 }, (_, i) => {
      const to = contact(i + 8);
      return `<div class="page" style="padding-top:0.2in">${logoSvg('Quillstone Publishing', 280)}<div class="small muted">19 Beacon Row · Salem, MA 01970 · (555) 013-7788</div><div style="margin-top:36pt">January ${5 + i}, 2026</div><div style="margin-top:18pt">${esc(to.name)}<br>${esc(to.street)}<br>${esc(to.city)}</div><p style="margin-top:18pt"><b>Re: Your manuscript submission #QS-${2026}${String(i + 1).padStart(4, '0')}</b></p><p>Dear ${esc(to.name.split(' ')[0])},</p><p>${esc(p.paragraph(3, 4))}</p><p>${esc(p.paragraph(3, 5))}</p><p>${esc(p.paragraph(2, 3))}</p><p>Sincerely,</p><div style="font-family:'Segoe Script','Ink Free',cursive;font-size:20pt;color:#1a2a8a;margin:6pt 0">Daniel Mercer</div><p>Daniel Mercer<br>Acquisitions Editor</p></div>`;
    });
    const bytes = await htmlToPdf(
      doc(letters.join(''), {
        title: 'Form letters',
        css: 'body{font-family:Georgia,serif;font-size:11pt}',
      }),
      {
        margins: { top: 0.8, bottom: 0.8, left: 1, right: 1 },
        meta: {
          title: 'Form letters (mail merge)',
          author: 'Quillstone Publishing Ltd.',
        },
      }
    );
    c.write('documents/form-letters-mail-merge.pdf', bytes, {
      desc: 'Six one-page mail-merge letters to different (fictional) recipients with a script-font signature.',
      tools: [
        'split every page',
        'split by text/pattern',
        'find & redact names/addresses',
        'extract pages',
        'batch',
      ],
      expect: { pages: 6, textPages: [0, 5] },
    });
  }

  // Bank statement
  {
    const r = rng(404);
    let bal = 8423.17;
    const tx = [];
    const memos = [
      'POS PURCHASE GROCER #221',
      'ACH DEPOSIT PAYROLL HARBORVIEW',
      'ONLINE TRANSFER TO SAVINGS 4821',
      'CHECK #1043',
      'ATM WITHDRAWAL 88 OLD MILL RD',
      'CARD PURCHASE STREAMING SVC',
      'UTILITY PAYMENT GAS & ELEC',
      'ZELLE TO JORDAN OKAFOR',
      'INTEREST PAYMENT',
      'MORTGAGE PAYMENT EXAMPLE HOME LOANS',
      'REFUND ONLINE STORE',
      'MONTHLY SERVICE FEE',
    ];
    for (let i = 0; i < 96; i++) {
      const memo = r.pick(memos);
      const credit = /DEPOSIT|INTEREST|REFUND/.test(memo);
      const amt = credit
        ? r.int(10, 3200) + r.int(0, 99) / 100
        : -(r.int(3, 900) + r.int(0, 99) / 100);
      bal += amt;
      const d = new Date(Date.UTC(2025, 11, 1 + Math.floor(i / 3.2)));
      tx.push(
        `<tr><td>${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}/2025</td><td>${memo}</td><td class="num">${amt < 0 ? money(-amt) : ''}</td><td class="num">${amt > 0 ? money(amt) : ''}</td><td class="num">${money(bal)}</td></tr>`
      );
    }
    const who = contact(3);
    const body = `<div style="display:flex;justify-content:space-between">${logoSvg('First Example Bank', 150)}<div class="small" style="text-align:right">Statement period<br><b>12/01/2025 – 12/31/2025</b><br>Page header account: ••••4821</div></div>
    <div style="display:flex;gap:30pt;margin:16pt 0"><div>${esc(who.name)}<br>${esc(who.street)}<br>${esc(who.city)}</div><div class="small">Account number: <b>0004 5512 4821</b><br>Routing number: 110000000<br>IBAN (intl.): GB82 WEST 1234 5698 7654 32<br>Customer ID: CUST-77-102938<br>Phone: 1-555-010-2000</div></div>
    <table style="width:60%"><tr><td>Beginning balance</td><td class="num">${money(8423.17)}</td></tr><tr><td>Deposits & credits</td><td class="num">—</td></tr><tr><td>Withdrawals & debits</td><td class="num">—</td></tr><tr><th>Ending balance</th><th class="num">${money(bal)}</th></tr></table>
    <h2>Transactions</h2><table class="small"><thead><tr><th>Date</th><th>Description</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>${tx.join('')}</tbody></table>
    <p class="small muted" style="margin-top:12pt">Questions about your statement? Call 1-555-010-2000 or write to support@bank.example.com. This is a fictional statement for software testing.</p>`;
    const bytes = await htmlToPdf(
      doc(body, { title: 'Account statement December 2025' }),
      {
        footer: footerPageNum('First Example Bank · Account ••••4821'),
        margins: { bottom: 0.7 },
        meta: {
          title: 'Account statement — December 2025',
          author: 'First Example Bank',
        },
      }
    );
    c.write('documents/bank-statement.pdf', bytes, {
      desc: 'Three-page bank statement: account/routing/IBAN numbers, 96 dated transactions with running balance, phone numbers and email.',
      tools: [
        'redact (account numbers, names)',
        'find & redact patterns',
        'PDF to Excel',
        'compare',
        'sign',
      ],
      expect: {
        pages: null,
        textIncludes: ['0004 5512 4821', 'GB82 WEST 1234 5698 7654 32'],
      },
    });
  }

  // Receipt 80 mm
  {
    const r = rng(8);
    let sum = 0;
    const items = Array.from({ length: 34 }, (_, i) => {
      const v = r.int(1, 30) + r.int(0, 99) / 100;
      sum += v;
      return `<tr><td>${esc(['Oat milk 1L', 'Sourdough loaf', 'Bananas 1kg', 'Coffee beans 250g', 'Eggs x12', 'Tomatoes', 'Olive oil 500ml', 'Pasta 500g', 'Cheddar 200g', 'Apples 1kg'][i % 10])}</td><td class="num">${v.toFixed(2)}</td></tr>`;
    }).join('');
    const body = `<div style="text-align:center;font-weight:bold;font-size:13pt">SAFFRON &amp; SAGE MARKET</div><div style="text-align:center">5 Kestrel Lane, Fairview OR<br>Tel (555) 016-4400<br>01/05/2026 09:41  Till 3  #004417</div><hr><table style="font-size:9pt">${items}</table><hr><table style="font-size:10pt"><tr><td>SUBTOTAL</td><td class="num">${sum.toFixed(2)}</td></tr><tr><td>TAX 0%</td><td class="num">0.00</td></tr><tr><th>TOTAL</th><th class="num">${sum.toFixed(2)}</th></tr><tr><td>VISA ************1111</td><td class="num">${sum.toFixed(2)}</td></tr></table><hr><div style="text-align:center">THANK YOU!<br>Returns within 30 days with receipt.<br>*** CUSTOMER COPY ***</div>`;
    const bytes = await htmlToPdf(
      doc(body, {
        title: 'Receipt',
        css: 'body{font-family:Consolas,monospace;font-size:9pt} td,th{border:none;padding:1pt 0;background:none!important} hr{border:none;border-top:1px dashed #000}',
      }),
      {
        pageSize: { width: 3.15, height: 11 },
        margins: { top: 0.15, bottom: 0.15, left: 0.12, right: 0.12 },
        meta: { title: 'Receipt #004417' },
      }
    );
    c.write('documents/receipt-80mm.pdf', bytes, {
      desc: 'A narrow 80 mm (3.15 in) till receipt in a monospace font; a very tall, thin page.',
      tools: ['resize/fit to A4', 'n-up', 'OCR comparison', 'print'],
      expect: { pages: null, textPages: [0] },
    });
  }

  // Certificate
  {
    const body = `<div style="position:absolute;inset:0.35in;border:10pt double #b08d2f;padding:0.6in;text-align:center;font-family:Georgia,serif"><div style="font-size:14pt;letter-spacing:4pt;color:#b08d2f">CERTIFICATE OF COMPLETION</div><div style="font-size:12pt;margin-top:24pt">This certifies that</div><div style="font-family:'Segoe Script','Ink Free',cursive;font-size:40pt;margin:12pt 0;color:#13213c">Sofia Marchetti</div><div style="font-size:13pt">has completed the course <b>Advanced Warehouse Safety (40 hours)</b><br>with distinction on January 5, 2026.</div><svg width="120" height="120" viewBox="0 0 120 120" style="margin-top:20pt"><circle cx="60" cy="60" r="52" fill="#d4af37"/><circle cx="60" cy="60" r="44" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 3"/><text x="60" y="66" text-anchor="middle" font-size="16" fill="#fff" font-family="Georgia">SEAL</text></svg><div style="display:flex;justify-content:space-around;margin-top:10pt"><div style="border-top:1px solid #000;width:2.5in;padding-top:3pt">Instructor</div><div style="border-top:1px solid #000;width:2.5in;padding-top:3pt">Programme Director</div></div><div class="small muted" style="margin-top:12pt">Certificate ID CERT-2026-55821 · verify at https://certs.example.org/CERT-2026-55821</div></div>`;
    const bytes = await htmlToPdf(
      doc(body, {
        title: 'Certificate of Completion',
        css: '@page{size:A4 landscape;margin:0} body{height:100vh;position:relative}',
      }),
      {
        cssPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        meta: { title: 'Certificate of Completion — Sofia Marchetti' },
      }
    );
    c.write('documents/certificate-a4-landscape.pdf', bytes, {
      desc: 'Single A4 landscape certificate with a double border, script name, vector seal and signature lines.',
      tools: [
        'fill & sign',
        'add image/signature',
        'flatten',
        'PDF to image',
        'print',
      ],
      expect: { pages: 1, textPages: [0] },
    });
  }
}
