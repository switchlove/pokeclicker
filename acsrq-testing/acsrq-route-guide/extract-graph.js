// Runs INSIDE the game page via page.evaluate(extractGraph). It must stay self-contained:
// no closures over Node variables, only game globals.
//
// Turns the Shiny Movement requirement objects (src/acsrq/acsrq-challenges/acsrq-movement.js)
// into plain JSON: a node per route / town / dungeon / gym / temporary battle, each with a
// requirement expression over other node ids.
//
// Expression forms:
//   null                      no requirement
//   { node: id }              that node must be done
//   { all: [expr] }           every sub-expression
//   { any: [expr] }           at least one sub-expression
//   { unresolved: label }     a requirement we can't map to a node; treated as satisfied and reported
//                             (quest steps also carry key "<quest line>#<step>" for overrides.questSteps)
//   { goal: label }           a grind with no area (gems, type counts, statistics, ...); treated as satisfied
//   { exclude: label }        node is not part of normal play (dev-only, event-only)
module.exports = function extractGraph() {
    const C = GameConstants;
    App.game.challenges.list.shinyMovement.active(true);
    const MAX = C.MAX_AVAILABLE_REGION;

    // Class names survive the build (acsrq-movement.js relies on them too), and the ACSRQ
    // classes are module-scoped, so match on the prototype chain rather than instanceof.
    const chain = (o) => {
        const names = [];
        for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
            names.push(p.constructor.name);
        }
        return names;
    };
    const is = (o, name) => chain(o).includes(name);

    const dungeonNames = C.RegionDungeons.flat();
    const townId = (name) => (TownList[name] instanceof DungeonTown ? `dungeon:${name}` : `town:${name}`);
    const node = (id) => ({ node: id });
    const unresolved = (label, key) => (key ? { unresolved: label, key } : { unresolved: label });
    const goal = (label) => ({ goal: label });
    // Roamers are caught at the end of a region
    const endOfRegion = (region) => node(`regionClear:${region}`);
    const exclude = (label) => ({ exclude: label });

    const simplify = (kind, parts) => {
        parts = parts.filter((p) => p);
        if (kind === 'all') {
            const ex = parts.find((p) => p.exclude);
            if (ex) return ex;
        } else {
            const kept = parts.filter((p) => !p.exclude);
            if (parts.length && !kept.length) return parts[0];
            parts = kept;
        }
        if (!parts.length) return null;
        if (parts.length === 1) return parts[0];
        return { [kind]: parts };
    };

    // Lookups for mapping requirements to nodes
    const gymsByBadge = {};
    for (const [key, gym] of Object.entries(GymList)) {
        (gymsByBadge[gym.badgeReward] ??= []).push(`gym:${key}`);
    }
    // What a shop hands out. Shard traders and generic traders (fossil revivers, ...) keep their
    // stock in deal lists instead of shop.items.
    const shopStock = (shop) => {
        if (is(shop, 'ShardTraderShop')) return (ShardDeal.list[shop.location]?.() ?? []).map((d) => d.item.itemType);
        if (is(shop, 'GenericTraderShop')) {
            return (GenericDeal.list[shop.traderID]?.() ?? []).flatMap((d) => d.profits.map((p) => p.item).filter(Boolean));
        }
        return shop.items ?? [];
    };
    const shopsByItem = {};
    const townByNpc = new Map();
    for (const town of Object.values(TownList)) {
        for (const c of town.content ?? []) {
            if (is(c, 'Shop')) {
                for (const item of shopStock(c)) {
                    (shopsByItem[item.name] ??= new Set()).add(townId(town.name));
                }
            }
        }
        for (const npc of town.npcs ?? []) {
            if (!townByNpc.has(npc)) townByNpc.set(npc, []);
            townByNpc.get(npc).push(town.name);
        }
    }

    // Quest types that don't send you to a particular area
    const GOAL_QUESTS = ['BuyPokeballsQuest', 'CapturePokemonTypesQuest', 'CapturePokemonsQuest', 'CatchShadowsQuest',
        'CatchShiniesQuest', 'ClearBattleFrontierQuest', 'GainFarmPointsQuest', 'GainGemsQuest', 'GainMoneyQuest',
        'GainTokensQuest', 'HarvestBerriesQuest', 'UseOakItemQuest', 'UsePokeballQuest',
        // Breeding and the Underground open early, so egg and mining steps are done mid-region
        // (the guide does Whirl Guardian's 25 eggs before Blackthorn City)
        'HatchEggsQuest', 'MineItemsQuest', 'MineLayersQuest'];
    const questDesc = (q) => {
        try { return q.description; } catch { return ''; } // some descriptions need live state
    };
    const questTarget = (q, label, ctx, key) => {
        if (is(q, 'MultipleQuestsQuest')) return simplify('all', q.quests.map((sq) => questTarget(sq, label, ctx, key)));
        if (is(q, 'DefeatTemporaryBattleQuest')) return node(`battle:${q.temporaryBattle}`);
        if (is(q, 'DefeatDungeonQuest') || is(q, 'DefeatDungeonBossQuest')) return node(`dungeon:${q.dungeon}`);
        if (is(q, 'DefeatGymQuest')) return node(`gym:${q.gymTown}`);
        if (is(q, 'CaptureSpecificPokemonQuest') && q.pokemon?.name) return { catch: q.pokemon.name, region: ctx.region };
        if (is(q, 'TalkToNPCQuest') && townByNpc.has(q.npc)) return simplify('any', townByNpc.get(q.npc).map((name) => access(TownList[name])));
        if (is(q, 'DefeatPokemonsQuest') && q.route) return node(`route:${q.region}:${q.route}`);
        const text = `${label}: ${questDesc(q) || chain(q)[0]}`;
        if (GOAL_QUESTS.some((n) => is(q, n))) return goal(text);
        return unresolved(text, key);
    };

    const questLineExpr = (name, upto, ctx) => {
        const line = App.game.quests.getQuestLine(name);
        if (!line) return unresolved(`quest line "${name}" not found`);
        const quests = line.quests();
        const last = Math.min(upto, quests.length - 1);
        const parts = [line.requirement ? toExpr(line.requirement, ctx) : null];
        for (let i = 0; i <= last; i++) {
            parts.push(questTarget(quests[i], `${name} #${i}`, ctx, `${name}#${i}`));
        }
        return simplify('all', parts);
    };

    // Standing in a town. For a dungeon town that is its entry requirement, not a full clear:
    // a battle or NPC inside a dungeon town doesn't need the dungeon done.
    const expanding = new Set();
    function access(town) {
        // Re-entering a town already being expanded (quest NPC inside it) falls back to the node
        if (!(town instanceof DungeonTown) || expanding.has(town)) return node(townId(town.name));
        expanding.add(town);
        try {
            return simplify('all', town.requirements.map((r) => toExpr(r, { region: town.region })));
        } finally {
            expanding.delete(town);
        }
    }

    function toExpr(req, ctx) {
        if (!req) return null;
        const names = chain(req);
        const has = (n) => names.includes(n);
        // ACSRQ wrappers and vanilla combinators
        if (has('ChallengeRequirements') || has('ChallengeRequirement') || has('MultiRequirement')) {
            return simplify('all', req.requirements.map((r) => toExpr(r, ctx)));
        }
        if (has('OneFromManyRequirement')) return simplify('any', req.requirements.map((r) => toExpr(r, ctx)));
        if (has('LazyRequirementWrapper')) return toExpr(req.unwrap(), ctx);
        if (has('DevelopmentRequirement')) return exclude('development only');
        if (has('SpecialEventRequirement')) return exclude(`event: ${req.specialEventName ?? 'special event'}`);
        // "less" requirements are "not yet" conditions (e.g. Blue 1 before the Boulder Badge)
        if (req.option === C.AchievementOption.less) return null;
        if (has('ItemsRequirement')) {
            return simplify('all', req.items.map((item) => {
                const shops = [...(shopsByItem[item.name] ?? [])];
                return shops.length ? simplify('any', shops.map(node)) : unresolved(`item ${item.name}: no shop sells it`);
            }));
        }
        if (has('DockRequirement')) return ctx.region > 0 ? node(`regionClear:${ctx.region - 1}`) : null;
        if (has('SafariRequirement')) return null;
        if (has('RouteKillRequirement')) return node(`route:${req.region}:${req.route}`);
        if (has('ClearDungeonRequirement')) return node(`dungeon:${dungeonNames[req.dungeonIndex]}`);
        if (has('GymBadgeRequirement')) {
            const gyms = gymsByBadge[req.badge] ?? [];
            return gyms.length ? simplify('any', gyms.map(node)) : unresolved(`badge ${BadgeEnums[req.badge]}`);
        }
        if (has('TemporaryBattleRequirement')) return node(`battle:${req.battleName}`);
        if (has('QuestLineStepCompletedRequirement')) {
            const idx = typeof req.questIndex === 'function' ? req.questIndex() : req.questIndex;
            return questLineExpr(req.questLineName, idx, ctx);
        }
        if (has('QuestLineCompletedRequirement')) return questLineExpr(req.questLineName, Infinity, ctx);
        if (has('QuestLineStartedRequirement')) {
            const line = App.game.quests.getQuestLine(req.questLineName);
            if (!line) return unresolved(`quest line "${req.questLineName}" not found`);
            // Without a start requirement the line is started by an NPC or another quest line
            return line.requirement ? toExpr(line.requirement, ctx) : unresolved(`quest line "${req.questLineName}" started`);
        }
        if (has('MaxRegionRequirement')) return req.requiredValue > 0 ? node(`regionStart:${req.requiredValue}`) : null;
        // Conditions that change over time but don't gate progression
        if (['WeatherRequirement', 'DayCyclePartRequirement', 'DayOfWeekRequirement', 'MoonCyclePhaseRequirement',
            'SubregionRequirement', 'InRegionRequirement', 'NullRequirement', 'ClientRequirement'].some(has)) {
            return null;
        }
        if (has('ObtainedPokemonRequirement')) return { catch: req.pokemon, region: ctx.region };
        let hint = '';
        try { hint = req.hint(); } catch { /* needs live state */ }
        const text = `${names[0]}${hint ? `: ${hint}` : ''}`;
        // Counters with no area: encounter/capture statistics, gym clear counts, daily rotations
        if (['StatisticRequirement', 'ClearGymRequirement', 'SeededDateSelectNRequirement'].some(has)) return goal(text);
        return unresolved(text);
    }

    const subRegionName = (region, id) => SubRegions.list[region]?.find((s) => s.id === id)?.name ?? null;
    // Travelling to a side subregion (Sevii, Isle of Armor, Crown Tundra, ...) lands you in its
    // start town, so everything there comes after that town.
    const subRegionExpr = (region, id, selfId) => {
        const sub = SubRegions.list[region]?.find((s) => s.id === id);
        const start = id !== 0 && sub?.startTown && TownList[sub.startTown] ? townId(sub.startTown) : null;
        return simplify('all', [
            sub?.requirement ? toExpr(sub.requirement, { region }) : null,
            start && start !== selfId ? node(start) : null,
        ]);
    };
    const uniq = (a) => [...new Set(a)];
    // Pokémon only there during an event (Spooky Bulbasaur, Pikachu (Easter), ...) aren't required
    const eventOnly = (req, ctx) => !!req && !!toExpr(req, ctx)?.exclude;
    // Requirement that the Pokémon is already owned (not the "cannot be owned yet" form)
    const needsItself = (req, name) => !!req && ((req.pokemon === name && req.option === C.AchievementOption.more)
        || (req.requirements ?? []).some((r) => needsItself(r, name)));
    // An encounter that needs the Pokémon owned first is only a real first catch if you can own it
    // by then. A Pokémon from a later region can't be (Houndour on Kanto Route 7 waits for a Johto
    // badge and a Houndour), so that encounter isn't where you get it. Same-region ones stay: Bagon
    // shows up in Meteor Falls once you have hatched one, and from then on its shiny check needs it.
    const splitSelfGated = (entries, region) => {
        const later = (e) => needsItself(e.req, e.name) && PokemonHelper.calcNativeRegion(e.name) > region;
        const open = entries.filter((e) => !later(e)).map((e) => e.name);
        const selfGated = uniq(entries.filter((e) => later(e) && !open.includes(e.name)).map((e) => e.name));
        return { open, selfGated };
    };
    // Did acsrq-movement.js give this place its own rule? 'set' / 'add' = explicit rule,
    // 'auto' = only the generic kill->shiny conversion from the end of the file.
    const ruleKind = (reqs) => {
        const top = reqs?.[0];
        if (!top || !is(top, 'ChallengeRequirements')) return 'none';
        return top.override ? 'set' : top.newRequirements.length ? 'add' : 'auto';
    };
    // Only the requirements the rule itself adds (not the place's own ones)
    const ruleExpr = (reqs, ctx) => {
        const top = reqs?.[0];
        if (!top || !is(top, 'ChallengeRequirements') || !top.newRequirements.length) return undefined;
        return simplify('all', top.newRequirements.map((r) => toExpr(r, ctx)));
    };
    const nodes = [];
    const add = (n) => nodes.push(n);

    // Routes, in Achievement List order (Routes.getRoutesByRegion is sorted by orderNumber)
    for (let region = 0; region <= MAX; region++) {
        Routes.getRoutesByRegion(region).forEach((route, i) => {
            const ctx = { region };
            const special = splitSelfGated(route.pokemon.special.filter((s) => !eventOnly(s.req, ctx))
                .flatMap((s) => s.pokemon.map((name) => ({ name, req: s.req }))), region);
            add({
                id: `route:${region}:${route.number}`,
                kind: 'route',
                name: route.routeName,
                number: route.number,
                region,
                subRegion: subRegionName(region, route.subRegion ?? 0),
                achIndex: i,
                rule: ruleKind(route.requirements),
                ruleReq: ruleExpr(route.requirements, ctx),
                pokemon: uniq([...route.pokemon.land, ...route.pokemon.water, ...route.pokemon.headbutt, ...special.open]),
                selfGated: special.selfGated,
                water: uniq(route.pokemon.water),
                req: simplify('all', [...route.requirements.map((r) => toExpr(r, ctx)), subRegionExpr(region, route.subRegion ?? 0)]),
            });
        });
    }

    // Towns and dungeons
    for (const town of Object.values(TownList)) {
        if (!(town.region >= 0 && town.region <= MAX)) continue;
        const region = town.region;
        const ctx = { region };
        const shopItems = (town.content ?? []).filter((c) => is(c, 'Shop')).flatMap((s) => s.items);
        const n = {
            id: townId(town.name),
            kind: town instanceof DungeonTown ? 'dungeon' : 'town',
            name: town.name,
            region,
            subRegion: subRegionName(region, town.subRegion),
            achIndex: town instanceof DungeonTown ? C.RegionDungeons[region].indexOf(town.name) : -1,
            rule: ruleKind(town.requirements),
            ruleReq: ruleExpr(town.requirements, ctx),
            shopPokemon: uniq(shopItems.filter((i) => is(i, 'PokemonItem')).map((i) => i.type)),
            shopItems: uniq(shopItems.filter((i) => !is(i, 'PokemonItem')).map((i) => i.displayName ?? i.name)),
            pokemon: [],
            req: simplify('all', [...town.requirements.map((r) => toExpr(r, ctx)), subRegionExpr(region, town.subRegion, townId(town.name))]),
        };
        if (town.dungeon) {
            const d = town.dungeon;
            // A dungeon can have its own gate on top of the town (the Tapu ruins need the
            // Champion Stamp; the town itself, and NPCs in it, don't)
            const own = d.optionalParameters?.requirement;
            if (own) n.req = simplify('all', [n.req, toExpr(own, ctx)]);
            const enemies = d.enemyList.filter((e) => typeof e === 'string' || !eventOnly(e.options?.requirement, ctx))
                .map((e) => (typeof e === 'string' ? { name: e } : { name: e.pokemon, req: e.options?.requirement })).filter((e) => e.name);
            const bosses = d.bossList.filter((b) => is(b, 'DungeonBossPokemon') && !eventOnly(b.options?.requirement, ctx))
                .map((b) => ({ name: b.name, req: b.options?.requirement }));
            const found = splitSelfGated([...enemies, ...bosses], region);
            // Orre trainers carry Shadow Pokémon to snag; the game lists them separately
            const shadows = d.allAvailableShadowPokemon?.() ?? [];
            n.pokemon = uniq([...found.open, ...shadows]);
            n.selfGated = found.selfGated;
        }
        n.pokemon = uniq([...n.pokemon, ...n.shopPokemon]);
        add(n);
    }

    // Gyms (Achievement List order = RegionGyms)
    const gymOrder = C.RegionGyms.flat();
    const accessGyms = Object.values(TownList).flatMap((host) => (host.content ?? [])
        .filter((c) => is(c, 'AccessGym')).map((content) => ({ host, content })));
    for (const [key, gym] of Object.entries(GymList)) {
        const town = gym.parent ?? TownList[gym.town];
        if (!town || !(town.region >= 0 && town.region <= MAX)) continue;
        const ctx = { region: town.region };
        add({
            id: `gym:${key}`,
            kind: 'gym',
            name: key,
            leader: gym.leaderName,
            champion: !!gym.flags?.champion,
            elite: /^(Elite|Champion) /.test(key),
            region: town.region,
            subRegion: subRegionName(town.region, town.subRegion),
            achIndex: gymOrder.indexOf(key),
            rule: ruleKind(gym.requirements),
            ruleReq: ruleExpr(gym.requirements, ctx),
            town: townId(town.name),
            pokemon: [],
            req: simplify('any', [
                simplify('all', [access(town), ...gym.requirements.map((r) => toExpr(r, ctx))]),
                // During a story some gyms are entered from another town via AccessGym (Hapu's
                // trial in Vast Poni Canyon); their own requirement only covers rematches
                ...accessGyms.filter(({ content }) => content.gym === gym).map(({ host, content }) => simplify('all', [
                    access(host), toExpr(content.requirement, { region: host.region }),
                ])),
            ]),
        });
    }

    // Temporary battles (rivals, legendaries, ...)
    for (const [key, battle] of Object.entries(TemporaryBattleList)) {
        const town = battle.parent ?? TownList[battle.optionalArgs?.returnTown];
        const region = town?.region ?? null;
        if (region != null && !(region >= 0 && region <= MAX)) continue;
        const ctx = { region: region ?? 0 };
        add({
            id: `battle:${key}`,
            kind: 'battle',
            name: key,
            displayName: battle.getDisplayName(),
            rule: ruleKind(battle.requirements),
            ruleReq: ruleExpr(battle.requirements, ctx),
            region,
            subRegion: town ? subRegionName(town.region, town.subRegion) : null,
            achIndex: -1,
            town: town && battle.parent ? townId(town.name) : null,
            pokemon: [],
            req: simplify('all', [battle.parent ? access(battle.parent) : null,
                ...battle.requirements.map((r) => toExpr(r, ctx))]),
        });
    }

    // "Catch / obtain X" becomes: any area where X can be found. Resolved after every node exists.
    const foundIn = new Map();
    for (const n of nodes) {
        for (const p of n.pokemon ?? []) {
            if (!foundIn.has(p)) foundIn.set(p, []);
            foundIn.get(p).push(n.id);
        }
    }
    // Only areas in the same or an earlier region count: a Sinnoh gate can't wait on Unova
    const regionOf = new Map(nodes.map((n) => [n.id, n.region]));
    // Evolutions count as found where any earlier stage is found
    const preEvolutions = new Map();
    for (const p of pokemonList) {
        for (const evo of p.evolutions ?? []) {
            if (!preEvolutions.has(evo.evolvedPokemon)) preEvolutions.set(evo.evolvedPokemon, []);
            preEvolutions.get(evo.evolvedPokemon).push(evo.basePokemon);
        }
    }
    const lineOf = (name, seen = new Set()) => {
        if (seen.has(name)) return seen;
        seen.add(name);
        (preEvolutions.get(name) ?? []).forEach((b) => lineOf(b, seen));
        return seen;
    };
    // Latest region (up to the requiring area's) where it roams. Entries that need the Pokémon
    // already caught (Suicune re-roaming the Sevii Islands) don't count as a first catch.
    const roamerRegion = (name, maxRegion) => {
        for (let r = maxRegion; r >= 0; r--) {
            if ((RoamingPokemonList.list[r] ?? []).flat()
                .some((p) => p.pokemon.name === name && !needsItself(p.unlockRequirement, name))) return r;
        }
        return null;
    };
    const resolveCatch = (e) => {
        if (!e) return e;
        if (e.catch) {
            const where = [...lineOf(e.catch)].flatMap((p) => foundIn.get(p) ?? [])
                .filter((id) => (regionOf.get(id) ?? 0) <= e.region);
            if (where.length) return simplify('any', [...new Set(where)].map(node));
            const r = roamerRegion(e.catch, e.region);
            if (r != null) return endOfRegion(r);
            return unresolved(`obtain ${e.catch} (not on a route, dungeon or shop of this region or earlier)`);
        }
        if (e.all) return simplify('all', e.all.map(resolveCatch));
        if (e.any) return simplify('any', e.any.map(resolveCatch));
        return e;
    };
    nodes.forEach((n) => { n.req = resolveCatch(n.req); });

    const regions = [];
    for (let r = 0; r <= MAX; r++) {
        const champion = Object.entries(GymList).find(([, g]) => g.flags?.champion && (g.parent ?? TownList[g.town])?.region === r);
        regions.push({
            region: r,
            key: C.Region[r],
            name: C.camelCaseToString(C.Region[r]),
            startingTown: C.StartingTowns[r],
            startingRoute: C.StartingRoutes[r],
            champion: champion ? `gym:${champion[0]}` : null,
            subRegions: (SubRegions.list[r] ?? []).map((s) => ({ id: s.id, name: s.name })),
            roamers: uniq((RoamingPokemonList.list[r] ?? []).flat().map((p) => p.pokemon.name)),
        });
    }

    // Every Pokémon of the released regions, for the "never listed" check
    const allPokemon = pokemonList.filter((p) => p.id > 0)
        .map((p) => ({ name: p.name, region: PokemonHelper.calcNativeRegion(p.name) }))
        .filter((p) => p.region >= 0 && p.region <= MAX);

    return { version: App.game?.update?.version ?? null, regions, nodes, allPokemon };
};
