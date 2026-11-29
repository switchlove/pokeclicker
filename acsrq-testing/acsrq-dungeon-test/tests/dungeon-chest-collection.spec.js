const { test, expect } = require('../../acsrq-shared/test');
const {
    enterDungeonRun,
    freshDungeonBoard,
    setDungeonBotEnabled,
    setDungeonSetting,
    placeChestAt,
    scrubEnemyTiles,
    tickDungeonBotOnce,
    pauseDungeonBotInterval,
} = require('./_helpers');

const DUNGEON_NAME = 'Viridian Forest';

test.describe.configure({ mode: 'serial' });

test.describe('Chest collection and chest-quality-tier filtering', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterDungeonRun(page);
        // While App.game.gameState === dungeon, dungeonBot.isRunning() is
        // unconditionally true regardless of dungeOpts, so only clickEngagedD
        // (the checkbox) needs to be live for these single-tick tests.
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000); // let the acsrqSettings() poll sync clickEngagedD
        // Pause the bot's own 100ms interval so each test's manual
        // tickDungeonBotOnce() isn't racing a live tick.
        await pauseDungeonBotInterval(page);
        // Viridian Forest's floor is tiny (5x5) and the bot ticks every
        // 100ms, so the ~3s sync wait above is enough real time for the
        // live, not-yet-paused interval to have already fully explored it
        // (and possibly engaged the boss) before any test runs. Re-roll a
        // fresh, untouched board now that the interval is paused.
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    async function currentPos() {
        return page.evaluate(() => DungeonRunner.map.playerPosition());
    }

    function tileTypeAt(pos) {
        return page.evaluate(({ x, y, floor }) => DungeonRunner.map.board()[floor][y][x].type(), pos);
    }

    test('opens a standing chest when chestCollect is on and its tier is included in chestQualityTiers', async () => {
        const pos = await currentPos();
        await placeChestAt(page, { ...pos, tier: 'common' });
        await setDungeonSetting(page, 'chestCollect', true);
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary', 'mythic']);
        await setDungeonSetting(page, 'chestLimitOpts', 'chestLimitCount');
        await setDungeonSetting(page, 'maxChests', 100);

        const chestsBefore = await page.evaluate(() => DungeonRunner.chestsOpened());
        await tickDungeonBotOnce(page);

        expect(await page.evaluate(() => DungeonRunner.chestsOpened())).toBe(chestsBefore + 1);
        expect(await tileTypeAt(pos)).toBe(0); // DungeonTileType.empty
    });

    test('ignores the standing chest when its tier is excluded from chestQualityTiers', async () => {
        const pos = await currentPos();
        await placeChestAt(page, { ...pos, tier: 'common' });
        await setDungeonSetting(page, 'chestCollect', true);
        await setDungeonSetting(page, 'chestQualityTiers', ['rare', 'epic', 'legendary', 'mythic']);

        const chestsBefore = await page.evaluate(() => DungeonRunner.chestsOpened());
        await tickDungeonBotOnce(page);

        expect(await page.evaluate(() => DungeonRunner.chestsOpened())).toBe(chestsBefore);
        expect(await tileTypeAt(pos)).toBe(3); // DungeonTileType.chest
    });

    test('ignores a standing chest entirely when chestCollect is off', async () => {
        const pos = await currentPos();
        await placeChestAt(page, { ...pos, tier: 'common' });
        await setDungeonSetting(page, 'chestCollect', false);
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary', 'mythic']);

        const chestsBefore = await page.evaluate(() => DungeonRunner.chestsOpened());
        await tickDungeonBotOnce(page);

        expect(await page.evaluate(() => DungeonRunner.chestsOpened())).toBe(chestsBefore);
        expect(await tileTypeAt(pos)).toBe(3); // DungeonTileType.chest
    });

    test('chestLimit() returns the raw maxChests count when chestLimitOpts is chestLimitCount', async () => {
        await setDungeonSetting(page, 'chestLimitOpts', 'chestLimitCount');
        await setDungeonSetting(page, 'maxChests', 7);
        expect(await page.evaluate(() => dungeonBot.chestLimit())).toBe(7);
    });

    test('chestLimit() returns ceil(totalChests * maxChestsPercent / 100) when chestLimitOpts is chestLimitPercent', async () => {
        await setDungeonSetting(page, 'chestLimitOpts', 'chestLimitPercent');
        await setDungeonSetting(page, 'maxChestsPercent', 50);

        const { limit, expected } = await page.evaluate(() => ({
            limit: dungeonBot.chestLimit(),
            expected: Math.ceil(DungeonRunner.map.totalChests() * Settings.getSetting('maxChestsPercent').value / 100),
        }));
        expect(limit).toBe(expected);
    });

    test('stops opening further eligible chests once chestsOpened reaches the limit', async () => {
        const pos = await currentPos();
        await placeChestAt(page, { ...pos, tier: 'common' });
        await setDungeonSetting(page, 'chestCollect', true);
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary', 'mythic']);
        await setDungeonSetting(page, 'chestLimitOpts', 'chestLimitCount');
        await setDungeonSetting(page, 'maxChests', 1);
        await page.evaluate(() => DungeonRunner.chestsOpened(1)); // limit already met

        await tickDungeonBotOnce(page);

        expect(await page.evaluate(() => DungeonRunner.chestsOpened())).toBe(1);
        expect(await tileTypeAt(pos)).toBe(3); // DungeonTileType.chest
    });
});
