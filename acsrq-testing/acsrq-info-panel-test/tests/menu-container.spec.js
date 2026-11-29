const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { setAcsrqSetting } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers #acsrqContainer (the lefthand "Menu" sidebar card added by
// acsrq-ui.js), independent of any specific bot or info row: its insertion
// point, the botOptions-gated Scripts section, and the two header gear (⏣)
// buttons that jump straight to a specific Settings tab - a shortcut path
// none of the existing shared helpers exercise (they always navigate via
// #startMenu's dropdown instead).
test.describe('ACSRQ sidebar (Menu) container', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        // Drop pre-existing, environment-level noise (e.g. the translations
        // CDN/submodule 404s every page load hits in this dev setup) so the
        // final assertion only reflects errors this spec's own actions cause.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('is inserted immediately after the pokeball selector', async () => {
        const followsPokeballSelector = await page.evaluate(
            () => document.getElementById('pokeballSelector')?.nextElementSibling?.id === 'acsrqContainer',
        );
        expect(followsPokeballSelector).toBe(true);
    });

    test('Scripts section is hidden until botOptions is enabled, and re-hides when disabled', async () => {
        // The shared save.txt fixture already has botOptions saved as true
        // (every other bot suite needs it on), so the "off" state must be
        // forced explicitly rather than assumed from a fresh import.
        await setAcsrqSetting(page, 'botOptions', false);
        await closeSettings(page);
        await expect(page.locator('#acsrqScriptingBody')).toBeHidden();

        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        await expect(page.locator('#acsrqScriptingBody')).toBeVisible();

        await setAcsrqSetting(page, 'botOptions', false);
        await closeSettings(page);
        await expect(page.locator('#acsrqScriptingBody')).toBeHidden();

        // restore for subsequent tests in this file
        await setAcsrqSetting(page, 'botOptions', true);
        await closeSettings(page);
    });

    test('Scripts header gear button opens Settings on the ACSRQ Scripting tab', async () => {
        await page.click('[href="#acsrqScriptingBody"] button');
        await expect(page.locator('#settingsModal')).toBeVisible();
        await expect(page.locator('#settings-acsrq-script')).toBeVisible();
        await closeSettings(page);
    });

    test('Info header gear button opens Settings on the ACSRQ tab', async () => {
        await page.click('[href="#acsrqInfoBody"] button');
        await expect(page.locator('#settingsModal')).toBeVisible();
        await expect(page.locator('#settings-acsrq')).toBeVisible();
        await closeSettings(page);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
