const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Covers the "Region Uniques" info row, bound to the acsrqInfo.uniqueRegion
// ko.pureComputed (acsrq-ui.js), which reads the "<Region> Master"
// achievement's own progress text for the player's current region.
test.describe('Region Uniques info row', () => {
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

    async function readRow(p) {
        const text = await p.locator('#acsrqInfoBody tr', { hasText: 'Region Uniques' }).locator('td').first().textContent();
        return text.trim();
    }

    test('matches the current region\'s "<Region> Master" achievement progress text', async () => {
        const expected = await page.evaluate(() => {
            const achievement = AchievementHandler.findByName(`${GameConstants.camelCaseToString(GameConstants.Region[player.region])} Master`);
            return achievement.getProgressText();
        });

        expect(await readRow(page)).toBe(expected);
    });

    test('switches to a different region\'s own achievement after moving there', async () => {
        await page.evaluate(() => MapHelper.moveToTown(GameConstants.StartingTowns[GameConstants.Region.johto]));
        await page.waitForTimeout(500);

        const expected = await page.evaluate(() => {
            const achievement = AchievementHandler.findByName(`${GameConstants.camelCaseToString(GameConstants.Region[player.region])} Master`);
            return achievement.getProgressText();
        });

        expect(await readRow(page)).toBe(expected);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
