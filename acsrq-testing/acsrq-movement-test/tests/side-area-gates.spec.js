const { test, expect } = require('../../acsrq-shared/test');
const { loadGame } = require('../../acsrq-shared/acsrq-helpers');
const { checkGate, checkItemGate } = require('./_helpers');

// Side areas new since v0.10.4 that nothing later needed: acsrq-movement.js makes the next area
// require them, like Tanoby Ruins and Pal Park.
const SHOP_GATES = [
    // [next area, shop item, shop]
    [{ route: ['johto', 36] }, 'Sudowoodo (Golden)', 'National Park'],
    [{ route: ['hoenn', 119] }, 'Probably Feebas', 'Fish Shop'],
    [{ route: ['hoenn', 120] }, 'Probably Chimecho', 'Wind Chime Shop'],
    [{ route: ['kalos', 11] }, 'Probably Not Pikachu', 'Disguised Shop'],
];
const POKE_SPOT_GATES = [
    // [next area, Poké Spot route number, name]
    ['Pyrite Town', 135, 'Rock Poké Spot'],
    ['Mt. Battle', 136, 'Oasis Poké Spot'],
    ['Mt. Battle', 137, 'Cave Poké Spot'],
];

test.describe.configure({ mode: 'serial' });

test.describe('Shiny Movement gates for new side areas', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    for (const [target, item, shop] of SHOP_GATES) {
        const where = `${target.route[0]} route ${target.route[1]}`;
        test(`${where} needs the ${shop} Pokémon (${item}) shiny`, async () => {
            const r = await page.evaluate(checkItemGate, { target, item });
            expect(r.present, `${where} has no ItemsRequirement for ${item}`).toBe(true);
            expect(r.whenNotShiny).toBe(false);
            expect(r.hint).toBeTruthy();
            expect(r.whenShiny).toBe(true);
            expect(r.vanilla, 'the gate should not apply without Shiny Movement').toBe(true);
        });
    }

    for (const [town, number, spot] of POKE_SPOT_GATES) {
        test(`${town} needs ${spot} shiny`, async () => {
            const r = await page.evaluate(checkGate, { target: { town }, prereq: { route: ['hoenn', number] } });
            expect(r.present, `${town} requirements: ${r.keys}`).toBe(true);
            expect(r.whenNotShiny).toBe(false);
            expect(r.whenShiny).toBe(true);
            expect(r.vanilla).toBe(true);
        });
    }
});
