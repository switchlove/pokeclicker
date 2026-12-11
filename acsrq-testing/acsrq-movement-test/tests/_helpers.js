// In-page checks for Shiny Movement gates (src/acsrq/acsrq-challenges/acsrq-movement.js).
//
// Why the gate requirement is checked directly instead of place.isUnlocked():
// - the rules file makes every place the player has already reached stay unlocked
//   ("once unlock, always unlock"), and
// - the shared save is end-game for Pokémon but has not finished every quest line (Orre has
//   not even started), so a place's other requirements may be unmet for unrelated reasons.
//
// A gate is the ACSRQ requirement a rule adds to a place, found by its key:
//   DungeonShinyRequirement  key "dungeon(<name>)"      reads DungeonRunner.dungeonCompleted(dungeon, true)
//   RouteShinyRequirement    key "route(<region>,<n>)"  reads RouteHelper.routeCompleted(n, region, true)
// The prerequisite is made shiny / not shiny by stubbing those functions, and its clear/kill
// statistic is raised temporarily so the vanilla part of the requirement passes. Everything is
// restored before returning.

/**
 * Runs in the page.
 * target: { town } | { route: [regionName, number] } | { dungeon }   (a dungeon's own gate)
 * prereq: { dungeon } | { route: [regionName, number] }
 * Returns {
 *   present      the gate is in the place's requirements with Shiny Movement on
 *   types        constructor names of those requirements
 *   keys         their keys
 *   whenNotShiny gate.isCompleted() while the prerequisite is not shiny (expected false)
 *   hint         gate.hint() at that point
 *   whenShiny    gate.isCompleted() once the prerequisite is shiny and cleared (expected true)
 *   vanilla      gate.isCompleted() with Shiny Movement off and the prerequisite not shiny (expected true)
 * }
 */
function checkGate({ target, prereq }) {
    const C = GameConstants;
    const sm = App.game.challenges.list.shinyMovement;
    const wasActive = sm.active();
    const holder = target.town ? TownList[target.town]?.requirements?.[0]
        : target.route ? Routes.getRoute(C.Region[target.route[0]], target.route[1])?.requirements?.[0]
            : dungeonList[target.dungeon]?.optionalParameters?.requirement;
    if (!holder) throw new Error(`No requirement on ${JSON.stringify(target)}`);

    let key;
    let stat;
    let stub;
    const origDungeon = DungeonRunner.dungeonCompleted;
    const origRoute = RouteHelper.routeCompleted;
    if (prereq.dungeon) {
        const d = dungeonList[prereq.dungeon];
        if (!d) throw new Error(`No such dungeon: ${prereq.dungeon}`);
        key = `dungeon(${prereq.dungeon})`;
        stat = { obs: App.game.statistics.dungeonsCleared[C.getDungeonIndex(prereq.dungeon)], need: 1 };
        stub = (shiny) => {
            DungeonRunner.dungeonCompleted = (dungeon, includeShiny, ...rest) => (includeShiny && dungeon === d
                ? shiny : origDungeon.call(DungeonRunner, dungeon, includeShiny, ...rest));
        };
    } else {
        const region = C.Region[prereq.route[0]];
        const number = prereq.route[1];
        key = `route(${region},${number})`;
        stat = { obs: App.game.statistics.routeKills[region][number], need: C.ROUTE_KILLS_NEEDED };
        stub = (shiny) => {
            RouteHelper.routeCompleted = (route, reg, includeShiny, ...rest) => (includeShiny && route === number && reg === region
                ? shiny : origRoute.call(RouteHelper, route, reg, includeShiny, ...rest));
        };
    }
    const statBefore = stat.obs();
    const result = {};
    try {
        sm.active(true);
        const list = holder.requirements;
        result.types = list.map((r) => r.constructor.name);
        result.keys = list.map((r) => r.key ?? null);
        const gate = list.find((r) => r.key === key);
        result.present = !!gate;
        if (gate) {
            stub(false);
            result.whenNotShiny = gate.isCompleted();
            result.hint = gate.hint();
            stub(true);
            if (statBefore < stat.need) stat.obs(stat.need);
            result.whenShiny = gate.isCompleted();
            stub(false);
            sm.active(false);
            result.vanilla = gate.isCompleted();
        }
    } finally {
        DungeonRunner.dungeonCompleted = origDungeon;
        RouteHelper.routeCompleted = origRoute;
        if (stat.obs() !== statBefore) stat.obs(statBefore);
        sm.active(wasActive);
    }
    return result;
}

/**
 * Runs in the page. An ItemsRequirement gate (e.g. a shop's Pokémon item, see TanobyRuinsShop),
 * found by the item it holds. The item's caught status is stubbed on the instance.
 * target: as for checkGate; item: ItemList key
 * Returns {
 *   present      an ItemsRequirement holding the item is in the place's requirements with Shiny Movement on
 *   whenNotShiny gate.isCompleted() while the item's Pokémon is caught but not shiny (expected false)
 *   hint         gate.hint() at that point
 *   whenShiny    gate.isCompleted() once it is caught shiny (expected true)
 *   vanilla      the gate is left out of the place's requirements with Shiny Movement off (expected true)
 * }
 */
function checkItemGate({ target, item }) {
    const C = GameConstants;
    const sm = App.game.challenges.list.shinyMovement;
    const wasActive = sm.active();
    const holder = target.town ? TownList[target.town]?.requirements?.[0]
        : Routes.getRoute(C.Region[target.route[0]], target.route[1])?.requirements?.[0];
    if (!holder) throw new Error(`No requirement on ${JSON.stringify(target)}`);
    const it = ItemList[item];
    if (!it) throw new Error(`No such item: ${item}`);
    const result = {};
    try {
        sm.active(true);
        const gate = holder.requirements.find((r) => r.constructor.name === 'ItemsRequirement' && r.items.includes(it));
        result.present = !!gate;
        if (gate) {
            it.getCaughtStatus = () => CaughtStatus.Caught;
            result.whenNotShiny = gate.isCompleted();
            result.hint = gate.hint();
            it.getCaughtStatus = () => CaughtStatus.CaughtShiny;
            result.whenShiny = gate.isCompleted();
            delete it.getCaughtStatus;
            sm.active(false);
            result.vanilla = !holder.requirements.includes(gate);
        }
    } finally {
        delete it.getCaughtStatus;
        sm.active(wasActive);
    }
    return result;
}

module.exports = { checkGate, checkItemGate };
