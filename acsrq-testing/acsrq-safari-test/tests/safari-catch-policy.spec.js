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
        // A "don't catch" tick throws a rock, whose animation chain can end
        // the battle (enemy flees) or hold SafariBattle.busy a few seconds
        // later. Let it finish so it can't land on the encounter forced below.
        await page.waitForFunction(() => !SafariBattle.busy(), undefined, { timeout: 10000 }).catch(() => {});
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

    // safariMinCatch only gates the non-shiny path; catchFactor is pinned so
    // the result doesn't depend on Oak items or the save's Safari level.
    async function pinCatchFactor(value) {
        await page.evaluate((v) => {
            Object.defineProperty(SafariBattle.enemy, 'catchFactor', { get: () => v, configurable: true });
        }, value);
    }

    test('safariMinCatch: skips a throw when the catch chance is below the minimum', async () => {
        errors.length = 0;
        await page.evaluate(() => Settings.setSettingByName('safariMinCatch', 50));
        await forceEncounter(false);
        await pinCatchFactor(30);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
    });

    test('safariMinCatch: throws when the catch chance meets the minimum', async () => {
        errors.length = 0;
        await forceEncounter(false);
        await pinCatchFactor(50);
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore - 1);
        expect(errors).toEqual([]);

        await page.evaluate(() => Settings.setSettingByName('safariMinCatch', 0));
        await restoreAlreadyCaught();
    });

    async function stubPokerus(pokerus) {
        await page.evaluate((p) => {
            window.__origGetPokemon = App.game.party.getPokemon.bind(App.game.party);
            App.game.party.getPokemon = () => ({ pokerus: p });
        }, pokerus);
    }

    async function restoreGetPokemon() {
        await page.evaluate(() => { App.game.party.getPokemon = window.__origGetPokemon; });
    }

    test('safariCatchEV: catches a species whose party Pokémon has contagious Pokérus', async () => {
        errors.length = 0;
        await setSafariCatch(page, 'safariCatchEV');
        await forceEncounter(true);
        await stubPokerus(await page.evaluate(() => GameConstants.Pokerus.Contagious));
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore - 1);
        expect(errors).toEqual([]);

        await restoreGetPokemon();
        await restoreAlreadyCaught();
    });

    test('safariCatchEV: does not catch a species without contagious Pokérus', async () => {
        errors.length = 0;
        await forceEncounter(true);
        await stubPokerus(await page.evaluate(() => GameConstants.Pokerus.Infected));
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        const ballsAfter = await page.evaluate(() => Safari.balls());
        expect(ballsAfter).toBe(ballsBefore);
        expect(errors).toEqual([]);

        await restoreGetPokemon();
        await restoreAlreadyCaught();
    });
});
