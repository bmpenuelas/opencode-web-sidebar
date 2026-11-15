# OpenCode Sidebar GUI

Renders your [OpenCode](https://opencode.ai) web UI right inside VS Code's sidebar — connects to your server or starts a new one.

💫 Now automatically opens a new session in your working project folder when the sidebar initializes!

Works with both **OpenCode v2** and v1. Supports pairing link and server password. Also available on [Android](https://play.google.com/store/apps/details?id=com.logicedge.opencodemobile) and [iOS](https://apps.apple.com/app/id6787161501) for coding away from your computer:

[![install Android](media/install_google_play_color_light.png)](https://play.google.com/store/apps/details?id=com.logicedge.opencodemobile) [![install iOS](media/install_app_store_color_light.png)](https://apps.apple.com/app/id6787161501)

![screenshot](media/screenshot_0.png)

## Features

- 🖥️ **Sidebar webview** — loads the OpenCode web UI in the secondary sidebar panel
- 🛠️ **Multi-server support** — both local (can start the local server for you) and remote servers can be added and you can swtich between them
- 💉 **Fixes for narrow display (sidebar)** — auto-hides the sessions list when clicking one
- 🔔 **Status bar indicator** — shows connection state at a glance
- 🔗 **Pairing** — sign in to an OpenCode v2 server with a one-time link from `opencode pair`; the session renews itself
- 🚀 **Start/Stop server** — click a button to run `opencode serve` (v2) or `opencode web` (v1) if the server is not running, and sign in to it automatically; stop it when done
- 🔃 **Auto-reconnect** — automatically retries when the server is unreachable (with Cancel button)
- 🎨 **Theme sync** — follows VS Code's light/dark mode automatically
- 🔑 **Password support** — credentials stored securely in your OS keychain via VS Code SecretStorage
- 🔐 **Env var fallback** — reads `OPENCODE_PASSWORD` (v2) or `OPENCODE_SERVER_PASSWORD` if no password is stored
- 📁 **Open files** — open files in VS Code directly from the webview
- 🌐 **Proxy** — local proxy strips frame-blocking headers for seamless iframe embedding and prevents losing the cursor focus while typing in files
- 📍 **Workspace routing** — registers and opens the current VS Code folder through OpenCode's project URL, including folders never opened in the new web UI, and starts a fresh draft when the sidebar initializes or the workspace changes
- 🔗 **Remote SSH** — works with [VSCode Remote SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) via automatic port forwarding

## ❗ Important: requirements

❌ This extension does not include or install `opencode` ➡️ You need to have `opencode` already installed and configured.

- This extension can start the server for you on this machine ➡️ Click **Start & Connect** on the local server (or run **Start OpenCode Web Server**). For OpenCode v2 it runs `opencode serve --port 4096` and signs in with the password the server prints. It starts it only once and other windows can reuse it.
- To use a server you start yourself, anywhere (Local/LAN, Mac/Linux/Windows/WSL...), add it under **Servers** and sign in as described below.

### OpenCode v2 (default)

On the server's computer:

1. Let other devices reach it (only needed once, and only for servers on another machine or in WSL): `opencode service set hostname 0.0.0.0`
2. Show pairing links: `opencode pair` (this also starts OpenCode's background service)
3. In the sidebar, open **Servers**, paste one of the links into **Pairing link**, and click **SAVE**. Or run **OpenCode: Pair with OpenCode Server** from the Command Palette.

Pairing links last 5 minutes and work once. The session they give lasts 30 days, and the extension renews it while you use it. The link also fills in the server's address.

You can also start a server with `opencode serve --hostname 0.0.0.0 --port 4096` and enter the `server password` it prints instead of pairing. The username is always `opencode`.

ℹ️ If the link points at an address this machine can't reach (for example the internal address of WSL or Docker), choose it yourself: `opencode pair --url http://your-address:port`.

### OpenCode v1 (legacy)

Turn on **OpenCode v1** for the server in **Servers**. Servers you set up before v2 support stay v1.

`opencode web --port 4096` To start the web server for your machine only.

`opencode serve --hostname 0.0.0.0 --port 4096` To start the web server and make it reachable in your whole LAN.

<br/>

ℹ️ If you run the server on WSL or Linux, and run the extension on Windows, turn on **is WSL / Linux** for that server so workspace paths are converted.

For more server config info see the official docs for [OpenCode Web](https://opencode.ai/docs/web/).

## Commands

All commands are available via the Command Palette (`Ctrl+Shift+P`).

| Command | Description |
|---------|-------------|
| `OpenCode: Toggle Panel` | Open or close the sidebar panel |
| `OpenCode: Focus Panel` | Bring the sidebar panel into focus |
| `OpenCode: Close Panel` | Close the sidebar panel |
| `OpenCode: Pair with OpenCode Server` | Paste a link from `opencode pair` to sign in to an OpenCode v2 server |
| `OpenCode: Set Server Password` | Store the server password (and username, for v1 servers) |
| `OpenCode: Clear Server Password` | Remove stored credentials from the OS keychain |
| `OpenCode: Start OpenCode Web Server` | Start the web server process (hidden if server is already running) |
| `OpenCode: Stop OpenCode Web Server` | Stop the server process (only shown if the extension started it) |
| `OpenCode: Settings` | Open the extension's settings (also available as a gear icon in the panel title bar) |
| `OpenCode: Open File` | Open a file from the webview (used internally) |

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `opencode-web-sidebar.servers` | a v2 local server | Your servers. Each has `url`, `label`, `serverVersion` (`v2` or `v1`), `isWsl`, `serverCommand`, and more. Easier to edit under **Servers** in the panel |
| `opencode-web-sidebar.url` | `http://localhost:4096` | URL of the OpenCode web UI to embed (deprecated: use the servers list) |
| `opencode-web-sidebar.hideButton` | `false` | Hide the OpenCode icon from the editor title bar |
| `opencode-web-sidebar.autoReconnect` | `true` | Automatically retry when the server is unreachable |
| `opencode-web-sidebar.maxReconnectAttempts` | `0` | Maximum reconnection attempts (0 = unlimited) |
| `opencode-web-sidebar.serverCommand` | `opencode web --port 4096` | Shell command to start a v1 server (split by whitespace; deprecated: set `serverCommand` per server). v2 servers default to `opencode serve --port 4096` |
| `opencode-web-sidebar.workspacePathStyle` | `none` | Path translation mode for workspace folder (deprecated: use **is WSL / Linux** per server): `Do not translate` (pass raw path), `WSL / Linux` (convert `C:\...` to `/mnt/c/...` for WSL/Linux servers) |

## Panel controls

The panel has a **status bar** along the top:

- **Status dot** — green (connected), amber (starting / password required), red (disconnected / reconnecting)
- **Stop** — appears when the extension started the server; kills the process
- **Refresh** — reloads the iframe
- **Close** — closes the panel

The **panel title bar** (VS Code's built-in webview header) has a gear icon that opens the extension's settings.

### Connection states

| State | What you see |
|-------|-------------|
| Connected | Green dot, iframe loads your OpenCode UI |
| Pairing Required | Amber dot, steps to run `opencode pair` + "Paste Pairing Link" button (v2 servers) |
| Password Required | Amber dot, lock icon + "Login" button in the panel (v1 servers) |
| Wrong Server Version | Amber dot, the server is v1 but set up as v2 (or the other way round), with a button to switch |
| Disconnected | Red dot, "Start OpenCode Web Server" + "Settings" buttons |
| Starting... | Amber dot, spinner while the server process starts |
| Reconnecting... | Red dot, reconnection attempts with exponential backoff (1s → 2s → 4s → ... → 30s max); click **Cancel** to stop retrying |

### Authentication

OpenCode v2 servers always need you to sign in:

- Pair: run `opencode pair` on the server's computer, then run **`OpenCode: Pair with OpenCode Server`** (or use the **Pairing link** field under **Servers**) and paste a link.
- Or use the server password: run **`OpenCode: Set Server Password`**. The username is always `opencode`.
- When the extension starts `opencode serve` itself, it signs in with the password the server prints.

OpenCode v1 servers that are password-protected:

- Run **`OpenCode: Set Server Password`** from the Command Palette.
- Enter the username (defaults to `opencode`) and password.

Sessions and passwords are stored in your OS keychain via VS Code SecretStorage. Alternatively, set the `OPENCODE_PASSWORD` (v2) or `OPENCODE_SERVER_PASSWORD` environment variable and the extension will pick it up automatically.

## Contributing

PRs are welcome! If you'd like to contribute, please open an issue first to discuss the change.

### Development

1. Clone the repo and run `npm install`.
2. Open the project in VS Code.
3. Press `F5` to launch a new Extension Development Host window.
4. Run `npm run compile` to rebuild after editing TypeScript files, or `npm run watch` for auto-recompilation.
5. Check the **OpenCode Sidebar** output channel (View → Output) for debug logs.
