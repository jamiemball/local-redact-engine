# Local Redact Engine

**Redact sensitive data on your own device, before it goes anywhere.**

It replaces names, contact details, ID and account numbers, organisations, health details and secrets with
placeholders such as `[PERSON_1]`, so you can use documents with AI tools or share them safely.

## Two ways to use it

* **The app**: one HTML file (about 113 MB) that runs in your browser with no network access. Open it, add text or
  files (PDF, Word, Excel, CSV, PowerPoint, Markdown, images), choose **Anonymise** or **Pseudonymise**, press
  **Redact**, then download or copy the result. Pseudonymise keeps the originals in the browser so **Restore** can
  put them back into an AI's answer; **Save key file** moves them to another computer.
* **The skill**: add [`skill/local-redact-engine`](skill/local-redact-engine) to an AI tool that supports
  [Agent Skills](https://agentskills.io), or paste [`prompts/local-redact-engine.md`](prompts/local-redact-engine.md).
  Best if you have private AI. Ask: *"Redact this document"*.

On 300 held-out synthetic documents the app fully masks 98.7% of must-redact items with 1.7 wrong redactions per
1,000 words ([`eval/results`](eval/results)). No tool can guarantee full anonymity: use **Review** for anything important.

## How it works

The app turns each file into Markdown in a disposable worker, then finds sensitive text with identifier rules
(checksummed where possible), a 68M-parameter on-device detector, form-field and table-header rules, name lists and
evidence rules for organisations and places. Overlapping finds merge and each entity gets one numbered placeholder.
The page's security policy blocks every connection, and the build refuses network code. The skill uses the same
rules (`shared/rules/`) with the AI model deciding the rest; a parity test keeps them in step.

```
app/      the browser app (TypeScript): core/ engine, formats/ readers, models/ detector, ui/ interface
shared/   rules and name lists used by both products
skill/    the Agent Skill, with optional Python scripts
eval/     accuracy evaluation
```

## Build and test

Needs Node.js 23.6+.

```
npm ci
npm run build    # dist/local-redact-engine.html and dist/SHA256SUMS (first run downloads the 70 MB model)
npm run check    # fast tests; npm run e2e tests the built page in browsers
npm run eval     # accuracy on the development sets
```

The skill's assets are committed (`node skill/build-assets.ts` regenerates them after changing
`shared/`). To install it, copy the folder into Claude Code (`cp -r skill/local-redact-engine ~/.claude/skills/`) or
zip it for upload in Claude.ai (**Settings → Capabilities → Skills**):

```
cd skill && zip -r ../dist/local-redact-engine-skill.zip local-redact-engine -x '*/tests/*' '*__pycache__*'
```

## Host it yourself on Cloudflare

Workers limit files to 25 MiB, so a small Worker in [`deploy/cloudflare`](deploy/cloudflare) serves the page from R2.
After `npm run build`:

```
npx wrangler login
npx wrangler r2 bucket create local-redact-engine
npx wrangler r2 object put local-redact-engine/local-redact-engine.html --file dist/local-redact-engine.html --remote
npx wrangler r2 object put local-redact-engine/SHA256SUMS --file dist/SHA256SUMS --remote
npx wrangler deploy --config deploy/cloudflare/wrangler.jsonc
```

To update, run the two `object put` lines again. Documents never reach Cloudflare: the page still runs in each
visitor's browser.

## Contributing and security

Pull requests welcome under Apache-2.0. Use synthetic data only, and measure detection changes with `npm run eval`.
Report security problems privately via GitHub (**Security → Report a vulnerability**).

[Apache-2.0](LICENSE) · [NOTICE](NOTICE)
