# Rewound

**Your year with Claude Code, played back as a story.** One command, runs entirely on your computer.

```
npx rewound-cli
```

<p align="center"><img src="https://raw.githubusercontent.com/Jay100125/rewound/main/docs/demo.gif" width="300" alt="Rewound: the terminal command, then the story playing in the browser"></p>

It reads the logs Claude Code already keeps in `~/.claude`, asks "Open it in your browser? [Y/n]", and plays your
year as a short story: how much you talked, your top projects, your busiest hour, your model, your streak, a
persona, and a receipt to share. Two looks (paper or terminal), each with its own soundtrack (off by default).

<p align="center">
  <img src="https://raw.githubusercontent.com/Jay100125/rewound/main/docs/receipt-term.png" width="300" alt="Terminal-style receipt">
  <img src="https://raw.githubusercontent.com/Jay100125/rewound/main/docs/receipt-paper.png" width="300" alt="Paper-style receipt">
</p>

Unofficial fan project, not affiliated with Anthropic.

## Private by design

- **Nothing is uploaded.** There is no website or server: the story is served from `127.0.0.1` on your own machine
  and stops when you press Ctrl+C.
- **Your prompts and code never leave your computer.** Rewound only counts things (messages, tokens, hours, file types).
  The receipt you save has totals only, and project names are hidden by default.
- **No dependencies at runtime.** The CLI is one bundled file and the page is prebuilt, so `npx` installs nothing else.
- Read the code: [`cli/`](cli) and [`src/parser/`](src/parser) are short.

## How it works

The CLI reads `~/.claude`: chats in `projects/**/*.jsonl` for the details, plus `stats-cache.json` for all-time
totals that survive Claude Code's 30-day chat cleanup. Token totals are counted the same way as Claude Code's own
`/stats`. The summary is handed to the page as `/stats.json` from memory.

```
cli/rewound.ts    entry: finds .claude folders, parses, asks, serves
cli/serve.ts      localhost-only static server
src/parser/       aggregate.ts, persona.ts, lexicon.ts, types.ts   (shared by CLI + browser)
src/ui/           Landing, Story (player), slides, ShareBox (receipt)
src/lib/sound.ts  music + effects, synthesised with Web Audio (no audio files)
```

## Flags

`-y` don't ask · `--look paper|term` · `--year 2026` · `--dir <path>` (repeatable; as root, every
`/home/*/.claude` is added) · `--json out.json` · `--no-open` · `--port 7337`

## Develop

```
npm install
npm run dev                         # browser edition with the demo data, http://localhost:5173
npm run build                       # dist/ (browser) + dist-cli/rewound.mjs (CLI)
node dist-cli/rewound.mjs           # the real thing, on your own data
```

## Publish

`npm publish` (runs the build first). The package has no runtime dependencies: the CLI is one bundled file and
the browser edition is prebuilt in `dist/`.

## Known limits

- Claude Code deletes chats older than 30 days by default (`cleanupPeriodDays`); totals still go back further via
  `stats-cache.json`, but per-project details only cover the chats that are left.
- claude.ai chats are not in these files.

## License

MIT
