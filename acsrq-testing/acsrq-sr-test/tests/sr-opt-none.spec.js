const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, setSrOpt, pauseSrBotInterval, tickSrBotOnce, getLocalLocalSrSlot, setLocalLocalSrSlot,
} = require('./_helpers');


// srBot's top-level dispatch (srBot(), src/acsrq/acsrq-bots/srBot.js) is:
//   if (!clickEngagedSR) return;
//   srCount = localLocal[5][2] ?? 0;
//   sessionStorage.removeItem('reload');
//   srBot[Settings.getSetting('srOpts').value]?.();
//   localSettings({ ...localSettings() });
// `srOpts: 'none'` has no matching srBot.none function, so the optional-chaining
// call is a no-op - but the housekeeping above it still runs every tick
// regardless of mode, as long as the bot is engaged.
test.describe('srBot dispatch: None mode and disabled-bot housekeeping', () => {
    let page;
    let errors;
    let originalSlot;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page);
        originalSlot = await getLocalLocalSrSlot(page);
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        await setSrOpt(page, 'none');
    });

    test.afterAll(async () => {
        await setLocalLocalSrSlot(page, originalSlot);
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test('a tick with srOpts=none performs no mode action and does not throw', async () => {
        errors.length = 0;
        await setLocalLocalSrSlot(page, [, '', 7]);
        await page.evaluate(() => sessionStorage.setItem('reload', 'true'));

        await tickSrBotOnce(page);

        // srCount = localLocal[5][2] ?? 0 and sessionStorage.removeItem('reload')
        // both run unconditionally on every engaged tick, regardless of srOpts.
        expect(await page.evaluate(() => window.srCount)).toBe(7);
        expect(await page.evaluate(() => sessionStorage.getItem('reload'))).toBeNull();
        expect((await getLocalLocalSrSlot(page))[2]).toBe(7);
        expect(errors).toEqual([]);
    });

    test('a tick with the bot disabled skips even the per-tick housekeeping', async () => {
        errors.length = 0;
        await setSrBotEnabled(page, false);
        await setLocalLocalSrSlot(page, [, '', 42]);
        await page.evaluate(() => sessionStorage.setItem('reload', 'true'));

        await tickSrBotOnce(page);

        expect(await page.evaluate(() => window.srCount)).toBe(7);
        expect(await page.evaluate(() => sessionStorage.getItem('reload'))).toBe('true');
        expect(errors).toEqual([]);

        await setSrBotEnabled(page, true);
    });
});
