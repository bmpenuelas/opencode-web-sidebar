import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  OPENCODE_PROJECT_BOOTSTRAP_SCRIPT,
  OPENCODE_SERVER_STATE_KEY,
  OPENCODE_V2_WORKSPACE_SCRIPT,
} from './OpenCodeProjectBootstrap';
import { encodeOpenCodeRouteSegment } from './WorkspaceNavigation';

function runBootstrap(pathname: string, initialState?: unknown): Map<string, string> {
  const values = new Map<string, string>();
  if (initialState !== undefined) {
    values.set(OPENCODE_SERVER_STATE_KEY, JSON.stringify(initialState));
  }
  const window = {
    location: { pathname },
    localStorage: {
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        values.set(key, value);
      },
    },
  };
  const source = OPENCODE_PROJECT_BOOTSTRAP_SCRIPT
    .replace(/^<script>\s*/, '')
    .replace(/\s*<\/script>$/, '');
  runInNewContext(source, {
    window,
    Uint8Array,
    TextDecoder,
    atob,
  });
  return values;
}

test('registers an unseen compatibility-route workspace before OpenCode starts', () => {
  const directory = 'C:\\Users\\demo\\new workspace';
  const pathname = `/${encodeOpenCodeRouteSegment(directory)}/session`;
  const values = runBootstrap(pathname, {
    list: [],
    projects: {
      local: [{ worktree: 'C:\\Users\\demo\\existing', expanded: false }],
    },
    lastProject: { local: 'C:\\Users\\demo\\existing' },
    recentlyClosed: { local: [directory] },
    untouched: { value: true },
  });
  const state = JSON.parse(values.get(OPENCODE_SERVER_STATE_KEY) ?? '{}');

  strictEqual(state.projects.local[0].worktree, directory);
  strictEqual(state.projects.local[0].expanded, true);
  strictEqual(state.projects.local[1].worktree, 'C:\\Users\\demo\\existing');
  strictEqual(state.lastProject.local, directory);
  strictEqual(state.recentlyClosed.local.length, 0);
  strictEqual(state.untouched.value, true);
});

test('does not duplicate a workspace already recorded with slash variations', () => {
  const directory = 'C:\\Users\\demo\\project\\';
  const pathname = `/${encodeOpenCodeRouteSegment(directory)}/session`;
  const values = runBootstrap(pathname, {
    projects: {
      local: [{ worktree: 'C:/Users/demo/project', expanded: false }],
    },
  });
  const state = JSON.parse(values.get(OPENCODE_SERVER_STATE_KEY) ?? '{}');

  strictEqual(state.projects.local.length, 1);
  strictEqual(state.lastProject.local, directory);
});

test('supports UTF-8 workspace paths and ignores unrelated routes', () => {
  const directory = '/home/demo/\u00e9tude';
  const route = `/${encodeOpenCodeRouteSegment(directory)}/session`;
  const registered = runBootstrap(route);
  const state = JSON.parse(registered.get(OPENCODE_SERVER_STATE_KEY) ?? '{}');
  strictEqual(state.projects.local[0].worktree, directory);

  const ignored = runBootstrap('/new-session?draftId=draft_123');
  strictEqual(ignored.has(OPENCODE_SERVER_STATE_KEY), false);
});

interface V2Run {
  values: Map<string, string>;
  requests: string[];
  clicks: number;
}

function runV2Bootstrap(
  url: string,
  options: { initialState?: unknown; status?: number; project?: unknown; hostname?: string } = {},
): V2Run {
  const parsed = new URL(url, `http://${options.hostname ?? '127.0.0.1'}:4098`);
  const values = new Map<string, string>();
  if (options.initialState !== undefined) {
    values.set(OPENCODE_SERVER_STATE_KEY, JSON.stringify(options.initialState));
  }
  const run: V2Run = { values, requests: [], clicks: 0 };
  class FakeXhr {
    status = 0;
    responseText = '';
    private url = '';
    open(_method: string, target: string) { this.url = target; }
    setRequestHeader() { /* not needed */ }
    send() {
      run.requests.push(this.url);
      this.status = options.status ?? 200;
      this.responseText = JSON.stringify({ project: options.project ?? { id: 'prj_1' } });
    }
  }
  const button = { disabled: false, click() { run.clicks++; } };
  const window = {
    location: { pathname: parsed.pathname, search: parsed.search, hostname: parsed.hostname, origin: parsed.origin },
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    },
  };
  const document = {
    readyState: 'complete',
    documentElement: {},
    addEventListener() { /* already loaded */ },
    querySelector: (selector: string) => (selector === '[data-action="home-new-session"]' ? button : null),
  };
  class FakeObserver {
    observe() { /* the button is already there */ }
    disconnect() { /* nothing to stop */ }
  }
  const source = OPENCODE_V2_WORKSPACE_SCRIPT
    .replace(/^<script>\s*/, '')
    .replace(/\s*<\/script>$/, '');
  runInNewContext(source, {
    window, document, XMLHttpRequest: FakeXhr, MutationObserver: FakeObserver,
    URLSearchParams, Uint8Array, TextDecoder, atob, Date,
  });
  return run;
}

test('v2: opens the workspace folder as the last used project and starts a session', () => {
  const directory = '/home/demo/étude';
  const run = runV2Bootstrap(`/?ocWorkspace=${encodeOpenCodeRouteSegment(directory)}`, {
    initialState: { list: [], usedProjectIDs: { local: ['prj_old'] }, lastProjectID: { local: 'prj_old' }, untouched: true },
  });
  deepStrictEqual(run.requests, [`/api/location?location%5Bdirectory%5D=${encodeURIComponent(directory)}`]);
  const state = JSON.parse(run.values.get(OPENCODE_SERVER_STATE_KEY) ?? '{}');
  deepStrictEqual(state.usedProjectIDs.local, ['prj_old', 'prj_1']);
  strictEqual(state.lastProjectID.local, 'prj_1');
  strictEqual(state.untouched, true);
  strictEqual(run.clicks, 1);
});

test('v2: creates the stored state when the browser has none', () => {
  const run = runV2Bootstrap(`/?ocWorkspace=${encodeOpenCodeRouteSegment('C:\\work')}`);
  const state = JSON.parse(run.values.get(OPENCODE_SERVER_STATE_KEY) ?? '{}');
  deepStrictEqual(state.list, []);
  deepStrictEqual(state.usedProjectIDs, { local: ['prj_1'] });
});

test('v2: also records the project for a server reached under another host name', () => {
  const run = runV2Bootstrap(`/?ocWorkspace=${encodeOpenCodeRouteSegment('/w')}`, { hostname: 'box.example' });
  const state = JSON.parse(run.values.get(OPENCODE_SERVER_STATE_KEY) ?? '{}');
  strictEqual(state.lastProjectID.local, 'prj_1');
  strictEqual(state.lastProjectID['http://box.example:4098'], 'prj_1');
});

test('v2: leaves other pages and failed lookups alone', () => {
  for (const url of ['/', '/new-session?draftId=d1', `/${encodeOpenCodeRouteSegment('/w')}/session`]) {
    const run = runV2Bootstrap(url);
    strictEqual(run.requests.length, 0, url);
    strictEqual(run.clicks, 0, url);
  }
  const failed = runV2Bootstrap(`/?ocWorkspace=${encodeOpenCodeRouteSegment('/w')}`, { status: 401 });
  strictEqual(failed.values.has(OPENCODE_SERVER_STATE_KEY), false);
  strictEqual(failed.clicks, 0);
});
