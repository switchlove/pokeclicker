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

    test('event-only dungeons (New Island) are detected, story dungeons are not', async () => {
        const r = await page.evaluate(() => ({
            newIsland: MapHelper.isEventOnlyDungeon('New Island'),
            ceruleanCave: MapHelper.isEventOnlyDungeon('Cerulean Cave'),
            victoryRoad: MapHelper.isEventOnlyDungeon('Victory Road'),
        }));
        expect(r).toEqual({ newIsland: true, ceruleanCave: false, victoryRoad: false });
    });

    // Runs fn with Shiny Movement on and the party stubbed: a Pokémon counts as caught unless listed
    // in notCaught, and as shiny unless listed in notCaught or notShiny. Everything is restored after.
    const withParty = async (fn, arg = {}) => page.evaluate(({ fnSrc, arg }) => {
        const sm = App.game.challenges.list.shinyMovement;
        const party = App.game.party;
        const was = sm.active();
        const byName = party.alreadyCaughtPokemonByName;
        const byId = party.alreadyCaughtPokemon;
        const events = (arg.activeEvents ?? []).map((name) => App.game.specialEvents.getEvent(name));
        const eventIsActive = events.map((e) => e.isActive);
        const notCaught = new Set(arg.notCaught ?? []);
        const notShiny = new Set([...(arg.notShiny ?? []), ...notCaught]);
        try {
            sm.active(true);
            events.forEach((e) => { e.isActive = () => true; });
            party.alreadyCaughtPokemonByName = (name, shiny = false) => !notCaught.has(name) && !(shiny && notShiny.has(name));
            party.alreadyCaughtPokemon = (id, shiny = false) => {
                const name = PokemonHelper.getPokemonById(id).name;
                return party.alreadyCaughtPokemonByName(name, shiny);
            };
            return eval(`(${fnSrc})`)(arg);
        } finally {
            party.alreadyCaughtPokemonByName = byName;
            party.alreadyCaughtPokemon = byId;
            events.forEach((e, i) => { e.isActive = eventIsActive[i]; });
            sm.active(was);
        }
    }, { fnSrc: fn.toString(), arg });

    test('Kanto counts as cleared without New Island, but not without Cerulean Cave', async () => {
        const ceruleanBoss = await page.evaluate(() => dungeonList['Cerulean Cave'].bossList.find((b) => b instanceof DungeonBossPokemon).name);
        const cleared = await withParty(() => MapHelper.isRegionCleared(GameConstants.Region.kanto), {
            notCaught: ['Mewtwo (Armored)', 'Bulbasaur (Clone)', 'Charmander (Clone)', 'Squirtle (Clone)', 'Pikachu (Clone)'],
        });
        expect(cleared).toBe(true);
        const blockers = await withParty(() => MapHelper.regionClearBlockers(GameConstants.Region.kanto), { notCaught: [ceruleanBoss] });
        expect(blockers.some((b) => b.startsWith('Cerulean Cave (Kanto): catch') && b.includes(ceruleanBoss)), blockers.join('\n')).toBe(true);
    });

    test('event-only Pokémon are detected, their regular counterparts are not', async () => {
        const r = await page.evaluate(() => Object.fromEntries(
            ['Santa Snorlax', 'Reindeer Stantler', 'Santa Jynx', 'Grinch Celebi', 'Let\'s Go Pikachu', 'Flying Pikachu',
                'Snorlax', 'Stantler', 'Jynx', 'Celebi', 'Pikachu', 'Mew']
                .map((name) => [name, MapHelper.isEventOnlyPokemon(name)])));
        expect(r).toEqual({
            'Santa Snorlax': true, 'Reindeer Stantler': true, 'Santa Jynx': true, 'Grinch Celebi': true,
            'Let\'s Go Pikachu': true, 'Flying Pikachu': true,
            'Snorlax': false, 'Stantler': false, 'Jynx': false, 'Celebi': false, 'Pikachu': false, 'Mew': false,
        });
    });

    test('during Christmas, the event roamers and bosses do not block Kanto/Johto, but Mew still must be shiny', async () => {
        const christmas = ['Santa Snorlax', 'Reindeer Stantler', 'Santa Jynx', 'Grinch Celebi'];
        const r = await withParty(() => ({
            cleared: MapHelper.isRegionCleared(GameConstants.Region.johto),
            blockers: MapHelper.regionClearBlockers(GameConstants.Region.johto),
            santaRoaming: RoamingPokemonList.list[GameConstants.Region.johto].flat().some((p) => p.pokemonName === 'Santa Snorlax' && p.isRoaming()),
        }), { activeEvents: ['Merry Christmas!'], notCaught: christmas });
        expect(r.santaRoaming).toBe(true);
        expect(r.blockers, r.blockers.join('\n')).toEqual([]);
        expect(r.cleared).toBe(true);

        const withMew = await withParty(() => MapHelper.regionClearBlockers(GameConstants.Region.johto),
            { activeEvents: ['Merry Christmas!'], notCaught: christmas, notShiny: ['Mew'] });
        expect(withMew).toContain('Roaming in Kanto: shiny Mew');
    });

    test('a Christmas Santa Jynx on a Kanto route does not block that route\'s shiny gate', async () => {
        const r = await withParty(() => {
            const specials = Routes.getRoute(GameConstants.Region.kanto, 12).pokemon.special;
            const jynx = specials.find((s) => s.pokemon.includes('Santa Jynx'));
            const isAvailable = jynx.isAvailable;
            jynx.isAvailable = () => true;
            try {
                const regular = Routes.getRoute(GameConstants.Region.kanto, 12).pokemon.land[0];
                const listed = RouteHelper.getAvailablePokemonList(12, GameConstants.Region.kanto).includes('Santa Jynx');
                return { listed, regular, withoutJynx: MapHelper.routeCleared(12, GameConstants.Region.kanto, true) };
            } finally {
                jynx.isAvailable = isAvailable;
            }
        }, { activeEvents: ['Merry Christmas!'], notCaught: ['Santa Jynx'] });
        expect(r.listed).toBe(true);
        expect(r.withoutJynx).toBe(true);
        const missingRegular = await withParty(({ regular }) => MapHelper.routeCleared(12, GameConstants.Region.kanto, true),
            { notShiny: [r.regular], regular: r.regular });
        expect(missingRegular).toBe(false);
    });

    test('non-shiny event-only Pokémon are exempt from the all-shiny rule', async () => {
        const r = await page.evaluate(() => {
            // caughtPokemon is a getter on Party.prototype: shadow it, then delete the shadow
            const party = App.game.party;
            const fake = [{ name: 'Let\'s Go Pikachu', shiny: false }, { name: 'Shuckle', shiny: false }, { name: 'Mew', shiny: true }];
            Object.defineProperty(party, 'caughtPokemon', { configurable: true, get: () => fake });
            try {
                return MapHelper.nonShinyOwned();
            } finally {
                delete party.caughtPokemon;
            }
        });
        expect(r).toEqual(['Shuckle']);
    });

    test('Prof. Oak lists what is missing instead of a bare "missing something"', async () => {
        const html = await withParty(() => MapHelper.missingForProfHTML(GameConstants.Region.kanto), { notShiny: ['Mew'] });
        expect(html).toContain('still missing something');
        expect(html).toContain('<li>Roaming in Kanto: shiny Mew</li>');
    });
});
