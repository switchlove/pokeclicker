const { test, expect } = require('../../acsrq-shared/test');
const { enterSafariZone, enableSafariBotAndReopen, setSafariOpt } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

test.describe('safariOpts stop-condition branches', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterSafariZone(page);
        await enableSafariBotAndReopen(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // safariBot.isRunning is a ko.pureComputed; Safari.completed is a plain
    // (non-observable) function, so reassigning it doesn't itself trigger a
    // recompute. Toggling a real observable that isRunning always reads forces
    // a fresh evaluation that picks up whatever Safari.completed currently is.
    async function forceRecompute() {
        await page.evaluate(() => { SafariBattle.busy(true); SafariBattle.busy(false); });
    }

    test('isRunning() stays true under safariOptN even when Safari.completed(true) is true', async () => {
        await page.evaluate(() => {
            window.__origCompleted = Safari.completed;
            Safari.completed = () => true;
        });
        await setSafariOpt(page, 'safariOptN');

        expect(await page.evaluate(() => safariBot.isRunning())).toBe(true);

        await page.evaluate(() => { Safari.completed = window.__origCompleted; });
    });

    test('isRunning() becomes false under safariOptSC (default) once Safari.completed(true) is true, and follows the dropdown live', async () => {
        await page.evaluate(() => {
            window.__origCompleted = Safari.completed;
            Safari.completed = () => true;
        });
        await setSafariOpt(page, 'safariOptSC');

        expect(await page.evaluate(() => safariBot.isRunning())).toBe(false);

        await page.evaluate(() => { Safari.completed = () => false; });
        await forceRecompute();
        expect(await page.evaluate(() => safariBot.isRunning())).toBe(true);

        await page.evaluate(() => { Safari.completed = window.__origCompleted; });
        await forceRecompute();
    });

    test('isRunning() is false when Safari.balls() < 1', async () => {
        const ballsBefore = await page.evaluate(() => Safari.balls());

        await page.evaluate(() => Safari.balls(0));
        expect(await page.evaluate(() => safariBot.isRunning())).toBe(false);

        await page.evaluate((b) => Safari.balls(b > 0 ? b : 20), ballsBefore);
    });

    test('isRunning() is false while SafariBattle.busy() is true', async () => {
        await page.evaluate(() => SafariBattle.busy(true));
        expect(await page.evaluate(() => safariBot.isRunning())).toBe(false);
        await page.evaluate(() => SafariBattle.busy(false));
    });
});
