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

test.describe('Boss-rush prioritization and the dungeonBot.boss bookmark', () => {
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

    // Fresh board per test (see dungeon-chest-rush.spec.js for the same
    // rationale: Viridian Forest's floor size depends on save-fixture
    // statistics, so coordinates are always derived live rather than assumed).
    test.beforeEach(async () => {
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
    });

    // Places a boss/ladder tile at one of the player's three reachable
    // starting neighbors (up/left/right - "down" is always out of bounds
    // since the player starts on the bottom row) and forces the other two to
    // `empty`, so tests can control unambiguously which tile generic,
    // scan-order-based exploration would reach first.
    async function buildBossLayout({ type = 'boss', at = 'up' } = {}) {
        const neighbors = await page.evaluate(() => {
            const pos = DungeonRunner.map.playerPosition();
            return {
                up: { x: pos.x, y: pos.y - 1, floor: pos.floor },
                left: { x: pos.x - 1, y: pos.y, floor: pos.floor },
                right: { x: pos.x + 1, y: pos.y, floor: pos.floor },
            };
        });
        await page.evaluate(({ neighbors, at, type }) => {
            Object.entries(neighbors).forEach(([key, point]) => {
                const tile = DungeonRunner.map.board()[point.floor][point.y][point.x];
                tile.type(key === at ? GameConstants.DungeonTileType[type] : GameConstants.DungeonTileType.empty);
            });
        }, { neighbors, at, type });
        return neighbors;
    }

    test('always bookmarks dungeonBot.boss upon stepping onto a boss tile, regardless of botRush', async () => {
        const { up } = await buildBossLayout({ type: 'boss' });
        await setDungeonSetting(page, 'botRush', false);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);

        await tickDungeonBotOnce(page); // moves onto the boss tile via generic exploration
        let pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: up.x, y: up.y });

        await tickDungeonBotOnce(page); // now standing on it - the switch-case runs
        expect(await page.evaluate(() => dungeonBot.boss)).toMatchObject({ x: up.x, y: up.y, floor: up.floor });
        expect(await page.evaluate(() => DungeonRunner.fightingBoss())).toBe(false);
    });

    test('with botRush enabled, stepping onto the boss tile immediately starts the boss fight', async () => {
        const { up } = await buildBossLayout({ type: 'boss' });
        await setDungeonSetting(page, 'botRush', true);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);

        await tickDungeonBotOnce(page); // moves onto the boss tile
        await tickDungeonBotOnce(page); // standing on it now - botRush triggers handleInteraction()

        expect(await page.evaluate(() => DungeonRunner.fightingBoss())).toBe(true);
        expect(await page.evaluate(() => dungeonBot.boss)).toMatchObject({ x: up.x, y: up.y, floor: up.floor });
    });

    test('once floor exploration completes, the bot navigates back to a bookmarked boss tile and interacts with it', async () => {
        const { up } = await buildBossLayout({ type: 'boss' });
        await setDungeonSetting(page, 'botRush', false);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);

        await tickDungeonBotOnce(page); // move onto the boss tile
        await tickDungeonBotOnce(page); // bookmark it (botRush off, no interaction), keep exploring elsewhere

        let pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).not.toEqual({ x: up.x, y: up.y });

        // Shortcut the remaining exploration rather than ticking through the
        // whole floor: isFloorComplete() just needs every tile isVisited.
        await page.evaluate(() => {
            DungeonRunner.map.board()[DungeonRunner.map.playerPosition().floor]
                .forEach((row) => row.forEach((tile) => { tile.isVisited = true; }));
        });
        expect(await page.evaluate(() => DungeonRunner.map.isFloorComplete())).toBe(true);

        await tickDungeonBotOnce(page); // should navigate back to the bookmarked boss tile and interact

        pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: up.x, y: up.y });
        expect(await page.evaluate(() => DungeonRunner.fightingBoss())).toBe(true);
    });

    test('dungeonBot.boss resets to undefined when a new dungeon run starts', async () => {
        await buildBossLayout({ type: 'boss' });
        await tickDungeonBotOnce(page);
        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => dungeonBot.boss)).not.toBeUndefined();

        await page.evaluate((name) => DungeonRunner.initializeDungeon(dungeonList[name]), DUNGEON_NAME);
        expect(await page.evaluate(() => dungeonBot.boss)).toBeUndefined();
    });

    test('dungeonBot.boss resets to undefined when the player returns to town view', async () => {
        await buildBossLayout({ type: 'boss' });
        await tickDungeonBotOnce(page);
        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => dungeonBot.boss)).not.toBeUndefined();

        // dungOptN guarantees isRunning() stays true from town view too, so the
        // gameState===town branch (and its dungeonBot.boss reset) is actually
        // reached regardless of the fixture's saved dungeOpts/stats.
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.town; });
        await tickDungeonBotOnce(page);

        expect(await page.evaluate(() => dungeonBot.boss)).toBeUndefined();
    });

    test('with botRush enabled, the bot moves directly toward a visible adjacent boss tile ahead of a closer-in-scan-order plain tile', async () => {
        const { up, left } = await buildBossLayout({ type: 'boss', at: 'left' });
        await setDungeonSetting(page, 'botRush', true);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);
        // Flash reveals the boss by marking its tile visible
        await page.evaluate((p) => { DungeonRunner.map.board()[p.floor][p.y][p.x].isVisible = true; }, left);

        await tickDungeonBotOnce(page);

        const pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: left.x, y: left.y });
        expect({ x: pos.x, y: pos.y }).not.toEqual({ x: up.x, y: up.y });
    });

    test('without botRush, a visible boss does not change course and the bot uses plain scan-order exploration instead', async () => {
        const { up, left } = await buildBossLayout({ type: 'boss', at: 'left' });
        await setDungeonSetting(page, 'botRush', false);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);
        await page.evaluate((p) => { DungeonRunner.map.board()[p.floor][p.y][p.x].isVisible = true; }, left);

        await tickDungeonBotOnce(page);

        const pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: up.x, y: up.y });
        expect({ x: pos.x, y: pos.y }).not.toEqual({ x: left.x, y: left.y });
    });
    // Puts the boss in the top-left corner (as far from the bottom-middle
    // start as the floor allows) and clears every other boss/ladder tile, so
    // the bot has to walk several tiles to reach it.
    async function placeFarBoss({ visible }) {
        return page.evaluate((visible) => {
            const floor = DungeonRunner.map.playerPosition().floor;
            const board = DungeonRunner.map.board()[floor];
            board.flat().forEach((tile) => {
                if (tile.type() === GameConstants.DungeonTileType.boss || tile.type() === GameConstants.DungeonTileType.ladder) {
                    tile.type(GameConstants.DungeonTileType.empty);
                }
            });
            board[0][0].type(GameConstants.DungeonTileType.boss);
            board[0][0].isVisible = visible;
            return { x: 0, y: 0, floor };
        }, visible);
    }

    const distanceTo = (target) => page.evaluate((t) => {
        const pos = DungeonRunner.map.playerPosition();
        return Math.abs(pos.x - t.x) + Math.abs(pos.y - t.y);
    }, target);

    test('with botRush enabled, a boss seen from several tiles away is bookmarked and walked to directly, one tile closer every tick', async () => {
        const boss = await placeFarBoss({ visible: true });
        await setDungeonSetting(page, 'botRush', true);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);

        let distance = await distanceTo(boss);
        expect(distance).toBeGreaterThan(1);
        while (distance > 0) {
            await tickDungeonBotOnce(page);
            const next = await distanceTo(boss);
            expect(next).toBe(distance - 1);
            distance = next;
        }
        expect(await page.evaluate(() => dungeonBot.boss)).toMatchObject(boss);
    });

    test('a boss tile that has not been seen yet is not used for boss rush', async () => {
        await placeFarBoss({ visible: false });
        await setDungeonSetting(page, 'botRush', true);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);

        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => dungeonBot.boss)).toBeUndefined();
    });

    test('a higher flash tier that reveals the boss two tiles away is picked up by boss rush', async () => {
        const { up } = await buildBossLayout({ type: 'boss', at: 'left' });
        const target = await page.evaluate(({ up }) => {
            const board = DungeonRunner.map.board()[up.floor];
            // Clear the layout's boss and put it two tiles straight up instead
            board.flat().forEach((tile) => {
                if (tile.type() === GameConstants.DungeonTileType.boss) {
                    tile.type(GameConstants.DungeonTileType.empty);
                }
            });
            board[up.y - 1][up.x].type(GameConstants.DungeonTileType.boss);
            // Real tier 3 flash (5x5 diamond) reveals tiles two away
            DungeonFlash.tiers[2].apply(DungeonRunner.map.board(), DungeonRunner.map.playerPosition());
            return { x: up.x, y: up.y - 1, floor: up.floor };
        }, { up });
        await setDungeonSetting(page, 'botRush', true);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);

        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => dungeonBot.boss)).toMatchObject(target);
        const pos = await page.evaluate(() => DungeonRunner.map.playerPosition());
        expect({ x: pos.x, y: pos.y }).toEqual({ x: up.x, y: up.y });
    });
});
