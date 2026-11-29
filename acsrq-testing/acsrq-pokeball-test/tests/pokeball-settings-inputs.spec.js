const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector, openBotScriptSection, closeSettings } = require('../../acsrq-shared/acsrq-helpers');
const { enterPokeballContext, setMinBallAmount, setBallPurAmount } = require('./_helpers');


// minBallAmount/ballPurAmount live in the Settings modal's collapsible
// "Pokeball" section (acsrqSettings.Section('Pokeball', [...], false),
// src/acsrq/acsrq-ui.js), as plain number inputs - same shape as bfBot's
// maxLvl/maxTime. ballBot.js wraps both reads in Number(...), which is
// consistent with either string or number storage; this suite checks live
// what Settings actually holds rather than assuming.
test.describe.configure({ mode: 'serial' });

test.describe('Pokeball settings-modal number inputs', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterPokeballContext(page);
        // loadGame's own navigation/asset-loading triggers ambient console
        // noise (404s for assets unrelated to ballBot) - reset here so the
        // final assertion only reflects errors from this file's interactions.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('minBallAmount persists a typed value', async () => {
        await setMinBallAmount(page, 500);

        expect(Number(await page.evaluate(() => Settings.getSetting('minBallAmount').observableValue()))).toBe(500);
    });

    test('ballPurAmount persists a typed value', async () => {
        await setBallPurAmount(page, 250);

        expect(Number(await page.evaluate(() => Settings.getSetting('ballPurAmount').observableValue()))).toBe(250);
    });

    test('reopening the Settings modal still shows both persisted values', async () => {
        const scope = await openBotScriptSection(page, 'Pokeball');
        await expect(page.locator(`${scope} input[name="minBallAmount"]`)).toHaveValue('500');
        await expect(page.locator(`${scope} input[name="ballPurAmount"]`)).toHaveValue('250');
        await closeSettings(page);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
