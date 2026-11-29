const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterDungeonRun,
    freshDungeonBoard,
    scrubEnemyTiles,
    setDungeonSetting,
    setDungeonBotEnabled,
    pauseDungeonBotInterval,
    tickDungeonBotOnce,
} = require('./_helpers');

const DUNGEON_NAME = 'Viridian Forest';

test.describe.configure({ mode: 'serial' });

test.describe('Dungeon bot movement health-check', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterDungeonRun(page);
        // Sidestep every stop-condition branch so this health-check exercises
        // movement regardless of the fixture's actual clears/tokens/shiny state.
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000); // let the acsrqSettings() poll sync clickEngagedD
        await pauseDungeonBotInterval(page);

        // Viridian Forest's floor is tiny (5x5) and the bot ticks every
        // 100ms, so the sync wait above is enough real time for the live
        // interval to have already fully explored the floor - and even
        // engaged the boss - before any measurement could start. Re-roll a
        // fresh board now that the interval is paused.
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('player explores new tiles over consecutive ticks with no console errors', async () => {
        errors.length = 0;
        const countVisited = () => page.evaluate(() => DungeonRunner.map.board().flat(2).filter((t) => t.isVisited).length);

        // Drive a handful of deterministic ticks directly rather than
        // observing the live interval over real wall-clock time: on a floor
        // this small, the live interval can fully explore it (and even
        // resolve the boss fight) within the timing noise of a single
        // page.evaluate() round-trip, leaving no reliable window in which to
        // observe "still in progress". A fixed, small tick count keeps this
        // a fast, deterministic health-check instead.
        const visitedBefore = await countVisited();
        for (let i = 0; i < 5; i++) {
            await tickDungeonBotOnce(page);
        }
        const visitedAfter = await countVisited();

        expect(visitedAfter).toBeGreaterThan(visitedBefore);
        expect(errors).toEqual([]);
    });
});
