import { describe, expect, it } from 'vitest';
import {
	FREE_MAX_TOKEN_BUDGET,
	PRO_MAX_TOKEN_BUDGET,
	computeLineDiffStats,
	diffSessionSnapshots,
	estimateTokens,
	evaluateClaudeVaultBridge,
	extractFrontmatterBlock,
	extractWikilinks,
	parseMarkdownHeadings,
	type SessionRecord,
	type VaultNoteRecord,
} from '../src/engine';

const SAMPLE_NOTES: VaultNoteRecord[] = [
	{
		path: 'Architecture/API Contract.md',
		basename: 'API Contract',
		folder: 'Architecture',
		tags: ['backend', '#api'],
		headings: [
			{ level: 2, text: 'Auth headers', content: 'Use local device flow with zero telemetry.' },
			{ level: 2, text: 'Rate limits', content: 'Cache sponsor checks for 7 days.' },
		],
		content:
			'---\nowner: platform\n---\n# API Contract\n\n## Auth headers\nUse local device flow with zero telemetry.\nSee [[Runbooks/Release Flow]].\n\n## Rate limits\nCache sponsor checks for 7 days.',
		outgoingLinks: ['Runbooks/Release Flow'],
		modifiedAt: 2000,
	},
	{
		path: 'Runbooks/Release Flow.md',
		basename: 'Release Flow',
		folder: 'Runbooks',
		tags: ['ops', 'release'],
		headings: [
			{ level: 2, text: 'Checklist', content: 'Run lint, unit tests, and production build before tagging.' },
		],
		content: '# Release Flow\n\n## Checklist\nRun lint, unit tests, and production build before tagging.',
		outgoingLinks: [],
		modifiedAt: 1500,
	},
	{
		path: 'Notes/Meeting Notes.md',
		basename: 'Meeting Notes',
		folder: 'Notes',
		tags: ['team'],
		headings: [{ level: 2, text: 'Action items', content: 'Review sprint metrics on Friday.' }],
		content: '# Meeting Notes\n\n## Action items\nReview sprint metrics on Friday.',
		outgoingLinks: [],
		modifiedAt: 1000,
	},
];

const SESSION_A: SessionRecord = {
	sessionId: 'claude-01',
	agent: 'claude-code',
	before: [
		{
			path: 'Architecture/API Contract.md',
			content: '---\nowner: platform\n---\nLine one\nSee [[Runbooks/Release Flow]].',
		},
		{
			path: 'Notes/Old Draft.md',
			content: 'Deprecated draft referencing [[Notes/Legacy]].',
		},
	],
	after: [
		{
			path: 'Architecture/API Contract.md',
			content:
				'---\nowner: core\n---\nLine one\nLine two added\nSee [[Runbooks/Release Flow]] and [[Security/Threat Model]].',
		},
		{
			path: 'Security/Threat Model.md',
			content: '---\nstatus: active\n---\nNew threat model referencing [[Architecture/API Contract]].',
		},
	],
};

const SESSION_B: SessionRecord = {
	sessionId: 'cursor-02',
	agent: 'cursor',
	before: [
		{
			path: 'Architecture/API Contract.md',
			content: '---\nowner: platform\n---\nLine one',
		},
	],
	after: [
		{
			path: 'Architecture/API Contract.md',
			content: '---\nowner: platform\n---\nLine one\nCursor edit line',
		},
	],
};

