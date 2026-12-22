// Diff between the generated order and the published guide, plus the regenerated guide HTML.

const { missingNodes, referencedNodes, isPseudo, END_OF_REGION } = require('./order');
const { norm, text, parseGuide } = require('./parse-guide');
const { prepareGuideRows } = require('./guide-rows');

const CELL_ORDER = ['area', 'keyItems', 'shopItems', 'itemsNeeded', 'catch', 'moreInfo'];
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Names in a Catch cell, split on "," and " / " outside parentheses ("Magikarp Calico (Orange, White)"
// is one Pokémon)
const splitCatch = (s) => {
    if (!s || /^n\/?a$/i.test(s.trim())) return [];
    const out = [];
    let depth = 0;
    let cur = '';
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '(') depth++;
        if (c === ')') depth = Math.max(0, depth - 1);
        if (!depth && (c === ',' || (c === '/' && /\s/.test(s[i - 1] ?? '') && /\s/.test(s[i + 1] ?? '')))) {
            out.push(cur);
            cur = '';
            continue;
        }
        cur += c;
    }
    out.push(cur);
    return out.map((x) => x.trim()).filter(Boolean);
};

function nodeLabel(n, graph) {
    if (!n) return '';
    if (n.kind === 'route') return n.name.replace(new RegExp(`^${graph.regions[n.region].name} `), '');
    if (n.kind === 'battle') return n.displayName && n.displayName !== n.name ? `${n.displayName} (${n.name})` : n.name;
    if (n.kind === 'gym') return n.elite ? n.name : `${n.name} Gym`;
    return n.name;
}

// What earns a row in the guide: routes, dungeons and gyms always; battles that gate an area;
// towns that sell Pokémon or hold a regular gym; anything the old guide already listed; areas a
// guideRows entry names.
function relevantIds(graph, inGuide, extra = []) {
    const gates = new Set();
    for (const n of graph.nodes) {
        if (n.kind !== 'battle') referencedNodes(n.req).forEach((id) => gates.add(id));
    }
    const gymTowns = new Set(graph.nodes.filter((n) => n.kind === 'gym' && !n.elite).map((n) => n.town));
    const ids = new Set();
    for (const n of graph.nodes) {
        const keep = inGuide.has(n.id)
            || ['route', 'dungeon', 'gym'].includes(n.kind)
            || (n.kind === 'battle' && gates.has(n.id))
            || (n.kind === 'town' && (n.shopPokemon?.length || gymTowns.has(n.id)));
        if (keep) ids.add(n.id);
    }
    extra.forEach((id) => ids.add(id));
    return ids;
}

// Pokémon for the Catch column. Each Pokémon is listed once, at the first row that names it:
// area rows, and also hand-kept rows (Day Care, Breeding, Underground, Roamers, revisits) and
// earlier regions, so a Kanto Mystery Egg Lapras isn't asked for again in Johto's Union Cave.
// Water Pokémon need the Super Rod, which ACSRQ gives for Kanto Route 12, so until then they wait
// for a later area.
const SUPER_ROD = 'route:0:12';
// The ruins pick their Unown boss by date; the guide's "boss Unown each day" note covers them.
const DAILY_BOSS = /^Unown \(/;
function catchTracker(byId) {
    const seen = new Set();
    let rod = false;
    return {
        superRod: () => { rod = true; },
        // Pokémon first met in this area
        fresh: (id) => {
            const n = byId.get(id);
            const water = new Set(rod ? [] : n?.water ?? []);
            return (n?.pokemon ?? []).filter((p) => !seen.has(norm(p)) && !water.has(p) && !DAILY_BOSS.test(p));
        },
        isSeen: (p) => seen.has(norm(p)),
        // A row was written: its Pokémon count as listed from here on
        listed: (names) => names.forEach((p) => seen.add(norm(p))),
    };
}

// Longest increasing subsequence: the matched rows that kept their relative order. Everything
// else "moved".
function stableSet(seq) {
    const tails = [];
    const prev = new Array(seq.length);
    const tailIdx = [];
    seq.forEach((v, i) => {
        let lo = 0;
        let hi = tails.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (tails[mid] < v) lo = mid + 1; else hi = mid;
        }
        tails[lo] = v;
        tailIdx[lo] = i;
        prev[i] = lo ? tailIdx[lo - 1] : -1;
    });
    const keep = new Set();
    for (let i = tailIdx[tails.length - 1]; i >= 0 && i !== undefined; i = prev[i]) keep.add(i);
    return keep;
}

