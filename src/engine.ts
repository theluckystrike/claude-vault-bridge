export const FREE_MAX_TOKEN_BUDGET = 4000;
export const PRO_MAX_TOKEN_BUDGET = 32000;
export const DEFAULT_TOKEN_BUDGET = 2400;

export type BridgeTarget = 'claude-md' | 'agents-md' | 'cursor-rules' | 'codex-bundle';

export const ALL_BRIDGE_TARGETS: readonly BridgeTarget[] = [
	'claude-md',
	'agents-md',
	'cursor-rules',
	'codex-bundle',
];

export const TARGET_FILENAMES: Record<BridgeTarget, string> = {
	'claude-md': 'CLAUDE.md',
	'agents-md': 'AGENTS.md',
	'cursor-rules': '.cursor/rules/vault-context.mdc',
	'codex-bundle': 'codex-vault-packet.json',
};

export interface NoteHeading {
	level: number;
	text: string;
	content: string;
}

export interface VaultNoteRecord {
	path: string;
	basename: string;
	folder: string;
	tags: string[];
	headings: NoteHeading[];
	content: string;
	outgoingLinks: string[];
	modifiedAt?: number;
}

export interface SessionFileSnapshot {
	path: string;
	content: string;
	modifiedAt?: number;
}

export interface SessionRecord {
	sessionId: string;
	agent: 'claude-code' | 'cursor' | 'codex' | 'custom';
	startedAt?: string;
	endedAt?: string;
	before: SessionFileSnapshot[];
	after: SessionFileSnapshot[];
}

export interface BridgeInput {
	notes: VaultNoteRecord[];
	scopeFolders?: string[];
	scopeTags?: string[];
	activeNotePath?: string;
	targets?: BridgeTarget[];
	tokenBudget?: number;
	includeLinkedNotes?: boolean;
	includeHeadingsOnly?: boolean;
	sessions?: SessionRecord[];
	sessionLogFolder?: string;
	isPro?: boolean;
}

export interface CompiledPacket {
	target: BridgeTarget;
	filename: string;
	tokenCount: number;
	includedNotes: string[];
	truncatedCount: number;
	droppedCount: number;
	content: string;
}

export interface FileDiffEntry {
	path: string;
	status: 'added' | 'modified' | 'deleted';
	addedLines: number;
	removedLines: number;
	addedLinks: string[];
	removedLinks: string[];
	frontmatterChanged: boolean;
}

export interface SessionDiffSummary {
	sessionId: string;
	agent: string;
	addedCount: number;
	modifiedCount: number;
	deletedCount: number;
	totalAddedLines: number;
	totalRemovedLines: number;
	files: FileDiffEntry[];
	conflicts: string[];
}

export interface BridgeReport {
	effectiveTargets: BridgeTarget[];
	effectiveTokenBudget: number;
	gatedTargets: boolean;
	gatedBudget: boolean;
	gatedSessions: boolean;
	scopedNoteCount: number;
	packets: CompiledPacket[];
	sessionDiffs: SessionDiffSummary[];
	conflictCount: number;
	summaryFilename: string;
	summaryMarkdown: string;
}

export function isProTarget(target: BridgeTarget): boolean {
	return target !== 'claude-md';
}

