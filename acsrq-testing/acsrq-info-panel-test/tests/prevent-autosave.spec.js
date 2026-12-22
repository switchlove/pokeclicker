const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, reloadAndContinue, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Covers ACSRQ's "Prevent AutoSave" (disableSave) setting. The game's own
// Game.save() only checks its 'disableAutoSave' setting, so acsrq-ui.js wraps
// Game.prototype.save to also skip while disableSave is on. Game.save() is what
// both the tick autosave and window.onbeforeunload call - the SR bot relies on
// the latter not saving when it reloads the page after a failed hatch.
//
// Each "does it save" check plants a sentinel in localStorage['save' + key] and
// calls App.game.save(): if the sentinel survives, nothing was written.
test.describe('ACSRQ Prevent AutoSave', () => {
    let page;
    let errors;

    const SENTINEL = '"acsrq-prevent-autosave-sentinel"';

    const saveWrites = () => page.evaluate((sentinel) => {
        localStorage.setItem(`save${Save.key}`, sentinel);
        App.game.save();
        const wrote = localStorage.getItem(`save${Save.key}`) !== sentinel;
        if (!wrote) {
            // Put the real save back so a later reload doesn't load the sentinel.
            Save.store(player);
        }
        return wrote;
    }, SENTINEL);

    const setSetting = (name, value) => page.evaluate(([n, v]) => Settings.setSettingByName(n, v), [name, value]);

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('with both settings off, App.game.save() writes the save', async () => {
        await setSetting('disableSave', false);
        await setSetting('disableAutoSave', false);
        expect(await saveWrites()).toBe(true);
    });

    test('ACSRQ disableSave alone stops App.game.save()', async () => {
        await setSetting('disableSave', true);
        await setSetting('disableAutoSave', false);
        expect(await saveWrites()).toBe(false);
    });

    test('the game\'s own disableAutoSave alone still stops App.game.save()', async () => {
        await setSetting('disableSave', false);
        await setSetting('disableAutoSave', true);
        expect(await saveWrites()).toBe(false);
        await setSetting('disableAutoSave', false);
    });

    test('manual saves (Save.store) still go through with disableSave on', async () => {
        await setSetting('disableSave', true);
        const wrote = await page.evaluate((sentinel) => {
            localStorage.setItem(`save${Save.key}`, sentinel);
            Save.store(player);
            return localStorage.getItem(`save${Save.key}`) !== sentinel;
        }, SENTINEL);
        expect(wrote).toBe(true);
    });

    test('with disableSave on, a reload does not save unsaved progress', async () => {
        // Offline earnings on the reload would add money of their own.
        await setSetting('disableOfflineProgress', true);
        await setSetting('disableSave', true);
        const stored = await page.evaluate(() => {
            Save.store(player);
            return App.game.wallet.currencies[GameConstants.Currency.money]();
        });

        const BIG = 1e12;
        await page.evaluate((amount) => {
            App.game.wallet.addAmount(new Amount(amount, GameConstants.Currency.money), true);
        }, BIG);

        await reloadAndContinue(page);
        errors.length = 0;

        const afterReload = await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.money]());
        // Route battles can earn a little money while the page runs; the
        // unsaved 1e12 is what must be gone.
        expect(afterReload).toBeLessThan(stored + BIG / 2);
        expect(await page.evaluate(() => Settings.getSetting('disableSave').value)).toBe(true);
    });

    test('with disableSave off, a reload saves progress', async () => {
        await setSetting('disableSave', false);
        const before = await page.evaluate(() => {
            Save.store(player);
            return App.game.wallet.currencies[GameConstants.Currency.money]();
        });

        const BIG = 1e12;
        await page.evaluate((amount) => {
            App.game.wallet.addAmount(new Amount(amount, GameConstants.Currency.money), true);
        }, BIG);

        await reloadAndContinue(page);
        errors.length = 0;

        const afterReload = await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.money]());
        expect(afterReload).toBeGreaterThanOrEqual(before + BIG);

        // Restore defaults for later specs sharing the save.
        await setSetting('disableOfflineProgress', false);
        await page.evaluate(() => Save.store(player));
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