describe('claude-vault-bridge engine primitives', () => {
	it('parses Markdown headings while ignoring fenced code blocks', () => {
		const md = '# Title\nIntro\n```md\n## Not a heading\n```\n## Real Section\nBody text';
		const headings = parseMarkdownHeadings(md);
		expect(headings.map((h) => h.text)).toEqual(['Title', 'Real Section']);
		expect(headings[1]?.content).toBe('Body text');
	});

	it('estimates token counts deterministically', () => {
		expect(estimateTokens('')).toBe(0);
		expect(estimateTokens('   ')).toBe(0);
		expect(estimateTokens('abcd')).toBe(1);
		expect(estimateTokens('abcdefgh')).toBe(2);
	});

	it('extracts sorted unique wikilinks without aliases or heading anchors', () => {
		const links = extractWikilinks('See [[Runbooks/Release Flow#Checklist|Checklist]] and [[Alpha]] and [[Alpha]].');
		expect(links).toEqual(['Alpha', 'Runbooks/Release Flow']);
	});

	it('extracts YAML frontmatter block cleanly', () => {
		expect(extractFrontmatterBlock('---\ntitle: Test\ntags: [a]\n---\nBody')).toBe('title: Test\ntags: [a]');
		expect(extractFrontmatterBlock('No frontmatter here')).toBe('');
	});

	it('computes line addition and removal counts accurately', () => {
		const diff = computeLineDiffStats('a\nb\nc', 'a\nb\nd\ne');
		expect(diff).toEqual({ addedLines: 2, removedLines: 1 });
	});

	it('diffs session snapshots for added, modified, and deleted notes', () => {
		const summary = diffSessionSnapshots(SESSION_A);
		expect(summary.addedCount).toBe(1);
		expect(summary.modifiedCount).toBe(1);
		expect(summary.deletedCount).toBe(1);

		const modified = summary.files.find((f) => f.path === 'Architecture/API Contract.md');
		expect(modified?.status).toBe('modified');
		expect(modified?.frontmatterChanged).toBe(true);
		expect(modified?.addedLinks).toEqual(['Security/Threat Model']);
		expect(modified?.removedLinks).toEqual([]);

		const deleted = summary.files.find((f) => f.path === 'Notes/Old Draft.md');
		expect(deleted?.status).toBe('deleted');
		expect(deleted?.removedLinks).toEqual(['Notes/Legacy']);
	});
});

