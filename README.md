# Claude Vault Bridge

Claude Vault Bridge connects your Obsidian vault to Claude Code, Cursor, and Codex sessions with a two-way local workflow. You compile scoped `CLAUDE.md` and `AGENTS.md` instruction packets directly from vault notes, track file diffs across agent runs, and write structured session summaries back into your vault. Every calculation runs locally in memory with zero cloud syncing and zero telemetry.

<img src="https://raw.githubusercontent.com/theluckystrike/claude-vault-bridge/HEAD/docs/claude-vault-bridge.gif" alt="Claude Vault Bridge workbench compiling scoped instruction packets, tracking session diffs, and writing summary notes back to the vault" width="720">

## Features

### Scoped instruction packets for coding agents

<img src="https://raw.githubusercontent.com/theluckystrike/claude-vault-bridge/HEAD/docs/scoped-instruction-packets.png" alt="Bridge workbench table displaying compiled CLAUDE.md, AGENTS.md, Cursor rules, and Codex JSON packets with token counts" width="720">

Coding agents make bad guesses when they can't see your architecture notes. Copying ten separate Markdown files into every chat wastes time and burns context window space fast.

Claude Vault Bridge compiles clean instruction packets straight from the folders, tags, or active note you pick. Start from an architecture spec and the bridge automatically pulls its direct outgoing wikilinks into the same packet. You can also switch to heading-only mode when you want a tight outline instead of full note bodies.

The Free MIT core compiles scoped `CLAUDE.md` packets up to 4,000 tokens and copies them to your clipboard in one click. Pro expands the ceiling to 32,000 tokens and compiles four formats in a single pass. You get `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex and open agent runners, `.cursor/rules/vault-context.mdc` for Cursor, and a structured `codex-vault-packet.json` bundle.

### Session diff tracking and conflict alerts

<img src="https://raw.githubusercontent.com/theluckystrike/claude-vault-bridge/HEAD/docs/session-diff-tracking.png" alt="Session diff tracker showing modified notes, line counts, frontmatter edits, wikilink changes, and cross-session conflicts" width="720">

AI coding sessions touch more files than you expect. A single refactor can alter YAML frontmatter keys, drop an old wikilink, or quietly remove a draft note you still needed.

Capture a baseline snapshot before you kick off a session, then capture another snapshot when the agent wraps up. The bridge compares every note in memory and reports exact added, modified, and deleted file counts alongside line deltas. It flags frontmatter edits and lists every wikilink added or removed during the run.

Free users track the latest session snapshot in memory. Pro maintains a multi-session diff ledger across back-to-back Claude Code, Cursor, and Codex runs. When two sessions edit the same note, the bridge highlights that path as a conflict so you can review overlapping edits before committing.

### Structured session summaries written back to your vault

<img src="https://raw.githubusercontent.com/theluckystrike/claude-vault-bridge/HEAD/docs/vault-summary-writeback.png" alt="Written vault packet files and structured Markdown session summary note with YAML frontmatter and wikilinks" width="720">

Terminal scrollback disappears the moment you close a tab. Keeping a permanent Markdown record inside your vault turns agent activity into searchable project history.

Claude Vault Bridge generates a structured session summary note complete with YAML frontmatter (`type`, `bridge`, `scope`, `sessions`, `changed_files`, and `conflicts`), a compiled packet manifest, and a per-session Markdown table linking every touched note via `[[wikilinks]]`. Free users copy the generated Markdown summary straight to the clipboard.

Pro writes both the compiled instruction files and the structured session summary notes directly into your configured vault folders (`Agent Bridge` and `Agent Sessions` by default). Your coding agents can read fresh instruction packets straight from disk while your vault keeps a linked audit trail of every edit.

## Install

Install directly from Obsidian Community Plugins once listed. For early access, install through BRAT using `theluckystrike/claude-vault-bridge`, or download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release and place them inside `.obsidian/plugins/claude-vault-bridge/`.

## Usage

1. Open the command palette and run `Open vault bridge workbench`.
2. Choose an instruction target, token budget, and optional folder or tag scope.
3. Select `Copy instruction packet` to copy the compiled `CLAUDE.md` file to your clipboard.
4. Run `Capture agent session snapshot` before and after a Claude Code, Cursor, or Codex run to inspect line, frontmatter, and wikilink diffs.
5. Select `Copy session summary` on Free, or run `Write compiled packets and session summary to vault` on Pro to save files straight to disk.

## Settings

Open Settings, then Community plugins, then Claude Vault Bridge to configure the default instruction target (`CLAUDE.md` on Free, or `AGENTS.md`, Cursor `.mdc` rules, and Codex JSON bundles on Pro), default token budget (up to 4,000 on Free, 32,000 on Pro), linked note inclusion, headings-only mode, default folder and tag scopes, packet export folder, and session log folder.

## FAQ

### Does Claude Vault Bridge send my notes to Anthropic, OpenAI, or any external server

No. Packet compilation, token estimation, snapshot diffing, and summary rendering run 100 percent locally inside Obsidian. The plugin never contacts any AI API and includes zero telemetry.

### Which coding agents work with the compiled packets

`CLAUDE.md` works directly with Claude Code. `AGENTS.md` and `codex-vault-packet.json` target Codex CLI and agent runners that follow the `AGENTS.md` convention. The `.cursor/rules/vault-context.mdc` output includes MDC frontmatter ready for Cursor.

### What stays Free versus what requires Pro

Scoped `CLAUDE.md` compilation up to 4,000 tokens, outgoing wikilink inclusion, headings-only outlines, single-session diff tracking, and clipboard copy for packets and summaries stay Free under the MIT license. Pro adds multi-target `AGENTS.md`, Cursor rules, and Codex bundles, 32,000-token budgets, cross-session conflict detection, and direct vault write-back.

## Support

Report bugs or request features in the GitHub repository issues tracker.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $5 a month or more, or $15 once. A total payment of $15 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=claude-vault-bridge&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, Claude Vault Bridge makes no network requests. Sign in uses the GitHub device flow. Claude Vault Bridge sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, Claude Vault Bridge sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.
