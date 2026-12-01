import { PluginSettingTab, Setting, type App, type SettingDefinitionItem } from 'obsidian';
import {
	proNoticeKind,
	renderProValueCard,
	sponsorsSettingItemsWithWhatPro,
} from './license/github-obsidian';
import { helloSettingItems } from './hello/settings';
import {
	DEFAULT_TOKEN_BUDGET,
	FREE_MAX_TOKEN_BUDGET,
	PRO_MAX_TOKEN_BUDGET,
	type BridgeTarget,
} from './engine';
import type ClaudeVaultBridgePlugin from './main';
import { PLUGIN_ID, PRO_UI } from './pro';

export interface ClaudeVaultBridgeSettings {
	defaultTarget: BridgeTarget;
	defaultTokenBudget: number;
	includeLinkedNotes: boolean;
	includeHeadingsOnly: boolean;
	scopeFolder: string;
	scopeTag: string;
	packetExportFolder: string;
	sessionLogFolder: string;
}

export const DEFAULT_SETTINGS: ClaudeVaultBridgeSettings = {
	defaultTarget: 'claude-md',
	defaultTokenBudget: DEFAULT_TOKEN_BUDGET,
	includeLinkedNotes: true,
	includeHeadingsOnly: false,
	scopeFolder: '',
	scopeTag: '',
	packetExportFolder: 'Agent Bridge',
	sessionLogFolder: 'Agent Sessions',
};

const VALID_TARGETS = new Set<BridgeTarget>([
	'claude-md',
	'agents-md',
	'cursor-rules',
	'codex-bundle',
]);

function isTarget(v: unknown): v is BridgeTarget {
	return typeof v === 'string' && VALID_TARGETS.has(v as BridgeTarget);
}

export function normalizeSettings(
	raw: Partial<ClaudeVaultBridgeSettings> | null | undefined,
): ClaudeVaultBridgeSettings {
	const budget = Number(raw?.defaultTokenBudget);
	const target =
		raw?.defaultTarget && VALID_TARGETS.has(raw.defaultTarget)
			? raw.defaultTarget
			: DEFAULT_SETTINGS.defaultTarget;

	return {
		defaultTarget: target,
		defaultTokenBudget: Number.isFinite(budget)
			? Math.max(200, Math.min(PRO_MAX_TOKEN_BUDGET, Math.floor(budget)))
			: DEFAULT_SETTINGS.defaultTokenBudget,
		includeLinkedNotes:
			typeof raw?.includeLinkedNotes === 'boolean'
				? raw.includeLinkedNotes
				: DEFAULT_SETTINGS.includeLinkedNotes,
		includeHeadingsOnly:
			typeof raw?.includeHeadingsOnly === 'boolean'
				? raw.includeHeadingsOnly
				: DEFAULT_SETTINGS.includeHeadingsOnly,
		scopeFolder: typeof raw?.scopeFolder === 'string' ? raw.scopeFolder.trim() : '',
		scopeTag: typeof raw?.scopeTag === 'string' ? raw.scopeTag.trim() : '',
		packetExportFolder:
			typeof raw?.packetExportFolder === 'string' && raw.packetExportFolder.trim()
				? raw.packetExportFolder.trim()
				: DEFAULT_SETTINGS.packetExportFolder,
		sessionLogFolder:
			typeof raw?.sessionLogFolder === 'string' && raw.sessionLogFolder.trim()
				? raw.sessionLogFolder.trim()
				: DEFAULT_SETTINGS.sessionLogFolder,
	};
}

export class ClaudeVaultBridgeSettingTab extends PluginSettingTab {
	private plugin: ClaudeVaultBridgePlugin;

