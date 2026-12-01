import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import {
	showWhatProAdds,
	type WhatProDemoFeature,
	type WhatProModal,
} from './license/github-obsidian';
import { evaluateClaudeVaultBridge, type SessionRecord, type VaultNoteRecord } from './engine';
import { PRO_FEATURES } from './pro-features';
import { PRO_UI, SPONSORS } from './pro';

const SAMPLE_NOTES: VaultNoteRecord[] = [
	{
		path: 'Architecture/API Contract.md',
		basename: 'API Contract',
		folder: 'Architecture',
		tags: ['backend', 'api'],
		headings: [
			{ level: 2, text: 'Auth headers', content: 'All local bridge endpoints stay offline and never send telemetry.' },
		],
		content: 'All local bridge endpoints stay offline. See [[Runbooks/Release Flow]].',
		outgoingLinks: ['Runbooks/Release Flow'],
	},
	{
		path: 'Runbooks/Release Flow.md',
		basename: 'Release Flow',
		folder: 'Runbooks',
		tags: ['ops', 'release'],
		headings: [
			{ level: 2, text: 'Checklist', content: 'Run lint, unit tests, and build before tagging a release.' },
		],
		content: 'Run lint, unit tests, and build before tagging a release.',
		outgoingLinks: [],
	},
];

const SAMPLE_SESSIONS: SessionRecord[] = [
	{
		sessionId: 'claude-01',
		agent: 'claude-code',
		before: [{ path: 'Architecture/API Contract.md', content: 'v1 contract' }],
		after: [{ path: 'Architecture/API Contract.md', content: 'v2 contract\nSee [[Runbooks/Release Flow]]' }],
	},
	{
		sessionId: 'cursor-02',
		agent: 'cursor',
		before: [{ path: 'Architecture/API Contract.md', content: 'v1 contract' }],
		after: [{ path: 'Architecture/API Contract.md', content: 'v2 cursor edit' }],
	},
];

function demoText(el: HTMLElement, label: string, body: string): void {
	el.createEl('p', { text: label, cls: 'setting-item-description' });
	el.createEl('pre', { text: body });
}

const DEMOS: Record<string, WhatProDemoFeature['demo']> = {
	'multi-target-packets': (el) => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			targets: ['claude-md', 'agents-md', 'cursor-rules', 'codex-bundle'],
			tokenBudget: 8000,
			isPro: true,
		});
		demoText(
			el,
			'Compiled 4 agent instruction files in one pass.',
			report.packets.map((p) => `${p.filename} (${p.tokenCount} tokens)`).join('\n'),
		);
	},
	'large-token-budgets': (el) => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			targets: ['claude-md'],
			tokenBudget: 16000,
			isPro: true,
		});
		demoText(
			el,
			'Expanded context ceiling.',
			`Budget cap: ${report.effectiveTokenBudget} tokens (${report.packets[0]?.tokenCount ?? 0} used).`,
		);
	},
	'cross-session-conflicts': (el) => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			sessions: SAMPLE_SESSIONS,
			isPro: true,
		});
		demoText(
			el,
			'Detected overlapping edits across sessions.',
			`Sessions tracked: ${report.sessionDiffs.length}, conflicting notes: ${report.conflictCount}.`,
		);
	},
	'vault-writeback': (el) => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			sessions: SAMPLE_SESSIONS.slice(0, 1),
			isPro: true,
		});
		demoText(el, `Summary note target (${report.summaryFilename}).`, report.summaryMarkdown.slice(0, 320));
	},
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo: DEMOS[f.id] ?? ((el: HTMLElement) => void el.createEl('p', { text: f.line })),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{
			pluginId,
			pluginName,
			features: whatProFeatures(),
			priceText: PRO_UI.priceText,
		},
		SPONSORS,
	);
}
