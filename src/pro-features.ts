import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: WhatProFeature[] = [
	{
		id: 'multi-target-packets',
		line: 'Compile AGENTS.md, Cursor .mdc rules, and Codex JSON bundles alongside CLAUDE.md in one pass.',
		gate: { file: 'src/modal.ts', text: 'if (isProTarget(target) && !isPro()) { proNotice(MULTI_TARGET_PRO_LEAD);' },
	},
	{
		id: 'large-token-budgets',
		line: 'Expanded instruction packet budgets up to 32,000 tokens with section-level heading pruning.',
		gate: { file: 'src/modal.ts', text: 'if (budget > FREE_MAX_TOKEN_BUDGET && !isPro()) { proNotice(LARGE_BUDGET_PRO_LEAD);' },
	},
	{
		id: 'cross-session-conflicts',
		line: 'Cross-session diff ledger detects overlapping note edits and wikilink regressions across multiple agent runs.',
		gate: { file: 'src/modal.ts', text: 'if (sessionCount > 1 && !isPro()) { proNotice(MULTI_SESSION_PRO_LEAD);' },
	},
	{
		id: 'vault-writeback',
		line: 'Write compiled instruction files and structured session summary notes directly into your vault.',
		gate: { file: 'src/main.ts', text: 'if (!isPro()) { proNotice(WRITEBACK_PRO_LEAD); return; }' },
	},
];
