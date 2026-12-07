import { describe, expect, it } from 'vitest';
import { infoContent } from '../acro/tools/panel';

describe('a tool’s results in Paperwing’s panel (infoContent)', () => {
  it('keeps badges side by side apart', () => {
    const box = infoContent(
      '<div><p>Valid Signature</p><div><span class="rounded">Full Coverage</span><span class="rounded">Trusted</span></div></div>'
    );
    expect(box?.textContent).toContain('Full Coverage · Trusted');
  });

  it('adds nothing where the page already has a space', () => {
    const box = infoContent('<div><span>Pages</span> <span>3</span></div>');
    expect(box?.textContent).toBe('Pages 3');
  });

  it('shows nothing for an empty result', () => {
    expect(infoContent('<div>  </div>')).toBeNull();
  });
});
