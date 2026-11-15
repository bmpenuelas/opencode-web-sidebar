export interface TrackedIframePathDecision {
  accept: boolean;
  completesWorkspaceLaunch: boolean;
}

export function encodeOpenCodeRouteSegment(value: string): string {
  return Buffer.from(value, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** The query parameter the injected v2 bootstrap reads the workspace folder from. */
export const V2_WORKSPACE_PARAM = 'ocWorkspace';

/**
 * v1 opens a folder through its `/:dir/session` route. v2 has no such route (it
 * fails with "Unrecognised route!"), so the folder rides on the home URL and the
 * injected bootstrap turns it into a project and a new draft.
 */
export function getWorkspaceSessionPath(workspaceFolder: string, version: 'v1' | 'v2' = 'v1'): string {
  if (!workspaceFolder) {
    return '';
  }
  const segment = encodeOpenCodeRouteSegment(workspaceFolder);
  return version === 'v2' ? `/?${V2_WORKSPACE_PARAM}=${segment}` : `/${segment}/session`;
}

export function decideTrackedIframePath(
  path: string,
  workspaceLaunchPending: boolean,
  workspaceLaunchPath: string,
): TrackedIframePathDecision {
  if (!isRelativeAppPath(path)) {
    return { accept: false, completesWorkspaceLaunch: false };
  }
  if (!workspaceLaunchPending) {
    return { accept: true, completesWorkspaceLaunch: false };
  }
  // The new UI can briefly restore its persisted home/tabs route before it
  // turns the legacy workspace URL into a draft. Keep the launch authoritative
  // until that draft or a concrete session is visible.
  if (path === workspaceLaunchPath) {
    return { accept: true, completesWorkspaceLaunch: false };
  }
  if (isNewSessionDraftPath(path) || isConcreteSessionPath(path)) {
    return { accept: true, completesWorkspaceLaunch: true };
  }
  // v2 shows its home page while the bootstrap prepares the draft. Sending it back to
  // the launch URL then would start the bootstrap over, so let it be.
  if (isV2LaunchPath(workspaceLaunchPath) && new URL(path, 'http://opencode.local').pathname === '/') {
    return { accept: true, completesWorkspaceLaunch: false };
  }
  return { accept: false, completesWorkspaceLaunch: false };
}

function isV2LaunchPath(value: string): boolean {
  if (!value) {
    return false;
  }
  const url = new URL(value, 'http://opencode.local');
  return url.pathname === '/' && url.searchParams.has(V2_WORKSPACE_PARAM);
}

function isRelativeAppPath(value: string): boolean {
  if (!value.startsWith('/') || value.startsWith('//')) {
    return false;
  }
  try {
    const url = new URL(value, 'http://opencode.local');
    return url.origin === 'http://opencode.local';
  } catch {
    return false;
  }
}

function isNewSessionDraftPath(value: string): boolean {
  const url = new URL(value, 'http://opencode.local');
  return url.pathname === '/new-session' && !!url.searchParams.get('draftId');
}

function isConcreteSessionPath(value: string): boolean {
  const pathname = new URL(value, 'http://opencode.local').pathname;
  return /^\/server\/[^/]+\/session\/[^/]+$/.test(pathname)
    || /^\/[^/]+\/session\/[^/]+$/.test(pathname);
}
