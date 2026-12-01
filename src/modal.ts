import { App, Modal, Notice } from 'obsidian';
import {
	FREE_MAX_TOKEN_BUDGET,
	evaluateClaudeVaultBridge,
	isProTarget,
	type BridgeReport,
	type BridgeTarget,
} from './engine';
import type ClaudeVaultBridgePlugin from './main';
import {
	LARGE_BUDGET_PRO_LEAD,
	MULTI_SESSION_PRO_LEAD,
	MULTI_TARGET_PRO_LEAD,
	isPro,
	proNotice,
} from './pro';

export class ClaudeVaultBridgeWorkbenchModal extends Modal {
	private plugin: ClaudeVaultBridgePlugin;
	private target: BridgeTarget;
	private tokenBudget: number;
	private includeLinkedNotes: boolean;
	private includeHeadingsOnly: boolean;
	private folderFilter: string;
	private tagFilter: string;
	private activeNotePath: string | undefined;
	private latestReport: BridgeReport | null = null;
	private summaryEl: HTMLElement | null = null;
	private tableEl: HTMLElement | null = null;
	private previewEl: HTMLElement | null = null;

	constructor(app: App, plugin: ClaudeVaultBridgePlugin, activeNotePath?: string) {
		super(app);
		this.plugin = plugin;
		this.activeNotePath = activeNotePath;
		this.target = plugin.settings.defaultTarget;
		this.tokenBudget = plugin.settings.defaultTokenBudget;
		this.includeLinkedNotes = plugin.settings.includeLinkedNotes;
		this.includeHeadingsOnly = plugin.settings.includeHeadingsOnly;
		this.folderFilter = plugin.settings.scopeFolder;
		this.tagFilter = plugin.settings.scopeTag;
	}

	onOpen(): void {
		this.plugin.trackModal(this);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('cvb-modal');

		contentEl.createEl('h2', { text: 'Claude vault bridge workbench' });

		const controls = contentEl.createDiv({ cls: 'cvb-controls' });

		const targetField = controls.createDiv({ cls: 'cvb-field' });
		targetField.createEl('label', { text: 'Instruction target' });
		const targetSelect = targetField.createEl('select');
		for (const [val, label] of [
			['claude-md', 'CLAUDE.md (free)'],
			['agents-md', 'AGENTS.md (pro)'],
			['cursor-rules', 'Cursor .mdc rules (pro)'],
			['codex-bundle', 'Codex JSON bundle (pro)'],
		]) {
			const opt = targetSelect.createEl('option', { value: val, text: label });
			if (val === this.target) opt.selected = true;
		}
		targetSelect.addEventListener('change', () => {
			const target = targetSelect.value as BridgeTarget;
			if (isProTarget(target) && !isPro()) { proNotice(MULTI_TARGET_PRO_LEAD); }
			this.target = target;
			this.refresh();
		});

		const budgetField = controls.createDiv({ cls: 'cvb-field' });
		budgetField.createEl('label', { text: 'Token budget' });
		const budgetInput = budgetField.createEl('input', {
			type: 'number',
			value: String(this.tokenBudget),
			attr: { min: '200', max: '32000', step: '200' },
		});
		budgetInput.addEventListener('change', () => {
			const budget = Number(budgetInput.value) || 2400;
			if (budget > FREE_MAX_TOKEN_BUDGET && !isPro()) { proNotice(LARGE_BUDGET_PRO_LEAD); }
			this.tokenBudget = budget;
			this.refresh();
		});

		const folderField = controls.createDiv({ cls: 'cvb-field' });
		folderField.createEl('label', { text: 'Folder scope' });
		const folderInput = folderField.createEl('input', {
			type: 'text',
			value: this.folderFilter,
			attr: { placeholder: 'Optional folder prefix' },
		});
		folderInput.addEventListener('input', () => {
			this.folderFilter = folderInput.value.trim();
			this.refresh();
		});

		const tagField = controls.createDiv({ cls: 'cvb-field' });
		tagField.createEl('label', { text: 'Tag scope' });
		const tagInput = tagField.createEl('input', {
			type: 'text',
			value: this.tagFilter,
			attr: { placeholder: 'Optional tag filter' },
		});
		tagInput.addEventListener('input', () => {
			this.tagFilter = tagInput.value.trim();
			this.refresh();
		});

		const actions = contentEl.createDiv({ cls: 'cvb-actions' });

		const copyBtn = actions.createEl('button', { text: 'Copy instruction packet', cls: 'mod-cta' });
		copyBtn.addEventListener('click', () => {
			const packet = this.latestReport?.packets[0];
			if (!packet) {
				new Notice('No compiled packet available.');
				return;
			}
			void navigator.clipboard.writeText(packet.content).then(() => {
				new Notice(`Copied ${packet.filename} (${packet.tokenCount} tokens).`);
			});
		});

		const snapBtn = actions.createEl('button', { text: 'Capture session snapshot' });
		snapBtn.addEventListener('click', () => {
			void this.plugin.captureSessionSnapshot().then(() => {
				const sessionCount = this.plugin.sessions.length;
				if (sessionCount > 1 && !isPro()) { proNotice(MULTI_SESSION_PRO_LEAD); }
				this.refresh();
			});
		});

		const copySummaryBtn = actions.createEl('button', { text: 'Copy session summary' });
		copySummaryBtn.addEventListener('click', () => {
			if (!this.latestReport) {
				new Notice('No session report available.');
				return;
			}
			void navigator.clipboard.writeText(this.latestReport.summaryMarkdown).then(() => {
				new Notice('Copied structured session summary Markdown.');
			});
		});

		const writeBtn = actions.createEl('button', { text: 'Write to vault (pro)' });
		writeBtn.addEventListener('click', () => {
			if (!this.latestReport) return;
			void this.plugin.writeReportToVault(this.latestReport);
		});

		this.summaryEl = contentEl.createDiv({ cls: 'cvb-summary-bar' });
		this.tableEl = contentEl.createDiv({ cls: 'cvb-table-wrap' });
		this.previewEl = contentEl.createEl('pre', { cls: 'cvb-preview' });

		this.refresh();
	}

