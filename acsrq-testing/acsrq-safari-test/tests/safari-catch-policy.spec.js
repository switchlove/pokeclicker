const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSafariZone, enableSafariBotAndReopen, setSafariOptNone, setSafariCatch, pauseSafariBotInterval,
} = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the safariCatch setting (src/acsrq/acsrq-ui.js), which drives the
// shouldCapture decision in src/acsrq/acsrq-bots/safariBot.js for any
// non-shiny (or already-shiny-caught) battle encounter:
//   safariCatchN  (default) - don't catch
//   safariCatchAC            - catch only if already caught (EV training)
//   safariCatchE             - catch everything
test.describe('safariCatch catch-policy decisions for non-shiny encounters', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page);
        // Zero out bait so the bait-feeding branch is skipped and the
        // shouldCapture/safariCatch decision is what actually gets exercised.
        await page.evaluate(() => {
            App.game.farming.berryList[BerryType.Nanab](0);
            App.game.farming.berryList[BerryType.Razz](0);
        });
        // Prevent the 'safariOptSC' stop condition from firing (completed safari)
        // and disabling clickEngagedS during enableSafariBotAndReopen's 3s wait.
        await setSafariOptNone(page);
        await enableSafariBotAndReopen(page);
        // Drive each scenario with a single deterministic tick rather than
        // racing the bot's own self-interval.
        await pauseSafariBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    async function forceEncounter(alreadyCaught) {
        await page.evaluate((caught) => {
            // Reset in case a previous scenario's flee/capture animation chain
            // hasn't fully resolved yet.
            SafariBattle.busy(false);
            Safari.inBattle(false);
            window.__origAlreadyCaught = App.game.party.alreadyCaughtPokemon.bind(App.game.party);
            App.game.party.alreadyCaughtPokemon = () => caught;
            SafariBattle.load();
            SafariBattle.enemy.shiny = false;
        }, alreadyCaught);
    }

    async function restoreAlreadyCaught() {
        await page.evaluate(() => { App.game.party.alreadyCaughtPokemon = window.__origAlreadyCaught; });
    }

    test('safariCatchN (default): does not catch a non-shiny, not-already-caught encounter', async () => {
        errors.length = 0;
        await setSafariCatch(page, 'safariCatchN');
        await forceEncounter(false);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
    });

    test('safariCatchN (default): does not catch a non-shiny, already-caught encounter either', async () => {
        errors.length = 0;
        await forceEncounter(true);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
    });

    test('safariCatchAC: catches a non-shiny, already-caught encounter', async () => {
        errors.length = 0;
        await setSafariCatch(page, 'safariCatchAC');
        await forceEncounter(true);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore - 1);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
    });

    test('safariCatchAC: does not catch a non-shiny, not-already-caught encounter', async () => {
        errors.length = 0;
        await forceEncounter(false);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
    });

    test('safariCatchE: catches every non-shiny encounter regardless of caught status', async () => {
        errors.length = 0;
        await setSafariCatch(page, 'safariCatchE');
        await forceEncounter(false);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore - 1);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
    });
});