describe('evaluateClaudeVaultBridge', () => {
	it('compiles a scoped CLAUDE.md packet on Free tier', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			scopeFolders: ['Architecture'],
			targets: ['claude-md'],
			tokenBudget: 2400,
			isPro: false,
		});
		expect(report.effectiveTargets).toEqual(['claude-md']);
		expect(report.gatedTargets).toBe(false);
		expect(report.scopedNoteCount).toBe(1);
		expect(report.packets[0]?.filename).toBe('CLAUDE.md');
		expect(report.packets[0]?.content).toContain('# CLAUDE.md');
		expect(report.packets[0]?.content).toContain('Architecture/API Contract.md');
	});

	it('pulls direct outgoing wikilinks when activeNotePath is set', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			activeNotePath: 'Architecture/API Contract.md',
			includeLinkedNotes: true,
			isPro: false,
		});
		expect(report.scopedNoteCount).toBe(2);
		expect(report.packets[0]?.includedNotes).toEqual([
			'Architecture/API Contract.md',
			'Runbooks/Release Flow.md',
		]);
	});

	it('excludes outgoing links when includeLinkedNotes is false', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			activeNotePath: 'Architecture/API Contract.md',
			includeLinkedNotes: false,
			isPro: false,
		});
		expect(report.scopedNoteCount).toBe(1);
		expect(report.packets[0]?.includedNotes).toEqual(['Architecture/API Contract.md']);
	});

	it('filters by tag scope case-insensitively with or without #', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			scopeTags: ['#API'],
			isPro: false,
		});
		expect(report.scopedNoteCount).toBe(1);
		expect(report.packets[0]?.includedNotes).toEqual(['Architecture/API Contract.md']);
	});

	it('clamps Free tier targets to claude-md and caps budget at 4,000 tokens', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			targets: ['claude-md', 'agents-md', 'cursor-rules', 'codex-bundle'],
			tokenBudget: 16000,
			isPro: false,
		});
		expect(report.effectiveTargets).toEqual(['claude-md']);
		expect(report.effectiveTokenBudget).toBe(FREE_MAX_TOKEN_BUDGET);
		expect(report.gatedTargets).toBe(true);
		expect(report.gatedBudget).toBe(true);
		expect(report.packets.length).toBe(1);
	});

	it('compiles all four targets in one pass on Pro tier', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			targets: ['claude-md', 'agents-md', 'cursor-rules', 'codex-bundle'],
			tokenBudget: 16000,
			sessions: [SESSION_A],
			isPro: true,
		});
		expect(report.effectiveTargets).toEqual(['claude-md', 'agents-md', 'cursor-rules', 'codex-bundle']);
		expect(report.effectiveTokenBudget).toBe(16000);
		expect(report.gatedTargets).toBe(false);
		expect(report.packets.map((p) => p.filename)).toEqual([
			'CLAUDE.md',
			'AGENTS.md',
			'.cursor/rules/vault-context.mdc',
			'codex-vault-packet.json',
		]);
		const cursorPacket = report.packets.find((p) => p.target === 'cursor-rules');
		expect(cursorPacket?.content).toContain('alwaysApply: true');
		const codexPacket = report.packets.find((p) => p.target === 'codex-bundle');
		const parsed = JSON.parse(codexPacket?.content ?? '{}') as { schema: string; notes: unknown[] };
		expect(parsed.schema).toBe('claude-vault-bridge/v1');
		expect(parsed.notes.length).toBe(3);
	});

	it('caps Pro token budgets at PRO_MAX_TOKEN_BUDGET', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			tokenBudget: 99999,
			isPro: true,
		});
		expect(report.effectiveTokenBudget).toBe(PRO_MAX_TOKEN_BUDGET);
	});

	it('compiles headings-only outlines when includeHeadingsOnly is true', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			scopeFolders: ['Architecture'],
			includeHeadingsOnly: true,
			isPro: false,
		});
		const content = report.packets[0]?.content ?? '';
		expect(content).toContain('### Auth headers');
		expect(content).toContain('### Rate limits');
		expect(content).not.toContain('owner: platform');
	});

	it('truncates and drops notes cleanly when token budget is tight', () => {
		const longNote: VaultNoteRecord = {
			path: 'Docs/Long Spec.md',
			basename: 'Long Spec',
			folder: 'Docs',
			tags: [],
			headings: [],
			content: 'Detailed architecture rule line.\n'.repeat(120),
			outgoingLinks: [],
			modifiedAt: 3000,
		};
		const report = evaluateClaudeVaultBridge({
			notes: [longNote, ...SAMPLE_NOTES],
			tokenBudget: 220,
			isPro: false,
		});
		const pkt = report.packets[0];
		expect(pkt?.truncatedCount).toBeGreaterThanOrEqual(1);
		expect(pkt?.droppedCount).toBeGreaterThanOrEqual(1);
		expect(pkt?.content).toContain('[truncated]');
	});

	it('gates multi-session tracking on Free tier and keeps latest session only', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			sessions: [SESSION_A, SESSION_B],
			isPro: false,
		});
		expect(report.gatedSessions).toBe(true);
		expect(report.sessionDiffs.length).toBe(1);
		expect(report.sessionDiffs[0]?.sessionId).toBe('cursor-02');
		expect(report.conflictCount).toBe(0);
	});

	it('detects cross-session path conflicts and renders structured summary note on Pro tier', () => {
		const report = evaluateClaudeVaultBridge({
			notes: SAMPLE_NOTES,
			sessions: [SESSION_A, SESSION_B],
			sessionLogFolder: 'Bridge Logs',
			isPro: true,
		});
		expect(report.gatedSessions).toBe(false);
		expect(report.sessionDiffs.length).toBe(2);
		expect(report.conflictCount).toBe(1);
		expect(report.sessionDiffs[0]?.conflicts).toEqual(['Architecture/API Contract.md']);
		expect(report.summaryFilename).toBe('Bridge Logs/session-cursor-02.md');
		expect(report.summaryMarkdown).toContain('type: agent-session-summary');
		expect(report.summaryMarkdown).toContain('conflicts: 1');
		expect(report.summaryMarkdown).toContain('[[Architecture/API Contract]]');
	});

	it('handles empty vault notes and empty sessions cleanly', () => {
		const report = evaluateClaudeVaultBridge({
			notes: [],
			isPro: false,
		});
		expect(report.scopedNoteCount).toBe(0);
		expect(report.packets[0]?.includedNotes).toEqual([]);
		expect(report.summaryMarkdown).toContain('No session snapshots were supplied');
	});
});
