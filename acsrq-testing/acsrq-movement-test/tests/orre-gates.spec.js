const { test, expect } = require('../../acsrq-shared/test');
const { loadGame } = require('../../acsrq-shared/acsrq-helpers');
const { checkGate } = require('./_helpers');

// Mirrors the Orre block in acsrq-movement.js: each Orre area needs the previous story
// dungeon shiny under Shiny Movement. [area, previous story dungeon]
const SHADOWS_IN_THE_DESERT = [
    ['Pyrite Town', 'Phenac City Battles'],
    ['Pyrite Colosseum', 'Pyrite Town Battles'],
    ['Pyrite Building', 'Pyrite Colosseum'],
    ['Pyrite Cave', 'Pyrite Building'],
    ['Agate Village', 'Pyrite Cave'],
    ['Relic Stone', 'Relic Cave'],
    ['Mt. Battle', 'Relic Cave'],
    ['The Under', 'Mt. Battle'],
    ['Cipher Lab', 'The Under'],
    ['Realgam Tower', 'Cipher Lab'],
    ['Realgam Tower Battles', 'Cipher Lab'],
    ['Realgam Colosseum', 'Realgam Tower Battles'],
    ['Snagem Hideout', 'Realgam Colosseum'],
    ['Deep Colosseum', 'Realgam Colosseum'],
    ['Phenac Stadium', 'Realgam Colosseum'],
    ['Under Colosseum', 'Realgam Colosseum'],
];
const GALE_OF_DARKNESS = [
    ['Kaminko\'s Manor', 'Gateon Port Battles'],
    ['S. S. Libra', 'Phenac Stadium'],
    ['Cipher Key Lair', 'Snagem Hideout'],
    ['Citadark Isle', 'Cipher Key Lair'],
    ['Citadark Isle Dome', 'Citadark Isle'],
    ['Orre Colosseum', 'Citadark Isle Dome'],
];

test.describe.configure({ mode: 'serial' });

for (const [title, pairs] of [['Shadows in the Desert', SHADOWS_IN_THE_DESERT], ['Gale of Darkness', GALE_OF_DARKNESS]]) {
    test.describe(`Orre Shiny Movement gates - ${title}`, () => {
        let page;

        test.beforeAll(async ({ browser }) => {
            page = await browser.newPage();
            await loadGame(page);
        });

        test.afterAll(async () => {
            await page.close();
        });

        for (const [area, previous] of pairs) {
            test(`${area} needs ${previous} shiny`, async () => {
                const r = await page.evaluate(checkGate, { target: { town: area }, prereq: { dungeon: previous } });
                expect(r.present, `${area} requirements: ${r.keys}`).toBe(true);
                expect(r.whenNotShiny, `${area} should stay locked while ${previous} is not shiny`).toBe(false);
                expect(r.hint).toContain(previous);
                expect(r.whenShiny, `${area} should open once ${previous} is shiny`).toBe(true);
                expect(r.vanilla, `${previous} should not gate ${area} without Shiny Movement`).toBe(true);
            });
        }
    });
}
