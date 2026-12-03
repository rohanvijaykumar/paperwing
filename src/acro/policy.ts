/**
 * Policies: what an organization turned off on the computers it manages
 * (desktop/policy.cjs reads them; docs/ADMIN.md lists them). The desktop
 * app passes them to the page, which follows them; main.cjs enforces them
 * too. None in the browser.
 */
import { desktop } from './desktop';

export interface Policies {
  /** No update checks: the organization deploys updates itself */
  DisableUpdateChecks?: boolean;
  /** No Report a problem / Suggest a feature: nothing is sent */
  DisableReportProblem?: boolean;
}

export const policies: Readonly<Policies> = Object.freeze({
  ...(desktop?.policies ?? {}),
});

/** Update checks are the organization's: none from the app */
export const updatesManaged = policies.DisableUpdateChecks === true;

/** Reports are turned off: no way to write or send one */
export const reportsOff = policies.DisableReportProblem === true;

/** Any policy is set: About says so */
export const anyManaged = updatesManaged || reportsOff;

/** Where a setting is locked by a policy */
export const MANAGED = 'Managed by your organization.';
