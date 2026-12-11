const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { enterPokeballContext, clickBallBuyOpt } = require('./_helpers');


// The picker (acsrqInfo.PokeballPicker, src/acsrq/acsrq-ui.js) renders one
// <img class="pokeball-small clickable"> per Setting.getValidOptions() entry
// for ballBuyOpts, in declared option order: None(-1), Pokeball(0),
// Greatball(1), Ultraball(2). None of these SettingOptions carry a
// requirement, so all 4 are always unlocked/rendered - there's no
// disabled/hidden-icon scenario to test here, unlike every other suite's
// checkbox-gating file. This suite's equivalent "gating" surface is purely
// the selected/unselected visual state (the `pokeball-selected` class) and
// the underlying setting value moving together as icons are clicked.
test.describe.configure({ mode: 'serial' });

test.describe('Pokeball picker UI', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterPokeballContext(page);
        // loadGame's own navigation/asset-loading triggers ambient console
        // noise (404s for assets unrelated to ballBot) - reset here so the
        // final assertion only reflects errors from this file's interactions.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('fresh load: None icon is selected by default', async () => {
        expect(await page.evaluate(() => Settings.getSetting('ballBuyOpts').observableValue())).toBe(-1);
        const icons = page.locator('#acsrqScriptingBody img.pokeball-small');
        await expect(icons.nth(0)).toHaveClass(/pokeball-selected/);
        await expect(icons.nth(1)).not.toHaveClass(/pokeball-selected/);
        await expect(icons.nth(2)).not.toHaveClass(/pokeball-selected/);
        await expect(icons.nth(3)).not.toHaveClass(/pokeball-selected/);
    });

    test('clicking the Pokeball icon selects it and deselects None', async () => {
        await clickBallBuyOpt(page, 0);

        expect(await page.evaluate(() => Settings.getSetting('ballBuyOpts').observableValue())).toBe(0);
        const icons = page.locator('#acsrqScriptingBody img.pokeball-small');
        await expect(icons.nth(0)).not.toHaveClass(/pokeball-selected/);
        await expect(icons.nth(1)).toHaveClass(/pokeball-selected/);
    });

    test('clicking Greatball then Ultraball moves the selection each time', async () => {
        await clickBallBuyOpt(page, 1);
        expect(await page.evaluate(() => Settings.getSetting('ballBuyOpts').observableValue())).toBe(1);
        let icons = page.locator('#acsrqScriptingBody img.pokeball-small');
        await expect(icons.nth(1)).not.toHaveClass(/pokeball-selected/);
        await expect(icons.nth(2)).toHaveClass(/pokeball-selected/);

        await clickBallBuyOpt(page, 2);
        expect(await page.evaluate(() => Settings.getSetting('ballBuyOpts').observableValue())).toBe(2);
        icons = page.locator('#acsrqScriptingBody img.pokeball-small');
        await expect(icons.nth(2)).not.toHaveClass(/pokeball-selected/);
        await expect(icons.nth(3)).toHaveClass(/pokeball-selected/);
    });

    test('clicking back to None deselects Ultraball and reselects None', async () => {
        await clickBallBuyOpt(page, -1);

        expect(await page.evaluate(() => Settings.getSetting('ballBuyOpts').observableValue())).toBe(-1);
        const icons = page.locator('#acsrqScriptingBody img.pokeball-small');
        await expect(icons.nth(3)).not.toHaveClass(/pokeball-selected/);
        await expect(icons.nth(0)).toHaveClass(/pokeball-selected/);
    });

    test('no console errors were raised by any picker interaction', async () => {
        expect(errors).toEqual([]);
    });
});
