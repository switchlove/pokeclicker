const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');

const PLANT_SELECT = '[id="select-botstate.plant"]';
const MUTATE_SELECT = '[id="select-botstate.mutate"]';

test.describe.configure({ mode: 'serial' });

// Unlike every other bot, farmBot has no checkbox-botstate.X - the
// plant/mutate <select> elements themselves are the enable control ('N/A' =
// disabled/idle). This file drives the raw load sequence itself rather than
// the suite's enterFarmMode helper, since enterFarmMode grants the Wailmer
// Pail immediately and would skip past the pre-grant state under test here.
test.describe('Farm Bot select visibility and gating', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('plant/mutate select rows are hidden without the Wailmer Pail (farming.canAccess() false)', async () => {
        // The fixture save is a heavily-progressed dungeon save and may
        // already have the Wailmer Pail. Revoke it explicitly rather than
        // assuming the save starts without it - this is safe because
        // KeyItem only wires up its live re-unlock watcher when it starts
        // locked at construction time (src/modules/keyItems/KeyItem.ts:26-29);
        // an item that loaded already-unlocked has no such watcher, so
        // forcing isUnlocked(false) here will not be silently re-granted.
        await page.evaluate(() => {
            App.game.keyItems.itemList.find((k) => k.id === KeyItemType.Wailmer_pail).isUnlocked(false);
        });
        const hasPail = await page.evaluate(() => App.game.keyItems.hasKeyItem(KeyItemType.Wailmer_pail));
        expect(hasPail).toBe(false);
        await expect(page.locator(PLANT_SELECT)).toBeHidden();
        await expect(page.locator(MUTATE_SELECT)).toBeHidden();
    });

    test('plant/mutate select rows become visible once the Wailmer Pail is granted', async () => {
        await page.evaluate(() => App.game.keyItems.gainKeyItem(KeyItemType.Wailmer_pail, true));
        await expect(page.locator(PLANT_SELECT)).toBeVisible();
        await expect(page.locator(MUTATE_SELECT)).toBeVisible();
    });

    test('both selects default to N/A (disabled/idle) and offer the full option set', async () => {
        // Reset here rather than at the top of the describe block: the
        // initial page load itself generates known, environment-level noise
        // in this dev setup (unreachable translations CDN, one missing map
        // sprite) that's unrelated to farmBot and would otherwise leak into
        // this assertion.
        errors.length = 0;
        await expect(page.locator(PLANT_SELECT)).toHaveValue('N/A');
        await expect(page.locator(MUTATE_SELECT)).toHaveValue('N/A');
        const plantOptions = await page.locator(`${PLANT_SELECT} option`).allTextContents();
        expect(plantOptions).toContain('Unlock Plots');
        expect(plantOptions).toContain('S+L+C+P');
        expect(errors).toEqual([]);
    });

    test('entire ACSRQ scripting card disappears if botOptions is turned back off', async () => {
        await page.evaluate(() => Settings.setSettingByName('botOptions', false));
        await expect(page.locator('#acsrqScriptingBody')).toBeHidden();
        await page.evaluate(() => Settings.setSettingByName('botOptions', true));
        await expect(page.locator(PLANT_SELECT)).toBeVisible();
    });
});
