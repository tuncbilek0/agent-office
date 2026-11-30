# Agent Office

[![CI](https://github.com/tuncbilek0/agent-office/actions/workflows/ci.yml/badge.svg)](https://github.com/tuncbilek0/agent-office/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**A pixel-art office for your Claude desktop sessions.** Every project folder becomes a room, every Claude Code conversation becomes an agent at a desk. At a glance you see who is working, who is waiting for your answer and who has gone to sleep, and you can hand out new tasks without switching windows.

![Agent Office at night: project rooms, a shared room for chats outside any project, and agents at their desks](docs/screenshots/office-night.png)

> **Unofficial project.** Agent Office is not affiliated with or endorsed by Anthropic. It reads files the Claude desktop app keeps on your computer; their format is undocumented and can change with any app update.

> **UI language:** the interface is currently in Turkish ("Ajan Ofisi" means "Agent Office"). An English interface is the first item on the [roadmap](#roadmap), and help is welcome.

## Features

- **Rooms per project.** Each folder in your projects directory is a room. Conversations outside it share a common room.
- **Live agent status.** Agents are *working*, *waiting for you*, *idle* or *asleep*, based on the session's transcript. The ones waiting for your reply are collected in an inbox.
- **Agent detail panel.** Last prompt, last reply, today's hourly activity, tools used today and published artifacts.
- **Hand out tasks.** Send a prompt to any project from the office. Tasks run through the Claude Code CLI (`claude -p`) in *plan* mode (read-only) or *edit* mode (`acceptEdits`), stream their steps back and can be continued later. A task given to an existing desktop session forks it, so the original conversation is left untouched.
- **Git at a glance.** Branch, number of changed files and today's commits for every room.
- **Daily report.** What every agent worked on today, copyable as text.
- **Privacy mode (H).** Swaps real names for pseudonyms and blurs prompts and replies, for screenshots and screen recordings. The screenshots in this README were taken in privacy mode.
- **Presentation mode (P),** command palette (Ctrl+K), minimap, follow-an-agent camera, day/night lighting that follows the clock, sound and desktop notifications.
- **Custom rooms** with your own agents, defined in `config.json`.
- **Zero dependencies.** One Node.js file serves everything; no `npm install`.

| Daytime office | Agent panel |
|---|---|
| ![Daytime office with project rooms and a meeting room](docs/screenshots/office-day.png) | ![Agent detail panel with last request, report, activity chart and tools](docs/screenshots/agent-panel.png) |

## Requirements

- **Windows 10 or 11.** Session discovery, the login helper and "open folder" use Windows paths and tools. macOS and Linux support is on the roadmap.
- **Node.js 20** or newer
- **Claude desktop app** with Claude Code sessions
- To hand out tasks: the Claude Code CLI, signed in once. Run `Claude Giris.cmd`, type `/login`, confirm in the browser, then `/exit`.

## Quick start

```powershell
git clone https://github.com/tuncbilek0/agent-office.git
cd agent-office
node server.js
```

Open <http://127.0.0.1:4747>.

On Windows you can also:

- double-click `Ajan Ofisi.cmd` to start the server and open the browser, or
- run `kurulum.ps1` once to generate the pixel icon and put an **Ajan Ofisi** shortcut on your desktop. The shortcut starts the server in the background (via `Ajan Ofisi.vbs`) and opens the office as an app window.

## Configuration

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `AGENT_OFFICE_PROJECTS_ROOT` | `~/Projects` | Folder whose subfolders become rooms |
| `PORT` | `4747` | Port the server listens on (always `127.0.0.1`) |
| `CLAUDE_EXE` | newest `claude.exe` inside the Claude app's data folder, else `claude` on `PATH` | Claude Code executable used for tasks |

### `config.json`

Optional. Copy [`config.example.json`](config.example.json) to `config.json` next to `server.js`. It is re-read on every refresh, so no restart is needed.

| Key | Type | Purpose |
|---|---|---|
| `projectsRoot` | string | Same as `AGENT_OFFICE_PROJECTS_ROOT`; the environment variable wins |
| `showArchived` | boolean | Also show archived desktop sessions |
| `hiddenRooms` | string[] | Folder names to leave out of the office |
| `customRooms` | object[] | Extra rooms with hand-made agents (see below) |

A custom room has `id`, `name`, an optional `dir` (needed if you want to give its agents tasks), optional `size: "buyuk"` (large) and `style: "sinif"` (classroom layout), and a list of `agents`. Each agent has a `title`, and optionally `short`, `role`, `shirt` and `hair` colours, and `glasses`.

`config.json` is git-ignored because it usually holds real names and paths.

## How it works

```
Claude desktop app data                       Claude Code transcripts
%LOCALAPPDATA%\Claude-Data\*\                 ~/.claude/projects/*/<session>.jsonl
  claude-code-sessions\*\*\local_*.json                    │
  (title, folder, last activity)                           │  last 768 KB, up to 16 MB
                │                                          │
                └──────────────┐          ┌────────────────┘
                               ▼          ▼
                     server.js  (Node http, no dependencies, 127.0.0.1 only)
                       · rooms  = subfolders of the projects root (+ git info)
                       · agents = desktop sessions + their transcript summary
                       · events = status changes, kept in olaylar.json
                       · tasks  = `claude -p … --output-format stream-json`, kept in gorevler.json
                               │
                     GET /api/state every few seconds
                               ▼
                     Browser:  office.js  (canvas pixel office)
                               app.js     (panels, inbox, tasks, report, settings)
```

### HTTP API

All endpoints listen on `127.0.0.1` only.

| Method | Path | Body | Purpose |
|---|---|---|---|
| GET | `/api/ping` | | Health check |
| GET | `/api/state` | | Rooms, agents, events and tasks |
| POST | `/api/task` | `{ roomId?, agentId?, prompt, mode: "plan" \| "edit", continueTaskId? }` | Start or continue a task |
| POST | `/api/task/stop` | `{ id }` | Stop a running task |
| POST | `/api/login` | | Open the Claude Code login window |
| POST | `/api/open` | `{ roomId }` | Open the room's folder in Explorer |

POST requests must carry the header `x-ajan-ofisi: 1`.

## Security and privacy

Agent Office can start Claude Code in your project folders, so it is built to be reachable only from your own browser:

- The server binds to `127.0.0.1`, never to your network.
- Requests whose `Host` header isn't `127.0.0.1`, `localhost` or `[::1]` are refused. This blocks DNS-rebinding attacks from malicious websites.
- Write endpoints require a custom header. Browsers won't send it cross-site without a CORS preflight, which the server never approves.
- Only `index.html` and plain `.js`, `.css` and `.ico` files from the app folder are served.
- Edit-mode tasks can change files in the chosen project. Use plan mode when you only want analysis.

Nothing is sent anywhere except the tasks you start yourself, which go through Claude Code. The UI loads two fonts from Google Fonts.

`olaylar.json` (event history), `gorevler.json` (task history) and `config.json` stay on your machine and are git-ignored. Please report vulnerabilities privately; see [SECURITY.md](SECURITY.md).

## Development

```powershell
npm run check   # syntax check of server.js, app.js and office.js
npm test        # integration tests: starts the server against a fake home folder
```

The tests create a temporary Claude data folder with one fake session and transcript, then check the API, the Host-header and custom-header protections, and the static file allow-list. CI runs them on Windows and Ubuntu with Node.js 20, 22 and 24.

## Roadmap

1. English interface, with Turkish kept as a second language
2. macOS and Linux support (session discovery paths, opening folders)
3. Demo mode with sample data, so the office can be tried without Claude installed
4. `npx agent-office`

Ideas and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Ramazan Tunçbilek · [RTechOn](https://rtechon.com)
