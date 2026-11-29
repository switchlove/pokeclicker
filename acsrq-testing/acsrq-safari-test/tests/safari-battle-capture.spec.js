const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { enterSafariZone, enableSafariBotAndReopen, setSafariOptNone, pauseSafariBotInterval } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

test.describe('Safari bot shiny capture decision', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page);
        // Zero out bait so the bait-feeding branch is skipped and the
        // shiny-capture decision is what actually gets exercised.
        await page.evaluate(() => {
            App.game.farming.berryList[BerryType.Nanab](0);
            App.game.farming.berryList[BerryType.Razz](0);
        });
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

    test('shiny + not-already-caught enemy makes the bot throw a ball', async () => {
        errors.length = 0;
        await page.evaluate(() => {
            window.__origAlreadyCaught = App.game.party.alreadyCaughtPokemon.bind(App.game.party);
            App.game.party.alreadyCaughtPokemon = () => false;
            SafariBattle.load();
            SafariBattle.enemy.shiny = true;
        });
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore - 1);

        await page.waitForTimeout(500);
        expect(errors).toEqual([]);

        await page.evaluate(() => { App.game.party.alreadyCaughtPokemon = window.__origAlreadyCaught; });
    });
});
