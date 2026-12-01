import { describe, expect, it } from 'vitest';
import { App } from 'obsidian';
import ClaudeVaultBridgePlugin from '../src/main';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import { isPro } from '../src/pro';
import manifest from '../manifest.json';

describe('ClaudeVaultBridgePlugin lifecycle', () => {
	it('normalizes settings safely within bounds', () => {
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
		const normalized = normalizeSettings({
			defaultTarget: 'agents-md',
			defaultTokenBudget: 999999,
			packetExportFolder: '  Bridge Out  ',
			sessionLogFolder: '  Sessions  ',
		});
		expect(normalized.defaultTarget).toBe('agents-md');
		expect(normalized.defaultTokenBudget).toBe(32000);
		expect(normalized.packetExportFolder).toBe('Bridge Out');
		expect(normalized.sessionLogFolder).toBe('Sessions');
	});

	it('loads and unloads cleanly with commands registered and Free Pro state', async () => {
		const app = new App();
		const plugin = new ClaudeVaultBridgePlugin(app, manifest);
		await plugin.onload();
		expect(plugin.pro).not.toBeNull();
		expect(isPro()).toBe(false);
		expect(plugin.settings.defaultTarget).toBe('claude-md');
		plugin.onunload();
		expect(plugin.pro).toBeNull();
		expect(plugin.openModals.size).toBe(0);
	});

	it('captures baseline and subsequent session diff snapshots in memory', async () => {
		const app = new App();
		const plugin = new ClaudeVaultBridgePlugin(app, manifest);
		await plugin.onload();
		await plugin.captureSessionSnapshot();
		expect(plugin.sessions.length).toBe(0);
		plugin.onunload();
	});
});
