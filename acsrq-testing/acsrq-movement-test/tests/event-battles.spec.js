const { test, expect } = require('../../acsrq-shared/test');
const { loadGame } = require('../../acsrq-shared/acsrq-helpers');

// Event temporary battles under Shiny Movement (src/acsrq/acsrq-challenges/acsrq-movement.js).
test.describe.configure({ mode: 'serial' });

const SANTA_JYNX = ['Santa Jynx 1', 'Santa Jynx 2', 'Santa Jynx 3', 'Santa Jynx 4'];

/**
 * Runs in the page. Which Santa Jynx Band battles at Bill's House are visible with the
 * Merry Christmas! event on, the given number of Christmas presents, and the given battles
 * already beaten today. Everything it changes is restored before returning.
 */
function visibleSantaJynx({ names, shinyMovement, presents, beaten = [] }) {
    const sm = App.game.challenges.list.shinyMovement;
    const event = App.game.specialEvents.getEvent('Merry Christmas!');
    const stats = names.map((n) => App.game.statistics.temporaryBattleDefeated[GameConstants.getTemporaryBattlesIndex(n)]);
    const before = {
        active: sm.active(),
        status: event.status(),
        presents: player.itemList.Christmas_present(),
        defeats: stats.map((s) => s()),
    };
    try {
        sm.active(shinyMovement);
        event.status(1); // SpecialEventStatus.started
        player.itemList.Christmas_present(presents);
        stats.forEach((s, i) => s(beaten.includes(names[i]) ? 1 : 0));
        return names.filter((n) => TemporaryBattleList[n].isVisible());
    } finally {
        stats.forEach((s, i) => s(before.defeats[i]));
        player.itemList.Christmas_present(before.presents);
        event.status(before.status);
        sm.active(before.active);
    }
}

test.describe('Santa Jynx Band battles at Bill\'s House', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // Each band is gated by a present range and by the other three not being beaten today
    // (TemporaryBattleRequirement with AchievementOption.less), so exactly one shows at a time.
    const tiers = [
        { presents: 0, battle: 'Santa Jynx 1' },
        { presents: 11, battle: 'Santa Jynx 2' },
        { presents: 27, battle: 'Santa Jynx 3' },
        { presents: 49, battle: 'Santa Jynx 4' },
    ];

    for (const shinyMovement of [true, false]) {
        for (const { presents, battle } of tiers) {
            test(`${battle} shows with ${presents} presents, Shiny Movement ${shinyMovement ? 'on' : 'off'}`, async () => {
                const visible = await page.evaluate(visibleSantaJynx, { names: SANTA_JYNX, shinyMovement, presents });
                expect(visible).toEqual([battle]);
            });
        }
    }

    test('no band shows once today\'s band is beaten, Shiny Movement on', async () => {
        const visible = await page.evaluate(visibleSantaJynx, {
            names: SANTA_JYNX, shinyMovement: true, presents: 11, beaten: ['Santa Jynx 1'],
        });
        expect(visible).toEqual([]);
    });
});
