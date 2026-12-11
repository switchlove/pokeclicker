const { test, expect } = require('../../acsrq-shared/test');
const { loadGame } = require('../../acsrq-shared/acsrq-helpers');
const { checkGate } = require('./_helpers');

// Rules in acsrq-movement.js that were rewritten for v0.10.25.
test.describe.configure({ mode: 'serial' });

test.describe('Shiny Movement rule fixes for v0.10.25', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // Poni Island story order is now Route 26 -> Ruins of Hope (Hapu) -> Exeggutor Island Hill -> Vast Poni Canyon
    test('Vast Poni Canyon needs Exeggutor Island Hill shiny and keeps its story quest gate', async () => {
        const r = await page.evaluate(checkGate, { target: { town: 'Vast Poni Canyon' }, prereq: { dungeon: 'Exeggutor Island Hill' } });
        expect(r.present, `requirements: ${r.keys}`).toBe(true);
        expect(r.whenNotShiny).toBe(false);
        expect(r.hint).toContain('Exeggutor Island Hill');
        expect(r.whenShiny).toBe(true);
        expect(r.vanilla).toBe(true);
        expect(r.types).toContain('QuestLineStepCompletedRequirement');
    });

    test('Poni Breaker Coast (Route 26) needs Ancient Poni Path (Route 25) shiny, not Exeggutor Island Hill', async () => {
        const r = await page.evaluate(checkGate, { target: { route: ['alola', 26] }, prereq: { route: ['alola', 25] } });
        expect(r.present, `requirements: ${r.keys}`).toBe(true);
        expect(r.whenNotShiny).toBe(false);
        expect(r.whenShiny).toBe(true);
        expect(r.vanilla).toBe(true);
        expect(r.keys).not.toContain('dungeon(Exeggutor Island Hill)');
    });

    test('the Ruins of Hope town (Hapu) is not gated by Poni Grove', async () => {
        const r = await page.evaluate(checkGate, { target: { town: 'Ruins of Hope' }, prereq: { route: ['alola', 27] } });
        expect(r.present, `requirements: ${r.keys}`).toBe(false);
        expect(r.types).not.toContain('QuestLineStepCompletedRequirement');
    });

    test('the Ruins of Hope dungeon needs Poni Grove (Route 27) shiny and the Ultra Beast Hunt step', async () => {
        const r = await page.evaluate(checkGate, { target: { dungeon: 'Ruins of Hope' }, prereq: { route: ['alola', 27] } });
        expect(r.present, `requirements: ${r.keys}`).toBe(true);
        expect(r.whenNotShiny).toBe(false);
        expect(r.whenShiny).toBe(true);
        expect(r.vanilla).toBe(true);
        expect(r.types).toContain('QuestLineStepCompletedRequirement');
    });

    test('Unova Route 9 requires the Plasma Shadow 1 battle under Shiny Movement', async () => {
        const reqs = await page.evaluate(() => {
            const sm = App.game.challenges.list.shinyMovement;
            const was = sm.active();
            try {
                sm.active(true);
                return Routes.getRoute(GameConstants.Region.unova, 9).requirements[0].requirements
                    .map((r) => ({ type: r.constructor.name, battle: r.battleName ?? null }));
            } finally {
                sm.active(was);
            }
        });
        expect(reqs).toEqual([{ type: 'TemporaryBattleRequirement', battle: 'Plasma Shadow 1' }]);
    });
});
