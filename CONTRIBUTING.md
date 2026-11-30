# Contributing to Agent Office

Thanks for your interest! Bug reports, ideas, translations and pull requests are all welcome.

## Getting started

1. Fork the repository and clone your fork.
2. Run `node server.js` and open <http://127.0.0.1:4747>.
3. Make your change. The browser picks up changes to `index.html`, `app.js`, `office.js` and `style.css` on its own; restart the server after changing `server.js`.
4. Run `npm run check` and `npm test`.
5. Open a pull request against `main` and fill in the template.

## Ground rules

- **No runtime dependencies.** Agent Office runs with plain Node.js and a browser, and that is a feature. If you think a dependency is worth it, open an issue first.
- **Keep the server local-only.** Don't bind to other interfaces or relax the Host-header and custom-header checks. See [SECURITY.md](SECURITY.md).
- **Protect people's data.** Never commit `config.json`, `olaylar.json`, `gorevler.json` or logs. Take screenshots with privacy mode on (press H).
- **Small, focused pull requests** are easier to review than large ones.
- **Tests:** if you change `server.js`, add or update a test in `test/server.test.js`.

## Good first contributions

- Translating UI strings to English (roadmap item 1)
- macOS and Linux paths for session discovery
- A demo mode with sample sessions
- Accessibility improvements in the side panels

Look for issues labelled `good first issue`.

## Code style

- Plain JavaScript, no build step
- Two-space indentation, single quotes, semicolons
- Existing comments are in Turkish; new comments may be in English

## Commit messages

Use short imperative subjects, for example `Add English UI strings` or `Fix task stop on Windows`.

## Code of conduct

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
