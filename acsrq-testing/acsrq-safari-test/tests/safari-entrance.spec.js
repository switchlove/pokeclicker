const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings } = require('../../acsrq-shared/acsrq-helpers');

const CHECKBOX = '[id="checkbox-botstate.safari"]';

test.describe.configure({ mode: 'serial' });

test.describe('Safari Zone entrance flow', () => {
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

    test('checkbox is hidden without the Safari ticket', async () => {
        // The shared save fixture is a heavily-progressed save that already has
        // the ticket, so explicitly revoke it to make this scenario deterministic.
        await page.evaluate(() => {
            const ticket = App.game.keyItems.itemList.find((k) => k.id === KeyItemType.Safari_ticket);
            ticket.isUnlocked(false);
        });
        const hasTicket = await page.evaluate(() => App.game.keyItems.hasKeyItem(KeyItemType.Safari_ticket));
        expect(hasTicket).toBe(false);
        await expect(page.locator(CHECKBOX)).toBeHidden();
    });

    test('checkbox becomes visible but disabled after granting the ticket, before entering the zone', async () => {
        await page.evaluate(() => App.game.keyItems.gainKeyItem(KeyItemType.Safari_ticket, true));
        await expect(page.locator(CHECKBOX)).toBeVisible();
        await expect(page.locator(CHECKBOX)).toBeDisabled();
    });

    test('paying the entrance fee flips Safari.inProgress(), enables the checkbox, and deducts quest points', async () => {
        await page.evaluate(() => App.game.wallet.gainQuestPoints(1000));
        const qpBefore = await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.questPoint]());

        await page.evaluate(() => Safari.startSafari());
        await page.waitForSelector('#safariModal.show', { timeout: 10000 });
        await page.click('#paySafariButton');
        await page.waitForFunction(() => Safari.inProgress() === true, undefined, { timeout: 10000 });

        const qpAfter = await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.questPoint]());
        expect(qpAfter).toBeLessThan(qpBefore);

        await page.evaluate(() => $('#safariModal').modal('hide'));
        await expect(page.locator(CHECKBOX)).toBeEnabled();
    });
});
