const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSafariZone, enableSafariBotAndReopen, setSafariOptNone, pauseSafariBotInterval, resumeSafariBotInterval,
} = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// A run that ends on "out of balls" leaves Safari.balls() at 0 until the next
// paid entry. The bot used to gate re-entry on isRunning(), which is false at
// 0 balls, so it never paid again.
test.describe('Safari bot restarts after running out of balls', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page, { questPoints: 5000 });
        await setSafariOptNone(page);
        await enableSafariBotAndReopen(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('pays the entrance fee again and starts a fresh run with full balls', async () => {
        errors.length = 0;
        const qpBefore = await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.questPoint]());

        // A real game over happens in battle, with no step in flight. Pause the
        // bot and let its last step animation finish first: ending the run
        // mid-step removes #sprite under the game's animation callback.
        await pauseSafariBotInterval(page);
        await page.waitForFunction(() => !Safari.isMoving && !$('#sprite').is(':animated'), undefined, { timeout: 5000 });

        // Same end state as SafariBattle.gameOver().
        await page.evaluate(() => {
            Safari.balls(0);
            Safari.inBattle(false);
            Safari.inProgress(false);
            SafariBattle.busy(false);
            $('#safariModal').modal('hide');
        });
        await page.waitForFunction(() => Safari.inProgress() === false, undefined, { timeout: 5000 });
        await resumeSafariBotInterval(page);

        await page.waitForFunction(() => Safari.inProgress() === true, undefined, { timeout: 15000 });

        const state = await page.evaluate(() => ({
            balls: Safari.balls(),
            fullBalls: GameConstants.SAFARI_BASE_POKEBALL_COUNT,
            qp: App.game.wallet.currencies[GameConstants.Currency.questPoint](),
        }));
        expect(state.balls).toBe(state.fullBalls);
        expect(state.qp).toBeLessThan(qpBefore);
        expect(errors).toEqual([]);
    });
});
