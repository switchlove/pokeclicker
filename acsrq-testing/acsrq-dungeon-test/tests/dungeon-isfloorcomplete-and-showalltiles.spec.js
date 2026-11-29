const { test, expect } = require('../../acsrq-shared/test');
const {
    enterDungeonRun,
    freshDungeonBoard,
    setDungeonBotEnabled,
    placeBossOrLadderAt,
    scrubEnemyTiles,
    pauseDungeonBotInterval,
} = require('./_helpers');

const DUNGEON_NAME = 'Viridian Forest';

test.describe.configure({ mode: 'serial' });

test.describe('DungeonMap.prototype.isFloorComplete and the boss/ladder auto-discovery patch', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterDungeonRun(page);
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000); // let the acsrqSettings() poll sync clickEngagedD
        await pauseDungeonBotInterval(page);
        // Viridian Forest's floor is tiny (5x5) and the bot ticks every
        // 100ms, so the ~3s sync wait above is enough real time for the
        // live, not-yet-paused interval to have already fully explored it
        // before any test runs. Re-roll a fresh, untouched board now that
        // the interval is paused.
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('isFloorComplete() is false while any tile on the floor is unvisited, true once every tile is visited', async () => {
        expect(await page.evaluate(() => DungeonRunner.map.isFloorComplete())).toBe(false);

        await page.evaluate(() => {
            const floor = DungeonRunner.map.playerPosition().floor;
            DungeonRunner.map.board()[floor].forEach((row) => row.forEach((tile) => { tile.isVisited = true; }));
        });

        expect(await page.evaluate(() => DungeonRunner.map.isFloorComplete())).toBe(true);
    });

    test('showAllTiles() populates dungeonBot.boss for any boss/ladder tile on the floor, even before the player reaches it', async () => {
        expect(await page.evaluate(() => dungeonBot.boss)).toBeUndefined();

        // The natural board always has exactly one boss/ladder tile somewhere;
        // the dungeonBot.js override has no early-exit so it'd overwrite
        // dungeonBot.boss with whichever boss/ladder tile sorts last in its
        // row-major scan. Scrub it first so the engineered tile placed below
        // is unambiguously the only one.
        await page.evaluate(() => {
            DungeonRunner.map.board()[0].forEach((row) => row.forEach((tile) => {
                if (tile.type() === GameConstants.DungeonTileType.boss || tile.type() === GameConstants.DungeonTileType.ladder) {
                    tile.type(GameConstants.DungeonTileType.empty);
                }
            }));
        });
        await placeBossOrLadderAt(page, { x: 0, y: 0, floor: 0, type: 'boss' });

        await page.evaluate(() => DungeonRunner.map.showAllTiles());

        expect(await page.evaluate(() => dungeonBot.boss)).toMatchObject({ x: 0, y: 0, floor: 0 });
        const allVisible = await page.evaluate(() => DungeonRunner.map.board()[0].flat().every((tile) => tile.isVisible));
        expect(allVisible).toBe(true);
    });
});
