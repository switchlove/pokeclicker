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

test.describe('Dungeon run lifecycle: timer, stopping, starting', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterDungeonTown(page);
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonSetting(page, 'botRush', false);
        await setDungeonSetting(page, 'chestRush', false);
        await setDungeonSetting(page, 'chestCollect', false);
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000); // let the acsrqSettings() poll sync clickEngagedD
        await pauseDungeonBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('bot movement makes the dungeon timer count down, like player movement does', async () => {
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
        expect(await page.evaluate(() => DungeonRunner.map.playerMoved())).toBe(false);

        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => DungeonRunner.map.playerMoved())).toBe(true);

        const before = await page.evaluate(() => DungeonRunner.timeLeft());
        await page.evaluate(() => DungeonRunner.tick());
        expect(await page.evaluate(() => DungeonRunner.timeLeft())).toBeLessThan(before);
    });

    test('the bot leaves the map alone while the game is not in the dungeon state (e.g. a temporary battle)', async () => {
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
        const before = await page.evaluate(() => ({ ...DungeonRunner.map.playerPosition() }));

        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.temporaryBattle; });
        await tickDungeonBotOnce(page);
        const after = await page.evaluate(() => ({ ...DungeonRunner.map.playerPosition() }));
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.dungeon; });

        expect(after).toEqual(before);
    });

    test('starting a run from town does not click other green buttons, such as a beaten temporary battle', async () => {
        await page.evaluate((name) => MapHelper.moveToTown(name), DUNGEON_NAME);
        await page.waitForFunction(() => App.game.gameState === GameConstants.GameState.town && !!document.querySelector('#townView .list-group'));
        await page.evaluate(() => {
            window.__trainerClicked = false;
            $('#townView .list-group').append('<button class="btn btn-success" id="fakeTrainerButton" onclick="window.__trainerClicked = true">Fight Trainer</button>');
        });

        await tickDungeonBotOnce(page);

        expect(await page.evaluate(() => App.game.gameState)).toBe(await page.evaluate(() => GameConstants.GameState.dungeon));
        expect(await page.evaluate(() => window.__trainerClicked)).toBe(false);
    });

    test('a stop condition met mid-run lets the current run finish, then turns the bot off back in town', async () => {
        await freshDungeonBoard(page, DUNGEON_NAME);
        await scrubEnemyTiles(page);
        await setDungeonSetting(page, 'maxRegionShinies', 0); // always met
        await setDungeonSetting(page, 'dungeOpts', 'dungOptRSC');

        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => window.clickEngagedD)).toBe(true);
        expect(await page.evaluate(() => Settings.getSetting('botstate.dungeon').value)).toBe(true);

        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.town; });
        await tickDungeonBotOnce(page);
        expect(await page.evaluate(() => window.clickEngagedD)).toBe(false);
        expect(await page.evaluate(() => Settings.getSetting('botstate.dungeon').value)).toBe(false);

        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
    });
});