export function normalizeTag(tag: string): string {
	return tag.trim().replace(/^#+/, '').toLowerCase();
}

export function normalizeFolder(folder: string): string {
	return folder.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
}

export function estimateTokens(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function parseMarkdownHeadings(content: string): NoteHeading[] {
	const lines = content.split(/\r?\n/);
	const headings: NoteHeading[] = [];
	let current: { level: number; text: string; body: string[] } | null = null;
	let inFence = false;

	for (const line of lines) {
		if (/^\s*```/.test(line)) {
			inFence = !inFence;
		}
		if (!inFence) {
			const match = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
			if (match) {
				if (current) {
					headings.push({
						level: current.level,
						text: current.text,
						content: current.body.join('\n').trim(),
					});
				}
				current = {
					level: match[1]?.length ?? 1,
					text: (match[2] ?? '').trim(),
					body: [],
				};
				continue;
			}
		}
		if (current) {
			current.body.push(line);
		}
	}

	if (current) {
		headings.push({
			level: current.level,
			text: current.text,
			content: current.body.join('\n').trim(),
		});
	}

	return headings;
}

export function extractWikilinks(content: string): string[] {
	const found = new Set<string>();
	const regex = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
	let match = regex.exec(content);
	while (match !== null) {
		const raw = (match[1] ?? '').trim();
		if (raw) found.add(raw);
		match = regex.exec(content);
	}
	return [...found].sort((a, b) => a.localeCompare(b));
}

export function extractFrontmatterBlock(content: string): string {
	const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
	return match?.[1]?.trim() ?? '';
}

export function computeLineDiffStats(
	before: string,
	after: string,
): { addedLines: number; removedLines: number } {
	const beforeLines = before ? before.split(/\r?\n/) : [];
	const afterLines = after ? after.split(/\r?\n/) : [];
	const counts = new Map<string, number>();

	for (const line of beforeLines) {
		counts.set(line, (counts.get(line) ?? 0) + 1);
	}

	let addedLines = 0;
	for (const line of afterLines) {
		const prev = counts.get(line) ?? 0;
		if (prev > 0) {
			counts.set(line, prev - 1);
		} else {
			addedLines += 1;
		}
	}

	let removedLines = 0;
	for (const remaining of counts.values()) {
		removedLines += remaining;
	}

	return { addedLines, removedLines };
}

export function diffSessionSnapshots(session: SessionRecord): SessionDiffSummary {
	const beforeMap = new Map<string, SessionFileSnapshot>();
	const afterMap = new Map<string, SessionFileSnapshot>();

	for (const snap of session.before) {
		beforeMap.set(snap.path, snap);
	}
	for (const snap of session.after) {
		afterMap.set(snap.path, snap);
	}

	const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort((a, b) =>
		a.localeCompare(b),
	);

	const files: FileDiffEntry[] = [];
	let addedCount = 0;
	let modifiedCount = 0;
	let deletedCount = 0;
	let totalAddedLines = 0;
	let totalRemovedLines = 0;

	for (const path of allPaths) {
		const prev = beforeMap.get(path);
		const next = afterMap.get(path);

		if (!prev && next) {
			const stats = computeLineDiffStats('', next.content);
			const addedLinks = extractWikilinks(next.content);
			files.push({
				path,
				status: 'added',
				addedLines: stats.addedLines,
				removedLines: 0,
				addedLinks,
				removedLinks: [],
				frontmatterChanged: extractFrontmatterBlock(next.content).length > 0,
			});
			addedCount += 1;
			totalAddedLines += stats.addedLines;
			continue;
		}

		if (prev && !next) {
			const stats = computeLineDiffStats(prev.content, '');
			const removedLinks = extractWikilinks(prev.content);
			files.push({
				path,
				status: 'deleted',
				addedLines: 0,
				removedLines: stats.removedLines,
				addedLinks: [],
				removedLinks,
				frontmatterChanged: extractFrontmatterBlock(prev.content).length > 0,
			});
			deletedCount += 1;
			totalRemovedLines += stats.removedLines;
			continue;
		}

		if (prev && next && prev.content !== next.content) {
			const stats = computeLineDiffStats(prev.content, next.content);
			const prevLinks = new Set(extractWikilinks(prev.content));
			const nextLinks = new Set(extractWikilinks(next.content));
			const addedLinks = [...nextLinks]
				.filter((l) => !prevLinks.has(l))
				.sort((a, b) => a.localeCompare(b));
			const removedLinks = [...prevLinks]
				.filter((l) => !nextLinks.has(l))
				.sort((a, b) => a.localeCompare(b));
			const frontmatterChanged =
				extractFrontmatterBlock(prev.content) !== extractFrontmatterBlock(next.content);

			files.push({
				path,
				status: 'modified',
				addedLines: stats.addedLines,
				removedLines: stats.removedLines,
				addedLinks,
				removedLinks,
				frontmatterChanged,
			});
			modifiedCount += 1;
			totalAddedLines += stats.addedLines;
			totalRemovedLines += stats.removedLines;
		}
	}

	return {
		sessionId: session.sessionId,
		agent: session.agent,
		addedCount,
		modifiedCount,
		deletedCount,
		totalAddedLines,
		totalRemovedLines,
		files,
		conflicts: [],
	};
}

function linkMatchesNote(link: string, note: VaultNoteRecord): boolean {
	const norm = link.trim().toLowerCase().replace(/\.md$/, '');
	const pathNoExt = note.path.toLowerCase().replace(/\.md$/, '');
	const base = note.basename.toLowerCase();
	return norm === pathNoExt || norm === base;
}

function selectScopedNotes(input: BridgeInput): VaultNoteRecord[] {
	const folderFilters = (input.scopeFolders ?? [])
		.map(normalizeFolder)
		.filter((f) => f.length > 0);
	const tagFilters = (input.scopeTags ?? [])
		.map(normalizeTag)
		.filter((t) => t.length > 0);

	const includeLinked = input.includeLinkedNotes ?? true;
	const selected = new Map<string, VaultNoteRecord>();

	const activeNote = input.activeNotePath
		? input.notes.find((n) => n.path === input.activeNotePath)
		: undefined;

	if (activeNote) {
		selected.set(activeNote.path, activeNote);
		if (includeLinked) {
			for (const link of activeNote.outgoingLinks) {
				const target = input.notes.find((n) => linkMatchesNote(link, n));
				if (target) {
					selected.set(target.path, target);
				}
			}
		}
	}

	for (const note of input.notes) {
		const noteFolder = normalizeFolder(note.folder);
		const noteTags = note.tags.map(normalizeTag);

		const folderOk =
			folderFilters.length === 0 ||
			folderFilters.some((f) => noteFolder === f || noteFolder.startsWith(`${f}/`));
		const tagOk =
			tagFilters.length === 0 || tagFilters.some((t) => noteTags.includes(t));

		if (folderFilters.length > 0 || tagFilters.length > 0) {
			if (folderOk && tagOk) {
				selected.set(note.path, note);
			}
		} else if (!activeNote) {
			selected.set(note.path, note);
		}
	}

	return [...selected.values()].sort((a, b) => {
		if (input.activeNotePath) {
			if (a.path === input.activeNotePath) return -1;
			if (b.path === input.activeNotePath) return 1;
		}
		const timeDiff = (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0);
		if (timeDiff !== 0) return timeDiff;
		return a.path.localeCompare(b.path);
	});
}

function formatNoteBlock(note: VaultNoteRecord, headingsOnly: boolean): string {
	const tagLine = note.tags.length > 0 ? `Tags: ${note.tags.map((t) => `#${normalizeTag(t)}`).join(', ')}\n` : '';
	const linkLine =
		note.outgoingLinks.length > 0
			? `Links: ${note.outgoingLinks.map((l) => `[[${l}]]`).join(', ')}\n`
			: '';

	if (headingsOnly && note.headings.length > 0) {
		const sections = note.headings
			.map((h) => `${'#'.repeat(Math.min(6, Math.max(2, h.level + 1)))} ${h.text}\n${h.content}`)
			.join('\n\n');
		return `## ${note.path}\n${tagLine}${linkLine}\n${sections}`.trim();
	}

	return `## ${note.path}\n${tagLine}${linkLine}\n${note.content.trim()}`.trim();
}

function trimToTokenBudget(text: string, maxTokens: number): string {
	const maxChars = Math.max(40, maxTokens * 4 - 24);
	if (text.length <= maxChars) return text;
	return `${text.slice(0, maxChars).trimEnd()}\n[truncated]`;
}

function compileMarkdownTarget(
	target: 'claude-md' | 'agents-md' | 'cursor-rules',
	notes: VaultNoteRecord[],
	tokenBudget: number,
	headingsOnly: boolean,
	scopeLabel: string,
): CompiledPacket {
	const header =
		target === 'cursor-rules'
			? [
					'---',
					`description: Scoped Obsidian vault instructions (${scopeLabel})`,
					'alwaysApply: true',
					'---',
					'',
					'# Vault context rules',
					'',
					`Scope: ${scopeLabel}`,
					'',
				].join('\n')
			: target === 'agents-md'
				? [
						'# AGENTS.md',
						'',
						`Scoped vault instruction packet for ${scopeLabel}.`,
						'Preserve existing wikilinks and YAML frontmatter keys when editing vault notes.',
						'',
					].join('\n')
				: [
						'# CLAUDE.md',
						'',
						`Scoped vault instruction packet for ${scopeLabel}.`,
						'Read linked notes before modifying architecture invariants or frontmatter fields.',
						'',
					].join('\n');

	const parts: string[] = [header.trimEnd()];
	let usedTokens = estimateTokens(header);
	const includedNotes: string[] = [];
	let truncatedCount = 0;
	let droppedCount = 0;

	for (const note of notes) {
		const block = formatNoteBlock(note, headingsOnly);
		const blockTokens = estimateTokens(block);
		const remaining = tokenBudget - usedTokens;

		if (remaining <= 16) {
			droppedCount += 1;
			continue;
		}

		if (blockTokens <= remaining) {
			parts.push(block);
			usedTokens += blockTokens;
			includedNotes.push(note.path);
		} else {
			const trimmed = trimToTokenBudget(block, remaining);
			parts.push(trimmed);
			usedTokens += estimateTokens(trimmed);
			includedNotes.push(note.path);
			truncatedCount += 1;
		}
	}

	const content = `${parts.join('\n\n')}\n`;
	return {
		target,
		filename: TARGET_FILENAMES[target],
		tokenCount: estimateTokens(content),
		includedNotes,
		truncatedCount,
		droppedCount,
		content,
	};
}

function compileCodexBundle(
	notes: VaultNoteRecord[],
	tokenBudget: number,
	headingsOnly: boolean,
	scopeLabel: string,
	sessionDiffs: SessionDiffSummary[],
): CompiledPacket {
	const includedNotes: string[] = [];
	const entries: Array<{
		path: string;
		tags: string[];
		outgoingLinks: string[];
		excerpt: string;
	}> = [];

	let usedTokens = 80;
	let truncatedCount = 0;
	let droppedCount = 0;

	for (const note of notes) {
		const rawExcerpt = headingsOnly && note.headings.length > 0
			? note.headings.map((h) => `${h.text}: ${h.content}`).join('\n')
			: note.content.trim();
		const est = estimateTokens(rawExcerpt) + 20;
		const remaining = tokenBudget - usedTokens;

		if (remaining <= 24) {
			droppedCount += 1;
			continue;
		}

		let excerpt = rawExcerpt;
		if (est > remaining) {
			excerpt = trimToTokenBudget(rawExcerpt, remaining - 20);
			truncatedCount += 1;
		}
		usedTokens += estimateTokens(excerpt) + 20;
		includedNotes.push(note.path);
		entries.push({
			path: note.path,
			tags: note.tags.map(normalizeTag),
			outgoingLinks: [...note.outgoingLinks],
			excerpt,
		});
	}

	const payload = {
		schema: 'claude-vault-bridge/v1',
		scope: scopeLabel,
		tokenBudget,
		includedCount: includedNotes.length,
		notes: entries,
		recentSessions: sessionDiffs.map((s) => ({
			sessionId: s.sessionId,
			agent: s.agent,
			added: s.addedCount,
			modified: s.modifiedCount,
			deleted: s.deletedCount,
			conflicts: s.conflicts,
		})),
	};

	const content = `${JSON.stringify(payload, null, 2)}\n`;
	return {
		target: 'codex-bundle',
		filename: TARGET_FILENAMES['codex-bundle'],
		tokenCount: estimateTokens(content),
		includedNotes,
		truncatedCount,
		droppedCount,
		content,
	};
}

export function renderSessionSummaryNote(
	sessionDiffs: SessionDiffSummary[],
	packets: CompiledPacket[],
	scopeLabel: string,
): string {
	const totalChanged = sessionDiffs.reduce((sum, s) => sum + s.files.length, 0);
	const totalConflicts = new Set(sessionDiffs.flatMap((s) => s.conflicts)).size;

	const lines: string[] = [
		'---',
		'type: agent-session-summary',
		'bridge: claude-vault-bridge',
		`scope: "${scopeLabel.replace(/"/g, '\\"')}"`,
		`sessions: ${sessionDiffs.length}`,
		`changed_files: ${totalChanged}`,
		`conflicts: ${totalConflicts}`,
		'---',
		'',
		'# Agent session summary',
		'',
		`Compiled ${packets.length} instruction packet(s) for scope \`${scopeLabel}\`.`,
		'',
		'## Compiled packets',
		'',
	];

	for (const p of packets) {
		lines.push(
			`- \`${p.filename}\` (${p.tokenCount} tokens, ${p.includedNotes.length} notes, ${p.truncatedCount} truncated, ${p.droppedCount} dropped)`,
		);
	}

	lines.push('', '## Session diffs', '');

	if (sessionDiffs.length === 0) {
		lines.push('No session snapshots were supplied for this run.');
	} else {
		for (const diff of sessionDiffs) {
			lines.push(
				`### Session ${diff.sessionId} (${diff.agent})`,
				'',
				`Added ${diff.addedCount}, modified ${diff.modifiedCount}, deleted ${diff.deletedCount} (+${diff.totalAddedLines} / -${diff.totalRemovedLines} lines).`,
				'',
			);
			if (diff.files.length === 0) {
				lines.push('No file changes detected in this session.', '');
			} else {
				lines.push('| Note | Status | Lines | Frontmatter | Link changes |');
				lines.push('| --- | --- | --- | --- | --- |');
				for (const f of diff.files) {
					const wikiName = f.path.replace(/\.md$/i, '');
					const linkDelta = `+${f.addedLinks.length} / -${f.removedLinks.length}`;
					lines.push(
						`| [[${wikiName}]] | ${f.status} | +${f.addedLines} / -${f.removedLines} | ${f.frontmatterChanged ? 'changed' : 'unchanged'} | ${linkDelta} |`,
					);
				}
				lines.push('');
			}
			if (diff.conflicts.length > 0) {
				lines.push('Overlapping edits across sessions.');
				for (const c of diff.conflicts) {
					lines.push(`- [[${c.replace(/\.md$/i, '')}]]`);
				}
				lines.push('');
			}
		}
	}

	return `${lines.join('\n').trimEnd()}\n`;
}

export function evaluateClaudeVaultBridge(input: BridgeInput): BridgeReport {
	const isProUser = Boolean(input.isPro);
	const requestedTargets =
		input.targets && input.targets.length > 0 ? input.targets : (['claude-md'] as BridgeTarget[]);
	const uniqueTargets = [...new Set(requestedTargets)];

	const effectiveTargets = isProUser
		? uniqueTargets
		: uniqueTargets.filter((t) => !isProTarget(t));
	const finalTargets: BridgeTarget[] =
		effectiveTargets.length > 0 ? effectiveTargets : ['claude-md'];
	const gatedTargets = !isProUser && uniqueTargets.some((t) => isProTarget(t));

	const requestedBudget = Number.isFinite(input.tokenBudget)
		? Math.max(200, Math.floor(input.tokenBudget ?? DEFAULT_TOKEN_BUDGET))
		: DEFAULT_TOKEN_BUDGET;
	const maxAllowedBudget = isProUser ? PRO_MAX_TOKEN_BUDGET : FREE_MAX_TOKEN_BUDGET;
	const effectiveTokenBudget = Math.min(requestedBudget, maxAllowedBudget);
	const gatedBudget = !isProUser && requestedBudget > FREE_MAX_TOKEN_BUDGET;

	const rawSessions = input.sessions ?? [];
	const gatedSessions = !isProUser && rawSessions.length > 1;
	const activeSessions = isProUser ? rawSessions : rawSessions.slice(-1);

	const sessionDiffs = activeSessions.map(diffSessionSnapshots);

	// Cross-session conflict detection (Pro only when 2+ sessions touch the same path)
	let conflictCount = 0;
	if (isProUser && sessionDiffs.length > 1) {
		const pathTouchCount = new Map<string, number>();
		for (const diff of sessionDiffs) {
			for (const file of diff.files) {
				pathTouchCount.set(file.path, (pathTouchCount.get(file.path) ?? 0) + 1);
			}
		}
		const conflictPaths = [...pathTouchCount.entries()]
			.filter(([, count]) => count > 1)
			.map(([p]) => p)
			.sort((a, b) => a.localeCompare(b));
		conflictCount = conflictPaths.length;
		for (const diff of sessionDiffs) {
			const touched = new Set(diff.files.map((f) => f.path));
			diff.conflicts = conflictPaths.filter((p) => touched.has(p));
		}
	}

	const scopedNotes = selectScopedNotes(input);
	const scopeParts: string[] = [];
	if (input.scopeFolders && input.scopeFolders.length > 0) {
		scopeParts.push(`folders=${input.scopeFolders.join(',')}`);
	}
	if (input.scopeTags && input.scopeTags.length > 0) {
		scopeParts.push(`tags=${input.scopeTags.join(',')}`);
	}
	if (input.activeNotePath) {
		scopeParts.push(`active=${input.activeNotePath}`);
	}
	const scopeLabel = scopeParts.length > 0 ? scopeParts.join('; ') : 'all-vault';
	const headingsOnly = Boolean(input.includeHeadingsOnly);

	const packets: CompiledPacket[] = finalTargets.map((target) => {
		if (target === 'codex-bundle') {
			return compileCodexBundle(
				scopedNotes,
				effectiveTokenBudget,
				headingsOnly,
				scopeLabel,
				sessionDiffs,
			);
		}
		return compileMarkdownTarget(
			target,
			scopedNotes,
			effectiveTokenBudget,
			headingsOnly,
			scopeLabel,
		);
	});

	const logFolder = (input.sessionLogFolder ?? 'Agent Sessions').trim().replace(/^\/+|\/+$/g, '') || 'Agent Sessions';
	const lastSessionId = sessionDiffs[sessionDiffs.length - 1]?.sessionId ?? 'vault-sync';
	const safeId = lastSessionId.replace(/[^a-zA-Z0-9._-]+/g, '-');
	const summaryFilename = `${logFolder}/session-${safeId}.md`;
	const summaryMarkdown = renderSessionSummaryNote(sessionDiffs, packets, scopeLabel);

	return {
		effectiveTargets: finalTargets,
		effectiveTokenBudget,
		gatedTargets,
		gatedBudget,
		gatedSessions,
		scopedNoteCount: scopedNotes.length,
		packets,
		sessionDiffs,
		conflictCount,
		summaryFilename,
		summaryMarkdown,
	};
}