	constructor(app: App, plugin: ClaudeVaultBridgePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			...(this.plugin.hello ? helloSettingItems(this.plugin.hello) : []),
			{
				name: 'Bridge defaults',
				items: [
					{
						name: 'Default instruction target',
						desc: 'Free compiles CLAUDE.md. Pro adds AGENTS.md, Cursor .mdc rules, and Codex JSON bundles.',
						control: {
							type: 'dropdown',
							key: 'defaultTarget',
							options: {
								'claude-md': 'CLAUDE.md (free)',
								'agents-md': 'AGENTS.md (pro)',
								'cursor-rules': 'Cursor .mdc rules (pro)',
								'codex-bundle': 'Codex JSON bundle (pro)',
							},
						},
					},
					{
						name: 'Default token budget',
						desc: `Maximum tokens per compiled instruction packet (free cap ${FREE_MAX_TOKEN_BUDGET}, pro up to ${PRO_MAX_TOKEN_BUDGET}).`,
						control: {
							type: 'text',
							key: 'defaultTokenBudget',
							placeholder: '2400',
						},
					},
					{
						name: 'Include linked notes',
						desc: 'Pull direct outgoing wikilinks from the active note into the scoped packet.',
						control: {
							type: 'toggle',
							key: 'includeLinkedNotes',
						},
					},
					{
						name: 'Headings only',
						desc: 'Compile heading outlines instead of full note bodies to save context tokens.',
						control: {
							type: 'toggle',
							key: 'includeHeadingsOnly',
						},
					},
					{
						name: 'Default folder scope',
						desc: 'Optional folder prefix to restrict compiled instruction packets.',
						control: {
							type: 'text',
							key: 'scopeFolder',
							placeholder: 'Architecture',
						},
					},
					{
						name: 'Default tag scope',
						desc: 'Optional tag filter (with or without #) to restrict compiled packets.',
						control: {
							type: 'text',
							key: 'scopeTag',
							placeholder: 'backend',
						},
					},
					{
						name: 'Packet export folder',
						desc: 'Vault folder where Pro writes compiled instruction packets.',
						control: {
							type: 'text',
							key: 'packetExportFolder',
							placeholder: 'Agent Bridge',
						},
					},
					{
						name: 'Session log folder',
						desc: 'Vault folder where Pro writes structured session summary notes.',
						control: {
							type: 'text',
							key: 'sessionLogFolder',
							placeholder: 'Agent Sessions',
						},
					},
				],
			},
			{
				name: 'Pro catalog value',
				visible: () => !this.plugin.pro || proNoticeKind(this.plugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: PLUGIN_ID,
						surface: 'settings',
						detail: PRO_UI.proSummary,
					});
				},
			},
			...(this.plugin.pro
				? sponsorsSettingItemsWithWhatPro(this.plugin.pro, PRO_UI, () => this.plugin.openWhatPro())
				: []),
		];
	}

	getControlValue(key: string): unknown {
		if (key === 'defaultTokenBudget') return String(this.plugin.settings.defaultTokenBudget);
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === 'defaultTarget' && isTarget(value)) {
			this.plugin.settings.defaultTarget = value;
		} else if (key === 'defaultTokenBudget') {
			this.plugin.settings.defaultTokenBudget = Number(value) || DEFAULT_SETTINGS.defaultTokenBudget;
		} else if (key === 'includeLinkedNotes' && typeof value === 'boolean') {
			this.plugin.settings.includeLinkedNotes = value;
		} else if (key === 'includeHeadingsOnly' && typeof value === 'boolean') {
			this.plugin.settings.includeHeadingsOnly = value;
		} else if (key === 'scopeFolder' && typeof value === 'string') {
			this.plugin.settings.scopeFolder = value.trim();
		} else if (key === 'scopeTag' && typeof value === 'string') {
			this.plugin.settings.scopeTag = value.trim();
		} else if (key === 'packetExportFolder' && typeof value === 'string') {
			this.plugin.settings.packetExportFolder = value.trim() || 'Agent Bridge';
		} else if (key === 'sessionLogFolder' && typeof value === 'string') {
			this.plugin.settings.sessionLogFolder = value.trim() || 'Agent Sessions';
		}
		this.plugin.settings = normalizeSettings(this.plugin.settings);
		await this.plugin.saveSettings();
	}
}
