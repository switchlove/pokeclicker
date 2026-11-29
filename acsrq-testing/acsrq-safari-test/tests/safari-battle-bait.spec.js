const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { enterSafariZone, enableSafariBotAndReopen, setSafariOptNone, pauseSafariBotInterval } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

test.describe('Safari bot bait-feeding behavior', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page);
        // safariBot.js's bait branch requires more than 25 Nanab berries.
        await page.evaluate(() => App.game.farming.berryList[BerryType.Nanab](30));
        // Prevent the 'safariOptSC' stop condition from firing (completed safari)
        // and disabling clickEngagedS during enableSafariBotAndReopen's 3s wait.
        await setSafariOptNone(page);
        await enableSafariBotAndReopen(page);
        // Pause the bot's own self-ticking interval so it can't race the
        // single deterministic tick this test drives manually below.
        await pauseSafariBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('bot throws Nanab bait when it has more than 25 and the enemy is not already eating', async () => {
        errors.length = 0;
        // Force a non-shiny encounter so the bait branch (which returns before
        // reaching the buggy safariCatch line) is what gets exercised here.
        await page.evaluate(() => {
            SafariBattle.load();
            SafariBattle.enemy.shiny = false;
            SafariBattle.enemy.eating = 0;
        });
        const berriesBefore = await page.evaluate(() => App.game.farming.berryList[BerryType.Nanab]());

        await page.evaluate(() => window.safariBot());

        expect(await page.evaluate(() => SafariBattle.selectedBait() === BaitList.Nanab)).toBe(true);

        // throwBait()'s busy flag doesn't clear until well after this (enemyTurn
        // delay chain totals ~3s), so it's safe to read post-state at 2s.
        await page.waitForTimeout(2000);
        const berriesAfter = await page.evaluate(() => App.game.farming.berryList[BerryType.Nanab]());
        expect(berriesAfter).toBe(berriesBefore - 1);
        expect(errors).toEqual([]);
    });
});
