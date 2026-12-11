const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings } = require('../../acsrq-shared/acsrq-helpers');
const { setDungeonBotEnabled } = require('./_helpers');

const CHECKBOX = '[id="checkbox-botstate.dungeon"]';

test.describe.configure({ mode: 'serial' });

test.describe('Dungeon ticket and Start Dungeon button flow', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('checkbox is hidden without the Dungeon Ticket', async () => {
        // The shared save fixture is a heavily-progressed save that already has
        // the ticket, so explicitly revoke it to make this scenario deterministic.
        await page.evaluate(() => {
            const ticket = App.game.keyItems.itemList.find((k) => k.id === KeyItemType.Dungeon_ticket);
            ticket.isUnlocked(false);
        });
        const hasTicket = await page.evaluate(() => App.game.keyItems.hasKeyItem(KeyItemType.Dungeon_ticket));
        expect(hasTicket).toBe(false);
        await expect(page.locator(CHECKBOX)).toBeHidden();
    });

    test('checkbox becomes visible but disabled after granting the ticket, before entering a dungeon town', async () => {
        // Force a non-dungeon-town context regardless of wherever the fixture
        // actually starts, so the `enable` half of the gate (`!player.route &&
        // player.town?.dungeon`) is independently verifiable from the `visible`
        // half (`hasKeyItem(Dungeon_ticket)`).
        await page.evaluate(() => {
            App.game.keyItems.gainKeyItem(KeyItemType.Dungeon_ticket, true);
            player.route = 1;
        });
        await expect(page.locator(CHECKBOX)).toBeVisible();
        await expect(page.locator(CHECKBOX)).toBeDisabled();
    });

    test('moving into a DungeonTown enables the checkbox', async () => {
        await page.evaluate(() => {
            App.game.wallet.currencies[GameConstants.Currency.dungeonToken](1000000);
            DungeonGuides.hired(null);
            MapHelper.moveToTown('Viridian Forest');
        });
        await page.waitForFunction(() => App.game.gameState === GameConstants.GameState.town, undefined, { timeout: 10000 });
        await expect(page.locator(CHECKBOX)).toBeEnabled();
    });

    test('enabling the bot from town view makes it click Start Dungeon on its own', async () => {
        expect(await page.evaluate(() => App.game.gameState === GameConstants.GameState.town)).toBe(true);

        await setDungeonBotEnabled(page, true);
        await page.waitForFunction(
            () => App.game.gameState === GameConstants.GameState.dungeon && !!DungeonRunner.map,
            undefined,
            { timeout: 10000 },
        );
        expect(await page.evaluate(() => App.game.gameState === GameConstants.GameState.dungeon)).toBe(true);

        await setDungeonBotEnabled(page, false);
    });
});
