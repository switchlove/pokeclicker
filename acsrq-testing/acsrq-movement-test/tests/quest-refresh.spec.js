const { test, expect } = require('../../acsrq-shared/test');
const { loadGame } = require('../../acsrq-shared/acsrq-helpers');

// Quest generation seeds SeededRand, then runs unlock checks (quest canComplete, routes/towns in
// generateData). The Shiny Movement rules make those checks call DungeonRunner.dungeonCompleted,
// which evaluates dungeon boss requirements. Some of those (the Easter Pikachu bosses, the Unown at
// Ruins of Alph and Tanoby, Max Lair) used to reseed SeededRand. That hijacked the quest sequence,
// so every refresh gave every player the same quest list.
test.describe.configure({ mode: 'serial' });

test.describe('Quest refresh is not hijacked by unlock checks', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('unlock checks that reach dungeon boss requirements leave SeededRand alone', async () => {
        const r = await page.evaluate(() => {
            const sm = App.game.challenges.list.shinyMovement;
            const was = sm.active();
            const check = (fn) => {
                SeededRand.seed(987654321);
                SeededRand.next();
                const before = SeededRand.state;
                fn();
                return SeededRand.state === before;
            };
            try {
                sm.active(true);
                return {
                    // Underground access, checked by the mine quests' canComplete before the first quest is picked
                    route11: check(() => MapHelper.accessToRoute(11, GameConstants.Region.kanto)),
                    // Easter Pikachu boss (PokemonDefeatedSelectNRequirement)
                    digletts: check(() => DungeonRunner.dungeonCompleted(dungeonList['Diglett\'s Cave'], true)),
                    // Unown bosses (SeededDateSelectNRequirement)
                    ruinsOfAlph: check(() => DungeonRunner.dungeonCompleted(dungeonList['Ruins of Alph'], true)),
                    // Gigantamax bosses (maxLairQuestStepRandomIndex)
                    maxLair: check(() => DungeonRunner.dungeonCompleted(dungeonList['Max Lair'], true)),
                };
            } finally {
                sm.active(was);
            }
        });
        expect(r).toEqual({ route11: true, digletts: true, ruinsOfAlph: true, maxLair: true });
    });

    test('the quest list follows its seed: same seed, same list; different seed, different list', async () => {
        const r = await page.evaluate(() => {
            const sm = App.game.challenges.list.shinyMovement;
            const was = sm.active();
            const list = (seed) => JSON.stringify(QuestHelper.generateQuestList(seed, GameConstants.QUESTS_PER_SET)
                .map((q) => [q.constructor.name, q.amount, q.pointsReward]));
            try {
                sm.active(true);
                return { a: list(1133286), again: list(1133286), b: list(2230800) };
            } finally {
                sm.active(was);
            }
        });
        expect(r.again).toBe(r.a);
        expect(r.b).not.toBe(r.a);
    });

    test('refreshing the quest list gives a different list', async () => {
        const lists = await page.evaluate(async () => {
            const sm = App.game.challenges.list.shinyMovement;
            const was = sm.active();
            const out = [];
            try {
                sm.active(true);
                for (let i = 0; i < 3; i++) {
                    await App.game.quests.refreshQuests(true);
                    out.push(JSON.stringify(App.game.quests.questList().map((q) => [q.constructor.name, q.amount, q.pointsReward])));
                }
                return out;
            } finally {
                sm.active(was);
            }
        });
        expect(new Set(lists).size, lists.join('\n')).toBeGreaterThan(1);
    });
});
