import { Modal, Notice, Plugin, TFile, normalizePath } from 'obsidian';
import type { SponsorsManager } from './license/index';
import { WHAT_PRO_TITLE, createGitHubSponsors } from './license/github-obsidian';
import { setupHello, type HelloController } from './hello/index';
import {
	evaluateClaudeVaultBridge,
	parseMarkdownHeadings,
	type BridgeReport,
	type SessionFileSnapshot,
	type SessionRecord,
	type VaultNoteRecord,
} from './engine';
import { ClaudeVaultBridgeWorkbenchModal } from './modal';
import {
	SPONSORS,
	UPGRADE_COMMAND_ID,
	UPGRADE_COMMAND_NAME,
	WRITEBACK_PRO_LEAD,
	bindPro,
	bindWhatPro,
	isPro,
	openUpgradePage,
	proNotice,
	resetPro,
} from './pro';
import {
	ClaudeVaultBridgeSettingTab,
	DEFAULT_SETTINGS,
	normalizeSettings,
	type ClaudeVaultBridgeSettings,
} from './settings';
import { openWhatPro } from './what-pro';
import WHATS_NEW from './whats-new.json';

const PRO_TICK_MS = 6 * 60 * 60 * 1000;

export default class ClaudeVaultBridgePlugin extends Plugin {
	settings: ClaudeVaultBridgeSettings = { ...DEFAULT_SETTINGS };
	pro: SponsorsManager | null = null;
	hello: HelloController | null = null;
	private settingTab: ClaudeVaultBridgeSettingTab | null = null;
	readonly openModals = new Set<Modal>();
	sessions: SessionRecord[] = [];
	private baselineSnapshots: SessionFileSnapshot[] = [];

	trackModal(modal: Modal): void {
		this.openModals.add(modal);
	}

	untrackModal(modal: Modal): void {
		this.openModals.delete(modal);
	}

	async onload(): Promise<void> {
		this.hello = setupHello(this, WHATS_NEW);
		await this.loadSettings();

		const pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		pro.init();
		this.pro = pro;
		bindPro(pro);
		bindWhatPro(() => this.openWhatPro());
		this.register(
			pro.onChange(() => {
				this.settingTab?.update();
			}),
		);

		this.settingTab = new ClaudeVaultBridgeSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.addRibbonIcon('terminal', 'Open vault bridge workbench', () => {
			this.openWorkbench();
		});

		this.addCommand({
			id: 'open-claude-vault-bridge-workbench',
			name: 'Open vault bridge workbench',
			callback: () => this.openWorkbench(),
		});

		this.addCommand({
			id: 'copy-scoped-claude-md-packet',
			name: 'Copy scoped CLAUDE.md packet for active note',
			callback: () => {
				void this.copyActivePacket();
			},
		});

		this.addCommand({
			id: 'capture-agent-session-snapshot',
			name: 'Capture agent session snapshot',
			callback: () => {
				void this.captureSessionSnapshot();
			},
		});

		this.addCommand({
			id: 'write-bridge-packets-to-vault',
			name: 'Write compiled packets and session summary to vault',
			callback: () => {
				void this.writeCurrentBridgeToVault();
			},
		});

		this.addCommand({
			id: 'what-pro-adds',
			name: WHAT_PRO_TITLE,
			callback: () => this.openWhatPro(),
		});

		this.addCommand({
			id: UPGRADE_COMMAND_ID,
			name: UPGRADE_COMMAND_NAME,
			callback: () => {
				openUpgradePage('command');
			},
		});

		this.registerInterval(
			window.setInterval(() => {
				void pro.refresh();
			}, PRO_TICK_MS),
		);
	}

	onunload(): void {
		for (const modal of [...this.openModals]) {
			modal.close();
		}
		this.openModals.clear();
		resetPro();
		this.pro = null;
		this.hello = null;
	}

	openWorkbench(): void {
		const active = this.app.workspace.getActiveFile();
		new ClaudeVaultBridgeWorkbenchModal(this.app, this, active?.path).open();
	}

	openWhatPro(): void {
		openWhatPro(this.app, this.pro, this.manifest.id, this.manifest.name);
	}

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<ClaudeVaultBridgeSettings> | null;
		this.settings = normalizeSettings(raw);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async collectVaultNotes(): Promise<VaultNoteRecord[]> {
		const files = this.app.vault.getMarkdownFiles();
		const records: VaultNoteRecord[] = [];
		for (const file of files) {
			const cache = this.app.metadataCache.getFileCache(file);
			const content = await this.app.vault.cachedRead(file);
			const tags: string[] = [];
			if (cache?.tags) {
				for (const t of cache.tags) tags.push(t.tag);
			}
			const fmTags = cache?.frontmatter?.tags as unknown;
			if (Array.isArray(fmTags)) {
				for (const t of fmTags) {
					if (typeof t === 'string') tags.push(t);
				}
			}
			const outgoingLinks: string[] = [];
			if (cache?.links) {
				for (const link of cache.links) {
					if (link.link) outgoingLinks.push(link.link);
				}
			}
			records.push({
				path: file.path,
				basename: file.basename,
				folder: file.parent?.path ?? '',
				tags,
				headings: parseMarkdownHeadings(content),
				content,
				outgoingLinks,
				modifiedAt: file.stat?.mtime,
			});
		}
		return records;
	}

