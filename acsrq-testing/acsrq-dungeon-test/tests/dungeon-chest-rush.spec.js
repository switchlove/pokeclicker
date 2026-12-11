const { test, expect } = require('../../acsrq-shared/test');
const {
    enterDungeonTown,
    freshDungeonBoard,
    setDungeonBotEnabled,
    setDungeonSetting,
    scrubEnemyTiles,
    tickDungeonBotOnce,
    pauseDungeonBotInterval,
} = require('./_helpers');

const DUNGEON_NAME = 'Viridian Forest';

test.describe.configure({ mode: 'serial' });

test.describe('Chest-rush prioritization (findAccessibleChest)', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterDungeonTown(page);
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000); // let the acsrqSettings() poll sync clickEngagedD
        await pauseDungeonBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // Viridian Forest's only requirement is trivial for the shared fixture, but
    // its actual floor size depends on App.game.statistics.dungeonsCleared (see
    // DungeonRunner.initializeDungeon), so a fresh run is started per-test
    // (cheap: just regenerates DungeonRunner.map) rather than assuming a fixed
    // board across tests, and every coordinate below is derived from the live
    // board/player position rather than hardcoded.
    test.beforeEach(async () => {
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
    });

    // Right after initializeDungeon only the entrance tile is visited, so the
    // only "accessible" tiles (DungeonMap.hasAccessToTile) are the player's
    // start position and its in-bounds neighbors. The player starts on the
    // bottom row, so "down" is always out of bounds, leaving up/left/right.
    // findAccessibleChest/findAccessibleTile both scan row-major (y then x),
    // so among these three, "up" sorts first, then "left", then "right" -
    // placing a non-chest decoy at "up" and an eligible chest at "left" makes
    // the two algorithms reliably diverge.
    async function buildLayout({ chestTier }) {
        const { start, up, left, right } = await page.evaluate(() => {
            const pos = DungeonRunner.map.playerPosition();
            return {
                start: { x: pos.x, y: pos.y, floor: pos.floor },
                up: { x: pos.x, y: pos.y - 1, floor: pos.floor },
                left: { x: pos.x - 1, y: pos.y, floor: pos.floor },
                right: { x: pos.x + 1, y: pos.y, floor: pos.floor },
            };
        });
        await page.evaluate(({ up, left, right, chestTier }) => {
            const board = DungeonRunner.map.board()[up.floor];
            board[up.y][up.x].type(GameConstants.DungeonTileType.empty);
            board[right.y][right.x].type(GameConstants.DungeonTileType.empty);
            board[left.y][left.x].type(GameConstants.DungeonTileType.chest);
            board[left.y][left.x].metadata = { tier: chestTier, loot: { loot: 'Pokeball' } };
        }, { up, left, right, chestTier });
        return { start, up, left, right };
    }

    test('chest-rush moves the bot toward the chest instead of the closer-in-scan-order plain tile', async () => {
        const { up, left } = await buildLayout({ chestTier: 'common' });
        await setDungeonSetting(page, 'chestRush', true);
        await setDungeonSetting(page, 'chestCollect', true);
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary', 'mythic']);
        await setDungeonSetting(page, 'chestLimitOpts', 'chestLimitCount');
        await setDungeonSetting(page, 'maxChests', 100);

        await tickDungeonBotOnce(page);

        const pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: left.x, y: left.y });
        expect({ x: pos.x, y: pos.y }).not.toEqual({ x: up.x, y: up.y });
    });

    test('without chestRush, the bot falls back to the plain scan-order tile even though an eligible chest exists', async () => {
        const { up, left } = await buildLayout({ chestTier: 'common' });
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', true);
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary', 'mythic']);

        await tickDungeonBotOnce(page);

        const pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: up.x, y: up.y });
        expect({ x: pos.x, y: pos.y }).not.toEqual({ x: left.x, y: left.y });
    });

    test('findAccessibleChest() returns undefined when no accessible chest matches chestQualityTiers', async () => {
        await buildLayout({ chestTier: 'mythic' });
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary']);

        const target = await page.evaluate(() => dungeonBot.findAccessibleChest(DungeonRunner.map.playerPosition().floor));
        expect(target).toBeUndefined();
    });

    test('chest-rush stands down once its own limit is already met, falling through to plain exploration', async () => {
        const { up, left } = await buildLayout({ chestTier: 'common' });
        await setDungeonSetting(page, 'chestRush', true);
        await setDungeonSetting(page, 'chestCollect', true);
        await setDungeonSetting(page, 'chestQualityTiers', ['common', 'rare', 'epic', 'legendary', 'mythic']);
        await setDungeonSetting(page, 'chestLimitOpts', 'chestLimitCount');
        await setDungeonSetting(page, 'maxChests', 0); // chestLimit() === 0, already "met"

        await tickDungeonBotOnce(page);

        const pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: up.x, y: up.y });
        expect({ x: pos.x, y: pos.y }).not.toEqual({ x: left.x, y: left.y });
    });
});
