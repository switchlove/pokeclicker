const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, reloadAndContinue, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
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

    // The shared save.txt fixture has the box saved at the top of the right
    // column (modules.right-column = 'acsrqContainer|breedingDisplay').
    test('is placed where the save\'s module order puts it', async () => {
        const placement = await page.evaluate(() => {
            const container = document.getElementById('acsrqContainer');
            return { column: container?.parentNode?.id, next: container?.nextElementSibling?.id };
        });
        expect(placement).toEqual({ column: 'right-column', next: 'breedingDisplay' });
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

    // The game re-sorts its cards from the saved modules.<column> orders in
    // SortModules(), during Save.load() - before acsrqInfo() creates the box -
    // so acsrq-ui.js has to move the box itself once it exists.
    test('keeps a saved position in another column across a reload', async () => {
        const target = await page.evaluate(() => {
            const container = document.getElementById('acsrqContainer');
            const from = container.parentNode;
            const to = document.getElementById(from.id === 'right-column' ? 'left-column' : 'right-column');
            const ids = (el) => [...el.children].filter((c) => c.matches('.card.sortable') && c.id).map((c) => c.id);

            const toIds = ids(to);
            const anchor = toIds[0];
            // Same thing Sortable's store writes after a drag: the box after
            // the first card of the other column.
            Settings.setSettingByName(`modules.${to.id}`, [anchor, container.id, ...toIds.slice(1)].join('|'));
            Settings.setSettingByName(`modules.${from.id}`, ids(from).filter((id) => id !== container.id).join('|'));
            Save.store(player);
            return { column: to.id, anchor };
        });
        expect(target.anchor).toBeTruthy();

        await reloadAndContinue(page);
        errors.length = 0;

        const placement = await page.evaluate(() => {
            const container = document.getElementById('acsrqContainer');
            return {
                column: container?.parentNode?.id,
                previous: container?.previousElementSibling?.id,
                afterPokeballs: document.getElementById('pokeballSelector')?.nextElementSibling?.id === 'acsrqContainer',
            };
        });
        expect(placement.column).toBe(target.column);
        expect(placement.previous).toBe(target.anchor);
        expect(placement.afterPokeballs).toBe(false);
    });

    test('with no saved position, is inserted immediately after the pokeball selector', async () => {
        await page.evaluate(() => {
            Settings.list
                .filter((setting) => setting.name.startsWith('modules.'))
                .forEach((setting) => setting.set(String(setting.value || '').split('|').filter((id) => id && id !== 'acsrqContainer').join('|')));
            Save.store(player);
        });

        await reloadAndContinue(page);
        errors.length = 0;

        const followsPokeballSelector = await page.evaluate(
            () => document.getElementById('pokeballSelector')?.nextElementSibling?.id === 'acsrqContainer',
        );
        expect(followsPokeballSelector).toBe(true);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