// guideRows: prepareGuideRows() result, after renderGuideHtml has used it (it records problems
// found while writing rows). neverListed: neverListed() on the regenerated guide.
function buildDiff(graph, order, guide, rulesCheck = [], guideRows = null, neverListedPokemon = []) {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const genPos = new Map(order.steps.filter((s) => s.id).map((s, i) => [s.id, i]));
    const rows = guide.sections.flatMap((s) => s.rows);
    const inGuide = new Set(rows.filter((r) => r.match.type === 'node').flatMap((r) => r.match.ids));
    const relevant = relevantIds(graph, inGuide, guideRows?.nodeIds);
    const label = (id) => (byId.has(id) ? nodeLabel(byId.get(id), graph) : id);

    // 1. Rows listed before one of their prerequisites
    const violations = [];
    const seen = new Set();
    const reqDone = (id) => seen.has(id) || isPseudo(id) || !inGuide.has(id);
    for (const row of rows) {
        if (row.match.type !== 'node') continue;
        // Areas sharing one row (E4, double gyms) may depend on each other
        row.match.ids.forEach((id) => seen.add(id));
        for (const id of row.match.ids) {
            const missing = missingNodes(order.reqs[id], reqDone);
            if (missing.length) {
                violations.push({ section: row.section, row: row.index + 1, area: row.text.area, id, missing: missing.map(label), missingIds: missing });
            }
        }
    }

    // 2. Areas in the game that the guide doesn't list
    const missing = order.steps
        .filter((s) => s.id && !inGuide.has(s.id) && relevant.has(s.id))
        .map((s) => ({ section: graph.regions[s.section].key, id: s.id, kind: s.kind, label: label(s.id), rule: byId.get(s.id).rule }));

    // 3. Guide rows that didn't match anything
    const unmatched = rows.filter((r) => r.match.type === 'unmatched' && !guideRows?.declaredNewKeys.has(r.key)).map((r) => ({ section: r.section, row: r.index + 1, area: r.text.area }));

    // 4. Rows whose position changed
    const matchedRows = rows.filter((r) => r.match.type === 'node' && genPos.has(r.match.ids[0]));
    const keep = stableSet(matchedRows.map((r) => genPos.get(r.match.ids[0])));
    const genSteps = order.steps.filter((s) => s.id);
    const moved = matchedRows
        .map((r, i) => ({ r, i }))
        .filter(({ i }) => !keep.has(i))
        .map(({ r }) => {
            const p = genPos.get(r.match.ids[0]);
            const after = genSteps.slice(0, p).reverse().find((s) => inGuide.has(s.id));
            return { section: r.section, row: r.index + 1, area: r.text.area, nowAfter: after ? label(after.id) : '(start)' };
        });

    // 5. Pokemon in an area that the guide never lists at or before that row
    const catchDiffs = [];
    const listed = new Set();
    for (const row of rows) {
        splitCatch(row.text.catch).forEach((p) => listed.add(norm(p)));
        if (row.match.type !== 'node') continue;
        const pool = row.match.ids.flatMap((id) => byId.get(id)?.pokemon ?? []).filter((p) => !DAILY_BOSS.test(p));
        const notListed = [...new Set(pool)].filter((p) => !listed.has(norm(p)));
        if (notListed.length) catchDiffs.push({ section: row.section, row: row.index + 1, area: row.text.area, notListed });
        pool.forEach((p) => listed.add(norm(p)));
    }

    // 6. Requirements the generator couldn't map
    const unresolved = {};
    const pinned = new Set();
    const goals = {};
    for (const s of order.steps) {
        for (const u of s.unresolved ?? []) {
            (unresolved[u] ??= []).push(label(s.id));
            // overrides.json already gives this area the prerequisite the code can't show
            if (s.overridden) pinned.add(u);
        }
        for (const g of s.goals ?? []) (goals[g] ??= []).push(label(s.id));
    }

    const rulesProblems = rulesCheck.filter((r) => !r.ok);
    const questSteps = rulesCheck.filter((r) => r.kind === 'quest' && r.step != null && r.ok);
    const slots = rulesCheck.filter((r) => r.kind === 'dungeonSlot' && r.ok);
    // An area a rule names as a prerequisite of another place (a shop, a side route) is covered too
    const ruleRefs = new Set(graph.nodes.flatMap((n) => [...referencedNodes(n.ruleReq)]));
    const noRule = missing.filter((m) => m.kind !== 'battle' && (m.rule === 'auto' || m.rule === 'none') && !ruleRefs.has(m.id));

    return {
        gameVersion: graph.version,
        guideVersion: guide.version,
        summary: {
            violations: violations.length,
            missing: missing.length,
            unmatched: unmatched.length,
            moved: moved.length,
            cycles: order.cycles.length,
            blocked: order.blocked.length,
            unresolved: Object.keys(unresolved).filter((u) => !pinned.has(u)).length,
            goals: Object.keys(goals).length,
            rulesProblems: rulesProblems.length,
            guideRows: guideRows?.problems.length ?? 0,
            neverListed: neverListedPokemon.length,
        },
        rulesProblems,
        guideRowProblems: guideRows?.problems ?? [],
        neverListed: neverListedPokemon,
        questSteps,
        slots,
        cycles: order.cycles.map((c) => ({ ...c, forcedLabel: label(c.forced), missingLabels: c.missing.map(label) })),
        violations,
        missing,
        noRule,
        unmatched,
        moved,
        catchDiffs,
        unresolved,
        pinned: [...pinned],
        goals,
        blocked: order.blocked.map((b) => ({ ...b, label: label(b.id), missingLabels: b.missing.map(label) })),
        excluded: order.excluded,
    };
}

