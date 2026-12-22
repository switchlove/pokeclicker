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

    // Vanilla moved the Mystery Egg to Route 3 kills; ACSRQ also wants Route 3 shiny-complete.
    // Re-evaluates the game's own Mystery Egg unlock condition with RouteHelper.routeCompleted stubbed:
    // only Kanto Route 3 can report "not shiny-complete", so a condition on any other route stays true.
    test('the Mystery Egg (Hatchery) unlock checks Kanto Route 3 shiny-complete', async () => {
        const r = await page.evaluate(() => {
            const egg = App.game.keyItems.itemList.find((k) => k.id === KeyItemType.Mystery_egg);
            const kills = App.game.statistics.routeKills[GameConstants.Region.kanto][3];
            const sm = App.game.challenges.list.shinyMovement;
            const was = { active: sm.active(), kills: kills(), routeCompleted: RouteHelper.routeCompleted };
            const calls = [];
            let shiny = false;
            try {
                sm.active(true);
                RouteHelper.routeCompleted = (route, region, onlyShiny) => {
                    calls.push([route, region, onlyShiny]);
                    return route === 3 && region === GameConstants.Region.kanto ? shiny : true;
                };
                // The game defers Knockout updates: flush so the condition re-evaluates now
                kills(GameConstants.ROUTE_KILLS_NEEDED);
                ko.tasks.runEarly();
                const notShiny = egg.unlockReq?.peek();
                shiny = true;
                kills(GameConstants.ROUTE_KILLS_NEEDED + 1);
                ko.tasks.runEarly();
                return { hasReq: !!egg.unlockReq, notShiny, shiny: egg.unlockReq?.peek(), calls };
            } finally {
                RouteHelper.routeCompleted = was.routeCompleted;
                kills(was.kills);
                sm.active(was.active);
                ko.tasks.runEarly();
            }
        });
        expect(r.hasReq).toBe(true);
        expect(r.notShiny).toBe(false);
        expect(r.shiny).toBe(true);
        expect(r.calls).toContainEqual([3, 0, true]);
    });
});
