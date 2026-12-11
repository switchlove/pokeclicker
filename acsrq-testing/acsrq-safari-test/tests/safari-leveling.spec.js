const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSafariZone, enableSafariBotAndReopen, setSafariOptNone, setSafariLevelTarget, pauseSafariBotInterval,
} = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Safari Level (src/scripts/safari/Safari.ts) is derived entirely from
// lifetime statistics - there's no manual "level up" action. This covers two
// new bot behaviors built on top of it:
//   1. safariOpts: 'safariOptLvl' + maxSafariLvl - a stop-condition that runs
//      the bot until a target Safari Level is reached.
//   2. safariBot.js's battle decision now throws Rocks (worth as much XP as
//      a Ball) on encounters it isn't going to catch, instead of immediately
//      running, while there's still level left to gain - capped at
//      safariBot.maxRockThrows per encounter.
test.describe('Safari Level stop-condition and XP-maximizing battle strategy', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page);
        // Prevent the 'safariOptSC' stop condition from firing (completed safari)
        // and disabling clickEngagedS during enableSafariBotAndReopen's 3s wait.
        // Individual tests switch to 'safariOptLvl' when exercising level logic.
        await setSafariOptNone(page);
        await enableSafariBotAndReopen(page);
        // Drive each scenario with a single deterministic tick rather than
        // racing the bot's own self-interval.
        await pauseSafariBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    async function forceDecliningEncounter() {
        await page.evaluate(() => {
            // Reset in case a previous scenario's flee/capture animation chain
            // hasn't fully resolved yet.
            SafariBattle.busy(false);
            Safari.inBattle(false);
            App.game.farming.berryList[BerryType.Nanab](0);
            App.game.farming.berryList[BerryType.Razz](0);
            window.__origAlreadyCaught = App.game.party.alreadyCaughtPokemon.bind(App.game.party);
            App.game.party.alreadyCaughtPokemon = () => false; // not already caught -> safariCatchN default won't catch it
            SafariBattle.load();
            SafariBattle.enemy.shiny = false;
        });
    }

    async function restoreAlreadyCaught() {
        await page.evaluate(() => { App.game.party.alreadyCaughtPokemon = window.__origAlreadyCaught; });
    }

    test('bot throws a Rock (not a Ball, not a flee) on a declined encounter while below max level', async () => {
        errors.length = 0;
        const levelBelowMax = await page.evaluate(() => Safari.safariLevel() < Safari.maxSafariLevel);
        expect(levelBelowMax).toBe(true);

        await forceDecliningEncounter();
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => window.safariBot());

        expect(await page.evaluate(() => SafariBattle.text())).toContain('rock');
        expect(await page.evaluate(() => SafariBattle.escapeAttempts)).toBe(1);
        expect(await page.evaluate(() => Safari.balls())).toBe(ballsBefore);
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
        // throwRock()'s resolution chain (enemyTurn(), possibly endBattle() if
        // the enemy flees) resolves asynchronously well after this test's
        // assertions run; let it fully settle before the next test starts its
        // own encounter; otherwise the stale callback can clobber that
        // encounter's inBattle/busy state mid-flight.
        await page.waitForTimeout(4000);
    });

    test('bot falls back to running once maxRockThrows is reached for the encounter', async () => {
        errors.length = 0;
        await forceDecliningEncounter();
        const cap = await page.evaluate(() => safariBot.maxRockThrows);
        await page.evaluate((c) => { SafariBattle.escapeAttempts = c; }, cap);

        await page.evaluate(() => window.safariBot());

        expect(await page.evaluate(() => SafariBattle.text())).toBe('You flee.');
        expect(errors).toEqual([]);

        await restoreAlreadyCaught();
        // run()'s flee chain resolves asynchronously (endBattle() resets
        // inBattle/busy after Speed.turnLength); let it fully settle before
        // the next test starts its own encounter, or the stale callback can
        // clobber that encounter's inBattle/busy state mid-flight.
        await page.waitForTimeout(2500);
    });

    test('bot does not throw rocks once Safari Level has reached the absolute max', async () => {
        errors.length = 0;
        await page.evaluate(() => { window.__origSafariLevel = Safari.safariLevel; Safari.safariLevel = () => Safari.maxSafariLevel; });

        await forceDecliningEncounter();
        await page.evaluate(() => window.safariBot());

        expect(await page.evaluate(() => SafariBattle.text())).toBe('You flee.');
        expect(errors).toEqual([]);

        await page.evaluate(() => { Safari.safariLevel = window.__origSafariLevel; });
        await restoreAlreadyCaught();
    });

    test('isRunning() stays true under Level Check while below the target level', async () => {
        errors.length = 0;
        const currentLevel = await page.evaluate(() => Safari.safariLevel());
        await setSafariLevelTarget(page, currentLevel + 5);

        expect(await page.evaluate(() => safariBot.isRunning())).toBe(true);
        expect(errors).toEqual([]);
    });

    test('isRunning() becomes false under Level Check once the target level is reached', async () => {
        const currentLevel = await page.evaluate(() => Safari.safariLevel());
        const target = currentLevel + 2;
        await setSafariLevelTarget(page, target);
        expect(await page.evaluate(() => safariBot.isRunning())).toBe(true);

        // Safari Level has no settable observable - bump a contributing
        // lifetime statistic (10 XP per ball thrown) until the target's exp
        // threshold is reached.
        await page.evaluate((lvl) => {
            const deltaExp = Math.max(0, Safari.expRequiredForLevel(lvl) - Safari.safariExp());
            GameHelper.incrementObservable(App.game.statistics.safariBallsThrown, Math.ceil(deltaExp / 10));
        }, target);

        expect(await page.evaluate(() => Safari.safariLevel())).toBeGreaterThanOrEqual(target);
        expect(await page.evaluate(() => safariBot.isRunning())).toBe(false);
    });
});