function renderDiffMarkdown(diff, graph) {
    const L = [];
    const s = diff.summary;
    const table = (head, rows) => {
        if (!rows.length) return L.push('_None._', '');
        L.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
        rows.forEach((r) => L.push(`| ${r.map((c) => String(c ?? '').replace(/\|/g, '\\|')).join(' | ')} |`));
        L.push('');
    };
    const bySection = (items) => {
        const groups = new Map();
        items.forEach((i) => (groups.get(i.section) ?? groups.set(i.section, []).get(i.section)).push(i));
        return groups;
    };

    L.push(`# ACSRQ route guide diff`, '');
    L.push(`Game **v${diff.gameVersion}** vs published guide **v${diff.guideVersion}**.`, '');
    L.push('| Check | Count |', '|---|---|');
    L.push(`| Problems in acsrq-movement.js references | ${s.rulesProblems} |`);
    L.push(`| Requirement cycles (forced to continue) | ${s.cycles} |`);
    L.push(`| Guide rows listed before a prerequisite | ${s.violations} |`);
    L.push(`| Areas missing from the guide | ${s.missing} |`);
    L.push(`| Guide rows that moved | ${s.moved} |`);
    L.push(`| Guide rows not matched to an area | ${s.unmatched} |`);
    L.push(`| Requirements that need a mapping | ${s.unresolved} |`);
    L.push(`| Progress goals with no area (ignored) | ${s.goals} |`);
    L.push(`| Areas never reachable | ${s.blocked} |`);
    L.push(`| guideRows problems (overrides.json) | ${s.guideRows ?? 0} |`);
    L.push(`| Pokémon no Catch cell lists | ${s.neverListed ?? 0} |`, '');

    L.push('## 1. acsrq-movement.js health', '');
    L.push('References in the rules file that no longer resolve in this game version, or that silently do nothing.', '');
    table(['Line', 'Code', 'Problem'], diff.rulesProblems.map((r) => [r.line, `\`${(r.text ?? '').slice(0, 70)}\``, r.note || `${r.kind} "${r.name ?? ''}" not found`]));

    L.push('### Requirement cycles', '');
    L.push('Areas whose requirements wait on each other, so Shiny Movement deadlocks. The generator forced the listed area (the one the current guide puts first) to continue.', '');
    table(['Forced', 'Still missing', 'Cycle size'], diff.cycles.map((c) => [c.forcedLabel, c.missingLabels.join(', '), c.members.length]));

    L.push('### Quest steps the rules point at', '');
    L.push('Quest lines get re-numbered between versions. Check each step is still the one the rule meant.', '');
    table(['Line', 'Quest line', 'Now'], diff.questSteps.map((r) => [r.line, r.name, r.note]));

    L.push('### Dungeon boss/enemy slots the rules point at', '');
    L.push('Check each index still points at the intended Pokémon.', '');
    table(['Line', 'Slot', 'Now'], diff.slots.map((r) => [r.line, r.byName ? `${r.name} ${r.list}: ${r.byName}` : `${r.name} ${r.list}[${r.index}]`, r.note]));

    L.push('### New areas with no ACSRQ rule', '');
    L.push('Areas missing from the guide that acsrq-movement.js neither gates nor requires for another place; they only get the automatic kill→shiny conversion.', '');
    table(['Section', 'Area', 'Kind'], diff.noRule.map((m) => [m.section, m.label, m.kind]));

    L.push('## 2. Guide rows listed before a prerequisite', '');
    table(['Section', 'Row', 'Area', 'Needs first'], diff.violations.map((v) => [v.section, v.row, v.area, v.missing.join(', ')]));

    L.push('## 3. Areas missing from the guide', '');
    for (const [section, items] of bySection(diff.missing)) {
        L.push(`**${section}** (${items.length}): ${items.map((i) => `${i.label}${i.kind === 'battle' ? ' (battle)' : ''}`).join(', ')}`, '');
    }
    if (!diff.missing.length) L.push('_None._', '');

    L.push('## 4. Guide rows that moved', '');
    L.push('Rows outside the longest stretch that kept its order. "Now after" is the guide area they follow in the generated order.', '');
    table(['Section', 'Row', 'Area', 'Now after'], diff.moved.map((m) => [m.section, m.row, m.area, m.nowAfter]));

    L.push('## 5. Guide rows not matched to an area', '');
    L.push('Add these to aliases.json (`"section|Area": "node id"` or `"manual"`).', '');
    table(['Section', 'Row', 'Area'], diff.unmatched.map((u) => [u.section, u.row, u.area]));

    L.push('## 6. Pokémon the guide never lists', '');
    L.push('Pokémon found in an area that no Catch cell lists at or before that row.', '');
    table(['Section', 'Row', 'Area', 'Not listed'], diff.catchDiffs.map((c) => [c.section, c.row, c.area, c.notListed.join(', ')]));

    const areas = (v) => [...new Set(v)].slice(0, 6).join(', ') + (new Set(v).size > 6 ? ` (+${new Set(v).size - 6})` : '');
    const pinned = new Set(diff.pinned);
    L.push('## 7. Requirements that need a mapping', '');
    L.push('Not traced to an area, so treated as already met. If one changes the order, map it in overrides.json',
        '(`requires` for an area, `questSteps` for a quest step; `[]` marks a step as having no area).', '');
    table(['Requirement', 'Areas'], Object.entries(diff.unresolved).map(([k, v]) => [pinned.has(k) ? `${k} *(pinned in overrides.json)*` : k, areas(v)]));
    L.push('### Progress goals (no area, ignored)', '');
    L.push('Gems, type counts, statistics, eggs, Underground and similar grinds. They gate areas but do not send you anywhere.', '');
    table(['Goal', 'Areas'], Object.entries(diff.goals).map(([k, v]) => [k, areas(v)]));

    L.push('## 8. Never reachable', '');
    table(['Area', 'Waiting on'], diff.blocked.map((b) => [b.label, b.missingLabels.join(', ')]));
    const reasons = {};
    diff.excluded.forEach((e) => (reasons[e.reason] ??= []).push(e.id.replace(/^\w+:/, '')));
    L.push('## 9. Left out of the order', '');
    table(['Reason', 'Areas'], Object.entries(reasons).map(([r, ids]) => [r, ids.length > 8 ? `${ids.length} areas` : ids.join(', ')]));

    L.push('## 10. guideRows problems', '');
    L.push('Entries in overrides.json guideRows that point at nothing, or name Pokémon the game doesn\'t have.', '');
    table(['Key', 'Problem'], (diff.guideRowProblems ?? []).map((p) => [p.key, p.problem]));

    L.push('## 11. Pokémon no Catch cell lists', '');
    L.push('Pokémon of the released regions that the regenerated guide never names in a Catch column. Place them',
        'with guideRows, or list them in unlistedOk (regex -> reason) when they are not needed (events, Discord codes).', '');
    const byRegion = new Map();
    for (const p of diff.neverListed ?? []) (byRegion.get(p.region) ?? byRegion.set(p.region, []).get(p.region)).push(p.name);
    table(['Native region', 'Count', 'Pokémon'], [...byRegion].sort((a, b) => a[0] - b[0])
        .map(([r, names]) => [graph.regions[r]?.name ?? r, names.length, names.join(', ')]));
    return L.join('\n');
}

