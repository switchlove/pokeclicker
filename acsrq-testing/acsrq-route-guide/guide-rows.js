// overrides.json guideRows: hand-kept changes to rows of the guide, for Pokémon the game data
// can't place (Safari items, wanderers, quest rewards, item evolutions, Mega Evolution, ...).
//
// Keys:
//   "town:Safari Zone"          the row of that area (a node id)
//   "kanto|Breeding"            a row of the old guide by its Area text, in that section
//   "alola|Pikachu Valley#2"    the nth row with that Area text in the section (default #1)
// Fields:
//   add          Pokémon names, or "/regex/" matched against every Pokémon in the game. A Pokémon
//                placed here is taken out of every other row, so a move sticks.
//   remove       Pokémon names to take out of this row
//   note         appended to More Info unless its text is already there (HTML allowed)
//   itemsNeeded  replaces the Items Needed cell
//   after        another key: moves a hand-kept row (or places a new one) right after that row
//   new          true: add the row if the section doesn't have it yet (its Area is the key's text)
//
// Running the generator on a guide it wrote itself changes nothing: rows, notes and Pokémon are
// only added when they aren't there yet.

const { norm, text } = require('./parse-guide');

const parseKey = (key) => {
    const m = /^([^|:]+)\|(.+?)(?:#(\d+))?$/.exec(key);
    return m ? { section: m[1], label: m[2].trim(), nth: +(m[3] ?? 1) } : null;
};
const rowKey = (section, area, nth) => `${section}|${norm(area)}#${nth}`;

// Gives every old guide row its key (r.key); returns the set of keys.
function keyRows(guide) {
    const keys = new Set();
    for (const section of guide.sections) {
        const count = new Map();
        for (const r of section.rows) {
            const nth = (count.get(norm(r.text.area)) ?? 0) + 1;
            count.set(norm(r.text.area), nth);
            r.key = rowKey(section.key, r.text.area, nth);
            keys.add(r.key);
        }
    }
    return keys;
}

function prepareGuideRows(graph, guide, config = {}) {
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    const allNames = (graph.allPokemon ?? []).map((p) => p.name);
    const byNorm = new Map(allNames.map((n) => [norm(n), n]));
    const oldKeys = keyRows(guide);
    const sectionKeys = new Set(guide.sections.map((s) => s.key));
    const problems = [];
    const problem = (key, msg) => problems.push({ key, problem: msg });

    const canon = (key) => {
        if (nodeIds.has(key)) return key;
        const p = parseKey(key);
        return p ? rowKey(p.section, p.label, p.nth) : null;
    };
    const names = (key, field, list) => (list ?? []).flatMap((entry) => {
        const re = /^\/(.+)\/([a-z]*)$/.exec(entry);
        if (re) {
            const rx = new RegExp(re[1], re[2]);
            const hit = allNames.filter((n) => rx.test(n));
            if (!hit.length) problem(key, `${field}: ${entry} matches no Pokémon`);
            return hit;
        }
        const name = byNorm.get(norm(entry));
        if (!name && allNames.length) problem(key, `${field}: no Pokémon named "${entry}"`);
        return [name ?? entry];
    });

    const entries = new Map(); // canonical key -> spec
    const pinned = new Map(); // norm(name) -> canonical key of the row it was placed on
    for (const [key, cfg] of Object.entries(config)) {
        if (key.startsWith('_')) continue;
        const k = canon(key);
        const isNode = nodeIds.has(key);
        const parts = parseKey(key);
        if (!k) {
            problem(key, 'not a node id or "section|Area"');
            continue;
        }
        if (!isNode && !sectionKeys.has(parts.section)) {
            problem(key, `no section "${parts.section}"`);
            continue;
        }
        if (!isNode && !oldKeys.has(k) && !cfg.new) {
            problem(key, 'no such row in the guide (set "new": true to add it)');
            continue;
        }
        const spec = {
            key: k,
            isNode,
            section: parts?.section ?? null,
            label: parts?.label ?? null,
            declaredNew: !!cfg.new && !isNode,
            isNew: !!cfg.new && !isNode && !oldKeys.has(k),
            add: names(key, 'add', cfg.add),
            remove: new Set(names(key, 'remove', cfg.remove).map(norm)),
            note: cfg.note ?? null,
            itemsNeeded: cfg.itemsNeeded ?? null,
            after: cfg.after ? canon(cfg.after) : null,
            used: false,
        };
        if (cfg.after && !spec.after) problem(key, `after: "${cfg.after}" is not a node id or "section|Area"`);
        if (spec.after && isNode) {
            problem(key, '"after" only moves hand-kept or new rows');
            spec.after = null;
        }
        for (const p of spec.add) {
            const n = norm(p);
            if (pinned.has(n) && pinned.get(n) !== k) problem(key, `${p} is also placed on ${pinned.get(n)}`);
            pinned.set(n, k);
        }
        entries.set(k, spec);
    }
    for (const spec of entries.values()) {
        const a = spec.after;
        if (a && !nodeIds.has(a) && !oldKeys.has(a) && !entries.get(a)?.isNew) problem(spec.key, `after: ${a} not found`);
    }

    // The specs that apply to a row known by these keys (node ids and/or its row key)
    const specsFor = (keys) => keys.map((k) => entries.get(k)).filter(Boolean);
    // Catch list for a row: Pokémon placed elsewhere go, this row's adds come in
    const shapeCatch = (list, keys) => {
        const specs = specsFor(keys);
        const mine = (p) => {
            const at = pinned.get(norm(p));
            return !at || keys.includes(at);
        };
        const out = new Map();
        for (const p of list) {
            if (mine(p) && !specs.some((s) => s.remove.has(norm(p)))) out.set(norm(p), p);
        }
        for (const s of specs) {
            s.used = true;
            for (const p of s.add) if (!out.has(norm(p))) out.set(norm(p), p);
        }
        return [...out.values()];
    };
    const withNote = (html, keys) => specsFor(keys).reduce((h, s) => {
        if (!s.note || norm(text(h)).includes(norm(text(s.note)))) return h;
        return `${h}${h ? '<br>' : ''}${s.note}`;
    }, html ?? '');
    const itemsNeeded = (html, keys) => specsFor(keys).reduce((h, s) => s.itemsNeeded ?? h, html ?? '');

    return {
        entries,
        pinned,
        problems,
        // Areas that need a row because a guideRows entry names them
        nodeIds: [...entries.values()].filter((s) => s.isNode).map((s) => s.key),
        // Old rows a guideRows entry adds (they don't match an area on purpose)
        declaredNewKeys: new Set([...entries.values()].filter((s) => s.declaredNew).map((s) => s.key)),
        newRows: [...entries.values()].filter((s) => s.isNew),
        afterOf: (key) => entries.get(key)?.after ?? null,
        shapeCatch,
        withNote,
        itemsNeeded,
        // Entries that never reached a row (an area left out of the order, ...)
        unused: () => [...entries.values()].filter((s) => !s.used),
    };
}

module.exports = { prepareGuideRows, keyRows, parseKey };
