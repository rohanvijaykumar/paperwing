/**
 * Policies (an organization's locked settings, desktop/policy.cjs): the
 * page follows the ones the desktop app passes it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as any).__PAPERWING_VERSION__ = '1.2.0';
(globalThis as any).__PAPERWING_REPO__ = 'owner/paperwing';

/** The page's modules with the desktop app passing `policies` */
async function withPolicies(policies: object | undefined) {
  vi.resetModules();
  const checkUpdate = vi.fn().mockResolvedValue({
    auto: false,
    platform: 'darwin',
    arch: 'arm64',
  });
  vi.doMock('../acro/desktop', () => ({
    desktop: policies === undefined ? undefined : { policies, checkUpdate },
  }));
  return {
    checkUpdate,
    policy: await import('../acro/policy'),
    updates: await import('../acro/updates'),
  };
}

afterEach(() => {
  vi.doUnmock('../acro/desktop');
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('which policies the page sees', () => {
  it('none in the browser, or when none is set', async () => {
    for (const p of [undefined, {}]) {
      const { policy } = await withPolicies(p);
      expect(policy.updatesManaged).toBe(false);
      expect(policy.reportsOff).toBe(false);
      expect(policy.anyManaged).toBe(false);
    }
  });
  it('each one only when it is true', async () => {
    const { policy } = await withPolicies({
      DisableUpdateChecks: true,
      DisableReportProblem: false,
    });
    expect(policy.updatesManaged).toBe(true);
    expect(policy.reportsOff).toBe(false);
    expect(policy.anyManaged).toBe(true);
    const other = await withPolicies({ DisableReportProblem: true });
    expect(other.policy.updatesManaged).toBe(false);
    expect(other.policy.reportsOff).toBe(true);
    expect(other.policy.anyManaged).toBe(true);
  });
  it("can't be changed by the page", async () => {
    const { policy } = await withPolicies({ DisableUpdateChecks: true });
    expect(Object.isFrozen(policy.policies)).toBe(true);
  });
});

describe('update checks turned off by a policy', () => {
  beforeEach(() => localStorage.clear());

  it('Check for updates says so, and nothing is asked of GitHub or the app', async () => {
    const { updates, checkUpdate } = await withPolicies({
      DisableUpdateChecks: true,
    });
    const fetch = vi.spyOn(globalThis, 'fetch');
    const toast = vi.fn();
    await updates.checkForUpdates(toast, true);
    expect(toast).toHaveBeenCalledWith(
      'Updates are managed by your organization.'
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(checkUpdate).not.toHaveBeenCalled();
    // (the checks on their own say nothing)
    toast.mockClear();
    await updates.checkForUpdates(toast);
    expect(toast).not.toHaveBeenCalled();
  });

  it('no checks at launch or every two hours', async () => {
    vi.useFakeTimers();
    const { updates } = await withPolicies({ DisableUpdateChecks: true });
    const fetch = vi.spyOn(globalThis, 'fetch');
    updates.scheduleUpdateCheck(vi.fn());
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(3 * 3600_000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a newer version found before the policy no longer shows', async () => {
    localStorage.setItem(
      'paperwing:availableUpdate',
      JSON.stringify({ version: '9.0.0', page: 'x', download: null })
    );
    const managed = await withPolicies({ DisableUpdateChecks: true });
    expect(managed.updates.knownUpdate()).toBeNull();
    // (without the policy, it does: the test above is about the policy)
    localStorage.setItem(
      'paperwing:availableUpdate',
      JSON.stringify({ version: '9.0.0', page: 'x', download: null })
    );
    const free = await withPolicies({});
    expect(free.updates.knownUpdate()?.version).toBe('9.0.0');
  });

  it('without the policy, checks run as before', async () => {
    const { updates, checkUpdate } = await withPolicies({});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ tag_name: 'v1.2.0', html_url: 'x' }))
    );
    const toast = vi.fn();
    await updates.checkForUpdates(toast, true);
    expect(checkUpdate).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("You're up to date (version 1.2.0)");
  });
});
