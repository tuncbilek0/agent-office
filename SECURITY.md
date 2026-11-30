# Security Policy

Agent Office can start Claude Code in your project folders and shows the contents of your Claude conversations, so security reports are taken seriously.

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | Yes |

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report privately through GitHub: [Security → Report a vulnerability](https://github.com/tuncbilek0/agent-office/security/advisories/new).

Please include:

- what an attacker could do and under which conditions
- steps to reproduce or a proof of concept
- the Agent Office commit or version you tested

You can expect a first answer within 7 days. Once a fix is released, you'll be credited in the advisory unless you'd rather stay anonymous.

## Security model

In scope:

- Any way for a website, another user on the network, or a file in a project folder to make the server start a task, read session data, or read files outside the UI allow-list
- Bypasses of the `127.0.0.1` binding, the Host-header check, or the `x-ajan-ofisi` header requirement
- Cross-site scripting in the UI through session titles, prompts, replies or folder names

Out of scope:

- Actions you take yourself in the UI, such as starting an edit-mode task
- Behaviour of Claude Code or the Claude desktop app themselves (report those to Anthropic)
- Anyone who already has access to your user account on the machine