	async captureSessionSnapshot(): Promise<void> {
		const files = this.app.vault.getMarkdownFiles();
		const current: SessionFileSnapshot[] = [];
		for (const file of files) {
			const content = await this.app.vault.cachedRead(file);
			current.push({
				path: file.path,
				content,
				modifiedAt: file.stat?.mtime,
			});
		}

		if (this.baselineSnapshots.length === 0) {
			this.baselineSnapshots = current;
			new Notice(`Captured baseline snapshot of ${current.length} notes.`);
			return;
		}

		const id = `session-${this.sessions.length + 1}`;
		this.sessions.push({
			sessionId: id,
			agent: 'claude-code',
			before: this.baselineSnapshots,
			after: current,
		});
		this.baselineSnapshots = current;
		new Notice(`Recorded session diff ${id}.`);
	}

	async copyActivePacket(): Promise<void> {
		const active = this.app.workspace.getActiveFile();
		const notes = await this.collectVaultNotes();
		const report = evaluateClaudeVaultBridge({
			notes,
			scopeFolders: this.settings.scopeFolder ? [this.settings.scopeFolder] : [],
			scopeTags: this.settings.scopeTag ? [this.settings.scopeTag] : [],
			activeNotePath: active?.path,
			targets: [this.settings.defaultTarget],
			tokenBudget: this.settings.defaultTokenBudget,
			includeLinkedNotes: this.settings.includeLinkedNotes,
			includeHeadingsOnly: this.settings.includeHeadingsOnly,
			sessions: this.sessions,
			sessionLogFolder: this.settings.sessionLogFolder,
			isPro: isPro(),
		});
		const primary = report.packets[0];
		if (!primary) {
			new Notice('No instruction packet could be compiled.');
			return;
		}
		await navigator.clipboard.writeText(primary.content);
		new Notice(`Copied ${primary.filename} (${primary.tokenCount} tokens).`);
	}

	async writeCurrentBridgeToVault(): Promise<void> {
		if (!isPro()) { proNotice(WRITEBACK_PRO_LEAD); return; }
		const active = this.app.workspace.getActiveFile();
		const notes = await this.collectVaultNotes();
		const report = evaluateClaudeVaultBridge({
			notes,
			scopeFolders: this.settings.scopeFolder ? [this.settings.scopeFolder] : [],
			scopeTags: this.settings.scopeTag ? [this.settings.scopeTag] : [],
			activeNotePath: active?.path,
			targets: ['claude-md', 'agents-md', 'cursor-rules', 'codex-bundle'],
			tokenBudget: this.settings.defaultTokenBudget,
			includeLinkedNotes: this.settings.includeLinkedNotes,
			includeHeadingsOnly: this.settings.includeHeadingsOnly,
			sessions: this.sessions,
			sessionLogFolder: this.settings.sessionLogFolder,
			isPro: true,
		});
		await this.writeReportToVault(report);
	}

	async writeReportToVault(report: BridgeReport): Promise<void> {
		if (!isPro()) {
			proNotice(WRITEBACK_PRO_LEAD);
			return;
		}
		const folder = normalizePath(this.settings.packetExportFolder || 'Agent Bridge');
		await this.ensureFolder(folder);

		for (const packet of report.packets) {
			const cleanName = packet.filename.replace(/^\.+/, '').replace(/\//g, '-');
			const outPath = normalizePath(`${folder}/${cleanName}`);
			await this.upsertVaultFile(outPath, packet.content);
		}

		const summaryPath = normalizePath(report.summaryFilename);
		const summaryParent = summaryPath.includes('/') ? summaryPath.slice(0, summaryPath.lastIndexOf('/')) : '';
		if (summaryParent) {
			await this.ensureFolder(summaryParent);
		}
		await this.upsertVaultFile(summaryPath, report.summaryMarkdown);
		new Notice(`Wrote ${report.packets.length} packet(s) and ${summaryPath} to vault.`);
	}

	private async ensureFolder(folderPath: string): Promise<void> {
		const parts = folderPath.split('/').filter(Boolean);
		let current = '';
		for (const part of parts) {
			current = current ? `${current}/${part}` : part;
			if (!this.app.vault.getAbstractFileByPath(current)) {
				await this.app.vault.createFolder(current);
			}
		}
	}

	private async upsertVaultFile(path: string, content: string): Promise<void> {
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			await this.app.vault.modify(existing, content);
		} else {
			await this.app.vault.create(path, content);
		}
	}
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
