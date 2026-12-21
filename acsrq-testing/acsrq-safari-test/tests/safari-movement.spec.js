const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { enterSafariZone, enableSafariBotAndReopen, setSafariOptNone } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

test.describe('Safari bot movement health-check', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page);
        // The shared save has 100%-completed the safari shiny dex, so the default
        // 'safariOptSC' stop condition fires within one bot tick of being enabled
        // (before the 3s poll window in enableSafariBotAndReopen closes). Switch
        // to 'safariOptN' first so the bot stays active once enabled.
        await setSafariOptNone(page);
        await enableSafariBotAndReopen(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('player walks (Safari.steps increases) over several ticks with no console errors', async () => {
        errors.length = 0;
        const stepsBefore = await page.evaluate(() => Safari.steps);

        await page.waitForTimeout(3000); // ~12 ticks of the bot's own 250ms interval

        const stepsAfter = await page.evaluate(() => Safari.steps);
        expect(stepsAfter).toBeGreaterThan(stepsBefore);
        expect(errors).toEqual([]);
    });

    // Swaps in a hand-built map and puts the player back on the start tile.
    //   'gap':   grass along the top, the player's start area along the bottom,
    //            and a wall of tree trunks between them. The only ways through
    //            are a tree top at the left edge and water at the right edge,
    //            both of which the game allows walking on.
    //   'water': water along the top, ground everywhere else (no grass).
    //   'open':  ground everywhere.
    async function loadCustomMap(kind) {
        await page.evaluate((kind) => {
            const T = GameConstants.SafariTile;
            const h = Safari.grid.length;
            const w = Safari.grid[0].length;
            const tile = (x, y) => {
                switch (kind) {
                    case 'gap':
                        if (y === 0) return T.grass;
                        if (y === h - 3) return x === 0 ? T.treeTopC : x === w - 1 ? T.waterC : T.treeTrunkC;
                        return T.ground;
                    case 'water':
                        return y === 0 ? T.waterC : T.ground;
                    default:
                        return T.ground;
                }
            };
            Safari.grid = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => tile(x, y)));
            const [sx, sy] = Safari.getPlayerStartCoords();
            Safari.playerXY.x = sx;
            Safari.playerXY.y = sy;
            Safari.pokemonGrid([]);
            Safari.itemGrid([]);
            // Keep the run about pathing: no item or Pokémon spawns to chase.
            Safari.spawnPokemonCheck = () => {};
            Safari.spawnItemCheck = () => {};
            Safari.calculateAccessibleTiles();
            safariBot.load();
        }, kind);
    }

    test('crosses a tree-top/water gap to reach grass instead of getting stuck', async () => {
        errors.length = 0;
        await loadCustomMap('gap');

        await page.waitForFunction(
            () => Safari.grid[Safari.playerXY.y][Safari.playerXY.x] === GameConstants.SafariTile.grass,
            undefined, { timeout: 30000 },
        );
        expect(errors).toEqual([]);
    });

    test('falls back to water when no grass is reachable', async () => {
        errors.length = 0;
        await loadCustomMap('water');

        await page.waitForFunction(
            () => GameConstants.SAFARI_WATER_BLOCKS.includes(Safari.grid[Safari.playerXY.y][Safari.playerXY.x]),
            undefined, { timeout: 30000 },
        );
        expect(errors).toEqual([]);
    });

    test('walks to a shiny on the map without throwing', async () => {
        errors.length = 0;
        await loadCustomMap('open');
        const target = await page.evaluate(() => {
            const pokemon = SafariPokemon.random(SafariEnvironments.Grass);
            pokemon.shiny = true;
            pokemon.x = 0;
            pokemon.y = 0;
            pokemon.steps = 1000;
            Safari.pokemonGrid.push(pokemon);
            return { x: pokemon.x, y: pokemon.y };
        });

        await page.waitForFunction(
            (t) => Safari.playerXY.x === t.x && Safari.playerXY.y === t.y,
            target, { timeout: 30000 },
        );
        expect(errors).toEqual([]);
    });
});
