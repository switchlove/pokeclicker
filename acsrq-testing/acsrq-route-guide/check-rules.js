// Health check for src/acsrq/acsrq-challenges/acsrq-movement.js against the running game.
// The rules file was written for an older game version, so this finds references that no
// longer resolve, or resolve to something different from what the line was written for.
//
// scanRules(source) runs in Node and lists every reference with its line number.
// checkRefs(refs) runs in the page (page.evaluate) and resolves each one.

function lineOf(source, index) {
    return source.slice(0, index).split('\n').length;
}

// Strips // comments so commented-out arguments don't count
const stripComments = (s) => s.replace(/\/\/[^\n]*/g, '');

function scanRules(source) {
    // Blank out comments (keeping line numbers) so commented-out rules aren't reported
    source = source.replace(/\/\/[^\n]*/g, (c) => ' '.repeat(c.length));
    const refs = [];
    const scan = (re, make) => {
        for (const m of source.matchAll(re)) refs.push({ line: lineOf(source, m.index), text: m[0], ...make(m) });
    };
    scan(/TownList(?:\["([^"]+)"\]|\.(\w+))/g, (m) => ({ kind: 'town', name: m[1] ?? m[2] }));
    scan(/GymList\["([^"]+)"\]/g, (m) => ({ kind: 'gym', name: m[1] }));
    scan(/TemporaryBattleList\["([^"]+)"\]/g, (m) => ({ kind: 'battle', name: m[1] }));
    scan(/TemporaryBattleRequirement\("([^"]+)"\)/g, (m) => ({ kind: 'battle', name: m[1] }));
    scan(/DungeonShinyRequirement\("([^"]+)"\)/g, (m) => ({ kind: 'dungeon', name: m[1] }));
    scan(/dungeonList\["([^"]+)"\]\.(bossList|enemyList)\[(\d+)\]/g, (m) => ({ kind: 'dungeonSlot', name: m[1], list: m[2], index: +m[3] }));
    scan(/dungeonList\["([^"]+)"\]\.(bossList|enemyList)\.find\(\(\w+\) => \w+\.name === "([^"]+)"\)/g,
        (m) => ({ kind: 'dungeonSlot', name: m[1], list: m[2], byName: m[3] }));
    scan(/dungeonList\["([^"]+)"\](?!\.(?:bossList|enemyList))/g, (m) => ({ kind: 'dungeon', name: m[1] }));
    scan(/ItemList(?:\["([^"]+)"\]|\.(\w+))/g, (m) => ({ kind: 'item', name: m[1] ?? m[2] }));
    scan(/ItemsRequirement\.(\w+)/g, (m) => ({ kind: 'badItemRef', name: m[1] }));
    scan(/BadgeEnums(?:\.(\w+)|\["([^"]+)"\])/g, (m) => ({ kind: 'badge', name: m[1] ?? m[2] }));
    scan(/(?:Routes\.getRoute|RouteShinyRequirement)\(\s*GameConstants\.Region\.(\w+),\s*(\d+)\s*\)/g,
        (m) => ({ kind: 'route', region: m[1], number: +m[2] }));
    scan(/SubRegions\.getSubRegionById\(\s*GameConstants\.Region\.(\w+),\s*(\d+)\s*\)/g,
        (m) => ({ kind: 'subRegion', region: m[1], number: +m[2] }));
    scan(/QuestLine(Step)?(Completed|Started)Requirement\(\s*"([^"]+)"(?:,\s*(\d+))?\s*\)/g,
        (m) => ({ kind: 'quest', name: m[3], step: m[4] != null ? +m[4] : null, type: `${m[1] ?? ''}${m[2]}` }));
    scan(/\.(?:pokemon\.special)\[(\d+)\]/g, (m) => ({ kind: 'special', index: +m[1] }));

    // set() with no new requirement removes every requirement from that place
    for (const m of source.matchAll(/ChallengeRequirements?\.set\(/g)) {
        let depth = 1;
        let i = m.index + m[0].length;
        const start = i;
        while (depth && i < source.length) {
            if (source[i] === '(') depth++;
            if (source[i] === ')') depth--;
            i++;
        }
        const args = stripComments(source.slice(start, i - 1));
        let top = 0;
        let d = 0;
        for (const ch of args) {
            if ('([{'.includes(ch)) d++;
            if (')]}'.includes(ch)) d--;
            if (ch === ',' && d === 0) top++;
        }
        const nonEmptyAfterFirstComma = args.split(',').slice(1).join(',').trim().length > 0;
        if (top === 0 || !nonEmptyAfterFirstComma) {
            refs.push({ line: lineOf(source, m.index), kind: 'emptySet', text: args.trim().replace(/\s+/g, ' ') });
        }
    }
    return refs.sort((a, b) => a.line - b.line);
}

// Runs in the page. Returns [{ ...ref, ok, note }].
function checkRefs(refs) {
    const C = GameConstants;
    const out = [];
    const chain = (o) => {
        const names = [];
        for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) names.push(p.constructor.name);
        return names;
    };
    for (const ref of refs) {
        let ok = true;
        let note = '';
        try {
            switch (ref.kind) {
                case 'town': ok = !!TownList[ref.name]; break;
                case 'gym': ok = !!GymList[ref.name]; break;
                case 'battle': ok = !!TemporaryBattleList[ref.name]; break;
                case 'dungeon': ok = !!dungeonList[ref.name] && C.getDungeonIndex(ref.name) >= 0; break;
                case 'dungeonSlot': {
                    const list = dungeonList[ref.name]?.[ref.list] ?? [];
                    const slot = ref.byName ? list.find((b) => b.name === ref.byName) : list[ref.index];
                    ok = !!slot;
                    if (ref.byName) {
                        note = ok ? `= ${ref.byName} (by name)` : `no ${ref.byName} in ${ref.list}`;
                        break;
                    }
                    const who = slot ? (typeof slot === 'string' ? slot : slot.pokemon ?? slot.name ?? slot.trainerName ?? chain(slot)[0]) : null;
                    note = ok ? `= ${who}` : `${ref.list} has ${dungeonList[ref.name]?.[ref.list]?.length ?? 0} entries`;
                    break;
                }
                case 'item': {
                    const item = ItemList[ref.name];
                    ok = !!item && chain(item).includes('CaughtIndicatingItem');
                    note = !item ? 'no such item' : ok ? '' : `${chain(item)[0]} is not a CaughtIndicatingItem, so ItemsRequirement drops it`;
                    break;
                }
                case 'badItemRef':
                    ok = false;
                    note = `ItemsRequirement.${ref.name} is undefined (did you mean ItemList.${ref.name}?), so the requirement is empty`;
                    break;
                case 'badge': ok = BadgeEnums[ref.name] !== undefined; break;
                case 'route': {
                    const r = C.Region[ref.region];
                    ok = r !== undefined && !!Routes.getRoute(r, ref.number);
                    note = ok ? Routes.getRoute(r, ref.number).routeName : '';
                    break;
                }
                case 'subRegion': {
                    const s = SubRegions.getSubRegionById(C.Region[ref.region], ref.number);
                    ok = !!s;
                    note = s?.name ?? '';
                    break;
                }
                case 'quest': {
                    const line = App.game.quests.getQuestLine(ref.name);
                    if (!line) { ok = false; note = 'no such quest line'; break; }
                    const quests = line.quests();
                    if (ref.step == null) { note = `${quests.length} steps`; break; }
                    const q = quests[ref.step];
                    ok = !!q;
                    let desc = '';
                    try { desc = q?.description ?? ''; } catch { /* needs live state */ }
                    note = q ? `step ${ref.step} of ${quests.length - 1}: ${desc}` : `only ${quests.length} steps`;
                    break;
                }
                case 'emptySet':
                    ok = false;
                    note = 'set() with no requirement: this place has no requirement at all under Shiny Movement';
                    break;
                default:
                    break;
            }
        } catch (e) {
            ok = false;
            note = e.message;
        }
        out.push({ ...ref, ok, note });
    }
    return out;
}

module.exports = { scanRules, checkRefs };
