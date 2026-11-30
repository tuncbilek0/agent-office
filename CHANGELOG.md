# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-01

First public release.

### Added

- Pixel-art office: project folders as rooms, Claude desktop sessions as agents
- Agent statuses (working, waiting for you, idle, asleep), inbox and activity feed
- Tasks through the Claude Code CLI in plan or edit mode, with streaming steps and continuation
- Git info per room, daily report, privacy mode, presentation mode, command palette, minimap, day/night lighting
- Custom rooms and agents from `config.json`
- `AGENT_OFFICE_PROJECTS_ROOT` environment variable
- Integration tests and CI on Windows and Ubuntu with Node.js 20, 22 and 24

### Security

- Requests with a Host header other than `127.0.0.1`, `localhost` or `[::1]` are refused (DNS-rebinding protection)