	onClose(): void {
		this.plugin.untrackModal(this);
		this.contentEl.empty();
	}

	private refresh(): void {
		void this.runEvaluation();
	}

	private async runEvaluation(): Promise<void> {
		const notes = await this.plugin.collectVaultNotes();
		const targets: BridgeTarget[] =
			isPro() && this.target !== 'claude-md' ? ['claude-md', this.target] : [this.target];

		const report = evaluateClaudeVaultBridge({
			notes,
			scopeFolders: this.folderFilter ? [this.folderFilter] : [],
			scopeTags: this.tagFilter ? [this.tagFilter] : [],
			activeNotePath: this.activeNotePath,
			targets,
			tokenBudget: this.tokenBudget,
			includeLinkedNotes: this.includeLinkedNotes,
			includeHeadingsOnly: this.includeHeadingsOnly,
			sessions: this.plugin.sessions,
			sessionLogFolder: this.plugin.settings.sessionLogFolder,
			isPro: isPro(),
		});

		this.latestReport = report;
		this.renderReport(report);
	}

	private renderReport(report: BridgeReport): void {
		if (!this.summaryEl || !this.tableEl || !this.previewEl) return;

		this.summaryEl.empty();
		const primary = report.packets[0];
		this.summaryEl.createSpan({
			text: `Scoped notes: ${report.scopedNoteCount}`,
			cls: 'cvb-stat-accent',
		});
		this.summaryEl.createSpan({
			text: `Packets: ${report.packets.length}`,
			cls: 'cvb-stat',
		});
		this.summaryEl.createSpan({
			text: `Tokens: ${primary?.tokenCount ?? 0} / ${report.effectiveTokenBudget}`,
			cls: 'cvb-stat',
		});
		this.summaryEl.createSpan({
			text: `Sessions: ${report.sessionDiffs.length} (conflicts: ${report.conflictCount})`,
			cls: 'cvb-stat',
		});

		this.tableEl.empty();
		const table = this.tableEl.createEl('table', { cls: 'cvb-table' });
		const thead = table.createEl('thead');
		const headRow = thead.createEl('tr');
		for (const label of ['Packet file', 'Target', 'Tokens', 'Included', 'Truncated']) {
			headRow.createEl('th', { text: label });
		}
		const tbody = table.createEl('tbody');
		for (const p of report.packets) {
			const row = tbody.createEl('tr');
			row.createEl('td', { text: p.filename });
			row.createEl('td', { text: p.target });
			row.createEl('td', { text: String(p.tokenCount) });
			row.createEl('td', { text: String(p.includedNotes.length) });
			row.createEl('td', { text: String(p.truncatedCount) });
		}

		this.previewEl.setText(primary?.content ?? '');
	}
}
