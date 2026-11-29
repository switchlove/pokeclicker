const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { setAcsrqSetting } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the "Possible Loot" #battleContainer footer row, gated by the
// showLoot setting and acsrqFooter.showLoot/missingLoot (acsrq-ui.js).
// Unlike missingShinies, missingLoot doesn't filter by catch status - it
// just lists every loot table entry (humanified, deduped), so the
// "expected" recompute here is much simpler than needed-shiny.spec.js's.
test.describe('Possible Loot battle footer widget', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        // Drop pre-existing, environment-level noise (e.g. the translations
        // CDN/submodule 404s every page load hits in this dev setup) so the
        // final assertion only reflects errors this spec's own actions cause.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    const row = () => page.locator('#battleContainer .card-footer tr', { hasText: 'Possible Loot' });

    test('is hidden while on a route, even with showLoot enabled', async () => {
        await setAcsrqSetting(page, 'showLoot', true);
        await closeSettings(page);
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        await page.waitForTimeout(300);

        await expect(row()).toBeHidden();
    });

    test('is hidden in a dungeon town while showLoot is disabled', async () => {
        await setAcsrqSetting(page, 'showLoot', false);
        await closeSettings(page);
        await page.evaluate(() => MapHelper.moveToTown('Viridian Forest'));
        await page.waitForTimeout(300);

        await expect(row()).toBeHidden();
    });

    test('shows the dungeon\'s deduped loot table once showLoot is enabled', async () => {
        await setAcsrqSetting(page, 'showLoot', true);
        await closeSettings(page);
        await expect(row()).toBeVisible();

        const expected = await page.evaluate(() => {
            const dungeon = player.town.dungeon;
            const loots = [];
            for (const key in dungeon?.lootTable) {
                loots.push(...dungeon.lootTable[key].map(({ loot }) => GameConstants.humanifyString(loot)));
            }
            return [...new Set(loots)].join(', ');
        });
        await expect(row().locator('td').nth(1)).toHaveText(expected);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
