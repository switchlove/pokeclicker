const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterPokeballContext, setBallBuyOptsDirect, setBallQuantity, pauseBallBotInterval, tickBallBotOnce,
    openShopModal, closeShopModal,
} = require('./_helpers');


// The shared save.txt fixture already has Champion Lance defeated, so
// ballBot.js's shop-selection branch resolves to the generic pokeMartShop
// regardless of player.region for every scenario in this file - that keeps
// this file's assertions purely about purchase-trigger logic, with shop
// *routing* covered separately in pokeball-shop-routing.spec.js. Each
// scenario drives a single deterministic tick via window.ballBot() rather
// than racing the bot's own 1000ms self-interval (paused in beforeAll).
test.describe.configure({ mode: 'serial' });

test.describe('ballBot purchase-trigger logic', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterPokeballContext(page);
        await pauseBallBotInterval(page);
        await page.evaluate(() => Settings.setSettingByName('minBallAmount', 100));
        await page.evaluate(() => Settings.setSettingByName('ballPurAmount', 10));
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('quantity at or below minBallAmount triggers a purchase', async () => {
        errors.length = 0;
        await setBallBuyOptsDirect(page, 0);
        await setBallQuantity(page, 0, 100);
        const before = await page.evaluate(() => ({
            quantity: App.game.pokeballs.pokeballs[0].quantity(),
            money: App.game.wallet.currencies[GameConstants.Currency.money](),
        }));

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => ({
            quantity: App.game.pokeballs.pokeballs[0].quantity(),
            money: App.game.wallet.currencies[GameConstants.Currency.money](),
        }));
        expect(after.quantity).toBeGreaterThan(before.quantity);
        expect(after.money).toBeLessThan(before.money);
        expect(errors).toEqual([]);
    });

    // Only quantity is asserted here (not money) - this save's huge passive
    // click/Pokemon-attack income keeps nudging the wallet up in the
    // background regardless of ballBot, so exact money equality is not a
    // reliable "no purchase happened" signal, unlike quantity.
    test('quantity above minBallAmount does not trigger a purchase', async () => {
        errors.length = 0;
        await setBallQuantity(page, 0, 101);
        const before = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());
        expect(after).toBe(before);
        expect(errors).toEqual([]);
    });

    test('ballBuyOpts None never triggers a purchase, even at quantity 0', async () => {
        errors.length = 0;
        await setBallBuyOptsDirect(page, -1);
        await setBallQuantity(page, 0, 0);
        const before = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());
        expect(after).toBe(before);
        expect(errors).toEqual([]);
    });

    test('bot does nothing while the shop modal is already open', async () => {
        errors.length = 0;
        await setBallBuyOptsDirect(page, 0);
        await setBallQuantity(page, 0, 0);
        await openShopModal(page);
        const before = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());
        expect(after).toBe(before);
        await closeShopModal(page);
        expect(errors).toEqual([]);
    });

    test('item not available skips the purchase', async () => {
        errors.length = 0;
        await setBallQuantity(page, 0, 0);
        await page.evaluate(() => {
            const item = pokeMartShop.items.find((i) => i.name === 'Pokeball');
            item.__originalIsAvailable = item.isAvailable;
            item.isAvailable = () => false;
        });
        const before = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());
        expect(after).toBe(before);

        await page.evaluate(() => {
            const item = pokeMartShop.items.find((i) => i.name === 'Pokeball');
            item.isAvailable = item.__originalIsAvailable;
            delete item.__originalIsAvailable;
        });
        expect(errors).toEqual([]);
    });

    test('price changed from basePrice skips the purchase', async () => {
        errors.length = 0;
        await setBallQuantity(page, 0, 0);
        await page.evaluate(() => {
            const item = pokeMartShop.items.find((i) => i.name === 'Pokeball');
            item.price(item.basePrice + 1);
        });
        const before = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());
        expect(after).toBe(before);

        await page.evaluate(() => {
            const item = pokeMartShop.items.find((i) => i.name === 'Pokeball');
            item.price(item.basePrice);
        });
        expect(errors).toEqual([]);
    });

    // Pokeball has a fixed multiplier of 1, so totalPrice(n) === basePrice * n
    // exactly - makes the affordable amount trivially predictable, unlike
    // Greatball/Ultraball's escalating multiplier curve.
    test('insufficient funds for the full ballPurAmount falls back to a partial purchase', async () => {
        errors.length = 0;
        await page.evaluate(() => Settings.setSettingByName('ballPurAmount', 1000));
        await setBallQuantity(page, 0, 0);
        const originalMoney = await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.money]());
        await page.evaluate(() => {
            const item = pokeMartShop.items.find((i) => i.name === 'Pokeball');
            App.game.wallet.currencies[GameConstants.Currency.money](item.basePrice * 50);
        });
        const before = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());

        await tickBallBotOnce(page);

        const after = await page.evaluate(() => App.game.pokeballs.pokeballs[0].quantity());
        expect(after).toBeGreaterThan(before);
        expect(after - before).toBeLessThan(1000);

        await page.evaluate((money) => App.game.wallet.currencies[GameConstants.Currency.money](money), originalMoney);
        expect(errors).toEqual([]);
    });
});
