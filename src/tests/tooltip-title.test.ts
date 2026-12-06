import { describe, expect, it } from 'vitest';
import { initTooltips } from '../reskin/tooltip';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('tooltips follow a title that changes', () => {
  it('a cleared title clears the tooltip text it was moved into', async () => {
    initTooltips();
    const run = document.createElement('button');
    run.textContent = 'Protect';
    run.title = 'Fill in Password to open first';
    document.body.append(run);
    await tick();
    expect(run.getAttribute('data-tip')).toBe('Fill in Password to open first');
    expect(run.hasAttribute('title')).toBe(false);

    run.title = '';
    await tick();
    expect(run.hasAttribute('data-tip')).toBe(false);
    expect(run.hasAttribute('title')).toBe(false);

    run.title = 'Something else first';
    await tick();
    expect(run.getAttribute('data-tip')).toBe('Something else first');
  });

  it('data-tip="none" stays off', async () => {
    initTooltips();
    const b = document.createElement('button');
    b.setAttribute('data-tip', 'none');
    b.title = '';
    document.body.append(b);
    await tick();
    expect(b.getAttribute('data-tip')).toBe('none');
  });
});