// guideRows: prepareGuideRows(graph, guide, overrides.guideRows)
function renderGuideHtml(guideHtml, graph, order, guide, guideRows = prepareGuideRows(graph, guide, {})) {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const rows = guide.sections.flatMap((s) => s.rows);
    const inGuide = new Set(rows.filter((r) => r.match.type === 'node').flatMap((r) => r.match.ids));
    const relevant = relevantIds(graph, inGuide, guideRows.nodeIds);
    // A town where a folded battle happens is a place you travel to, so it gets a row to hold it
    for (const id of [...relevant]) {
        const n = byId.get(id);
        if (n?.kind === 'battle' && !inGuide.has(id) && n.town) relevant.add(n.town);
    }
    const catches = catchTracker(byId);
    const rowByNode = new Map();
    rows.filter((r) => r.match.type === 'node').forEach((r) => r.match.ids.forEach((id) => rowByNode.set(id, r)));

    // Game subregion name -> label the old guide used for it
    const subLabel = new Map();
    for (const r of rows) {
        if (r.match.type === 'node' && r.subRegion) {
            const n = byId.get(r.match.ids[0]);
            if (n?.subRegion && !subLabel.has(n.subRegion)) subLabel.set(n.subRegion, r.subRegion);
        }
    }

    // Manual / revisit / unmatched rows follow the node row they followed in the old guide, or the
    // row a guideRows "after" names
    const anchored = new Map(); // anchor node id, `start:<section>` or `stop:<section>` -> [row]
    const afterRow = new Map(); // row key -> [row] to write right after that row
    const anchorTo = (target, r) => {
        const map = byId.has(target) ? anchored : afterRow;
        (map.get(target) ?? map.set(target, []).get(target)).push(r);
    };
    const endRows = new Map(); // `${section}|${norm(name)}` -> old END_OF_REGION row (the last one of that name)
    const stopRows = new Map(); // section -> old mid-region Roamers row, where the order has a Roamers stop
    const endKey = (name) => norm(name).replace(/s$/, '');
    const stops = new Set(order.steps.filter((s) => s.stop).map((s) => graph.regions[s.section].key));
    for (const section of guide.sections) {
        let anchor = `start:${section.key}`;
        for (const r of section.rows) {
            const key = endKey(r.text.area);
            if (r.match.type === 'manual' && END_OF_REGION.some((e) => endKey(e) === key) && !guideRows.afterOf(r.key)) endRows.set(`${section.key}|${key}`, r);
        }
        for (const r of section.rows) {
            if (r.match.type === 'node') {
                anchor = r.match.ids[0];
                continue;
            }
            if (guideRows.afterOf(r.key)) {
                anchorTo(guideRows.afterOf(r.key), r);
                continue;
            }
            const key = endKey(r.text.area);
            if (endRows.get(`${section.key}|${key}`) === r) continue;
            if (r.match.type === 'manual' && key === endKey('Roamers') && stops.has(section.key) && !stopRows.has(section.key)) {
                stopRows.set(section.key, r);
                anchor = `stop:${section.key}`;
                continue;
            }
            (anchored.get(anchor) ?? anchored.set(anchor, []).get(anchor)).push(r);
        }
    }
    // Rows guideRows adds: empty but for the Area, filled in when written
    for (const spec of guideRows.newRows) {
        const r = { section: spec.section, subRegion: null, key: spec.key, match: { type: 'manual' },
            text: { area: spec.label, catch: '', moreInfo: '' },
            html: { area: escapeHtml(spec.label), keyItems: '', shopItems: '', itemsNeeded: '', catch: '', moreInfo: '' } };
        anchorTo(spec.after ?? `end:${spec.section}`, r);
    }

    // keys: the row's node ids and/or its old row key, for guideRows
    const cellsFromOld = (r, catchHtml, keys) => [r.html.area, r.html.keyItems, r.html.shopItems,
        guideRows.itemsNeeded(r.html.itemsNeeded, keys), catchHtml ?? r.html.catch, guideRows.withNote(r.html.moreInfo, keys)];
    const sameList = (a, b) => a.length === b.length && a.every((p) => b.includes(p));
    const catchCell = (list) => escapeHtml(list.join(', ') || 'N/A');

    const sectionRows = new Map(guide.sections.map((s) => [s.key, []]));
    // Battles the old guide doesn't list get no row of their own: they are named in the More Info
    // cell of the area they happen in (or the row before them), so new areas stay easy to spot.
    const rowFor = new Map(); // node id -> pushed row
    const pending = new Map(); // host node id -> [{ key, label }] waiting for that row
    const processed = new Set(); // step ids already handled
    const stepIds = new Set(order.steps.map((s) => s.id));
    const lastRow = (key) => sectionRows.get(key)?.at(-1);
    const addBattle = (row, label) => { (row.battles ??= []).push(label); };
    const push = (key, subRegion, cells, ids = [], names = [], rowKeys = []) => {
        const row = { subRegion, cells };
        sectionRows.get(key)?.push(row);
        catches.listed(names);
        for (const id of ids) {
            rowFor.set(id, row);
            for (const p of pending.get(id) ?? []) addBattle(row, p.label);
            pending.delete(id);
        }
        for (const k of rowKeys) {
            const next = afterRow.get(k) ?? [];
            afterRow.delete(k);
            next.forEach((r) => pushOld(key, r));
        }
    };
    const foldBattle = (key, n) => {
        const label = escapeHtml(nodeLabel(n, graph));
        const host = n.town && relevant.has(n.town) ? n.town : null;
        if (host && rowFor.has(host)) return addBattle(rowFor.get(host), label);
        if (host && stepIds.has(host) && !processed.has(host)) {
            // The battle's area comes later in the order: attach when that row is written
            return (pending.get(host) ?? pending.set(host, []).get(host)).push({ key, label });
        }
        const row = lastRow(key);
        if (row) addBattle(row, label);
        else (pending.get(`start:${key}`) ?? pending.set(`start:${key}`, []).get(`start:${key}`)).push({ key, label });
    };
    // A row copied from the old guide (or added by guideRows): its Catch cell is kept as written
    // unless guideRows moves a Pokémon in or out of it
    const pushOld = (key, r) => {
        const keys = [r.key];
        const before = splitCatch(r.text.catch);
        const list = guideRows.shapeCatch(before, keys);
        push(key, r.subRegion, cellsFromOld(r, sameList(list, before) ? r.html.catch : catchCell(list), keys), [], list, keys);
    };
    const pushAnchored = (anchor, key) => {
        for (const r of anchored.get(anchor) ?? []) pushOld(key, r);
        anchored.delete(anchor);
    };
    // Rows before a section's first area go out when the order reaches that section, so they count
    // as listed in the right place
    const started = new Set();
    const startSection = (key) => {
        if (started.has(key)) return;
        started.add(key);
        pushAnchored(`start:${key}`, key);
    };

    const emittedRows = new Set();
    for (const step of order.steps) {
        const key = graph.regions[step.section].key;
        if (!sectionRows.has(key)) continue;
        startSection(key);
        if (step.id === SUPER_ROD) catches.superRod();
        if (!step.id) {
            const old = step.stop ? stopRows.get(key) : endRows.get(`${key}|${endKey(step.name)}`);
            if (old) pushOld(key, old);
            if (step.stop) pushAnchored(`stop:${key}`, key);
            continue;
        }
        processed.add(step.id);
        if (!relevant.has(step.id)) continue;
        const n = byId.get(step.id);
        const old = rowByNode.get(step.id);
        if (!old && n.kind === 'battle') {
            foldBattle(key, n);
            continue;
        }
        if (old) {
            if (emittedRows.has(old)) continue; // multi-area row (E4, double gyms) already written
            emittedRows.add(old);
            const pool = new Set(old.match.ids.flatMap((id) => byId.get(id)?.pokemon ?? []).map(norm));
            // Encounters that need the Pokémon caught first: an older guide may still list them here
            const selfGated = new Set(old.match.ids.flatMap((id) => byId.get(id)?.selfGated ?? []).map(norm));
            const extras = splitCatch(old.text.catch) // evolutions, hatches
                .filter((p) => !pool.has(norm(p)) && !selfGated.has(norm(p)) && !catches.isSeen(p));
            const freshAll = old.match.ids.flatMap((id) => catches.fresh(id));
            const keys = [...old.match.ids, old.key];
            const list = guideRows.shapeCatch([...new Set([...freshAll, ...extras])], keys);
            const sameAsOld = sameList(list, splitCatch(old.text.catch));
            push(key, old.subRegion, cellsFromOld(old, sameAsOld ? old.html.catch : catchCell(list), keys), old.match.ids, list, keys);
        } else {
            const sub = n.subRegion ? subLabel.get(n.subRegion) ?? n.subRegion : null;
            const keys = [step.id];
            const list = guideRows.shapeCatch(catches.fresh(step.id), keys);
            push(key, sub, [escapeHtml(nodeLabel(n, graph)), '', escapeHtml((n.shopItems ?? []).join(', ')),
                guideRows.itemsNeeded('', keys), catchCell(list), guideRows.withNote('', keys)], [step.id], list, keys);
        }
        for (const id of old ? old.match.ids : [step.id]) pushAnchored(id, key);
    }
    for (const s of guide.sections) startSection(s.key);
    // Anchors whose node never made the generated order go at the end of their section
    for (const [anchor, list] of anchored) {
        anchored.delete(anchor);
        for (const r of list) pushOld(r.section, r);
    }
    for (const [anchor, list] of afterRow) {
        afterRow.delete(anchor);
        if (!anchor.startsWith('end:')) guideRows.problems.push({ key: list.map((r) => r.key).join(', '), problem: `after: row ${anchor} was never written; put at the end of the section` });
        for (const r of list) pushOld(r.section, r);
    }
    for (const spec of guideRows.unused()) guideRows.problems.push({ key: spec.key, problem: 'never reached a row (area left out of the order?)' });
    // Battles whose area never got a row: first row of the section (start) or its last row
    for (const [hostId, list] of pending) {
        for (const { key, label } of list) {
            const row = hostId.startsWith('start:') ? sectionRows.get(key)?.[0] : lastRow(key);
            if (row) addBattle(row, label);
        }
    }

    let html = guideHtml;
    for (const section of [...guide.sections].reverse()) {
        const list = sectionRows.get(section.key);
        let lastSub;
        const out = list.map((row, i) => {
            // cells are in CELL_ORDER; write them in this section's own column order
            const cell = (col) => {
                const html = row.cells[CELL_ORDER.indexOf(col)] ?? '';
                if (col !== 'moreInfo' || !row.battles) return html;
                // A guide this tool wrote already names its folded battles
                const have = norm(text(html));
                const battles = row.battles.filter((b) => !have.includes(norm(text(b))));
                if (!battles.length) return html;
                return `${html}${html ? '<br>' : ''}${battles.join(', ')}`;
            };
            const tds = section.columns.map((col) => `<td>${cell(col)}</td>`).join('');
            if (!section.hasRegionCells) return `<tr>${tds}</tr>`;
            const sub = row.subRegion ?? lastSub ?? '';
            if (sub === lastSub) return `<tr>${tds}</tr>`;
            lastSub = sub;
            let span = 1;
            while (i + span < list.length && (list[i + span].subRegion ?? sub) === sub) span++;
            return `<tr><td class="region-cell" rowspan="${span}"><span>${escapeHtml(sub)}</span></td>${tds}</tr>`;
        });
        html = `${html.slice(0, section.tbodyStart)}\n                    ${out.join('\n                    ')}\n                ${html.slice(section.tbodyEnd)}`;
    }
    return html.replace(/Verified for:\s*v?[\d.]+/, `Generated for: v${graph.version}`);
}

// Pokémon of the released regions that no Catch cell of the (regenerated) guide names, minus
// overrides.notRequiredPokemon and overrides.unlistedOk (regex -> reason).
function neverListed(guideHtml, graph, overrides = {}) {
    const listed = new Set(parseGuide(guideHtml).sections.flatMap((s) => s.rows)
        .flatMap((r) => splitCatch(r.text.catch)).map(norm));
    const skip = [...(overrides.notRequiredPokemon ?? []), ...Object.keys(overrides.unlistedOk ?? {})].map((re) => new RegExp(re));
    return (graph.allPokemon ?? []).filter((p) => !listed.has(norm(p.name)) && !skip.some((re) => re.test(p.name)));
}

module.exports = { buildDiff, renderDiffMarkdown, renderGuideHtml, neverListed, nodeLabel };
