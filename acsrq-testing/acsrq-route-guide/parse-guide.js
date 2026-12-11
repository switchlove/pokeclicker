// Parses the published route-guide.html (a saved copy) into rows, and matches each row's
// Area to a graph node id.

const COLUMNS = ['area', 'keyItems', 'shopItems', 'itemsNeeded', 'catch', 'moreInfo'];
// Each region's table has its own header ("Key Items" is Kanto-only, Alola/Galar say "Items Unlocked")
const HEADER_KEYS = {
    area: 'area', keyitems: 'keyItems', shopitems: 'shopItems', itemsunlocked: 'shopItems',
    itemsneeded: 'itemsNeeded', catch: 'catch', moreinfo: 'moreInfo',
};

const decode = (s) => s
    .replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#8217;/g, '\'').replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
const text = (html) => decode(html.replace(/<br\s*\/?>/gi, ' / ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// Lowercase, no accents, alphanumerics only
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function parseGuide(html) {
    const sections = [];
    const sectionRe = /<section class="region-section[^"]*" id="region-(\w+)">([\s\S]*?)<\/section>/g;
    let m;
    while ((m = sectionRe.exec(html))) {
        const [whole, key, body] = m;
        const bodyStart = m.index + whole.indexOf(body);
        // Only the first table is the route guide; later tables (e.g. Furfrou costs) are copied through
        const tb = /<tbody>([\s\S]*?)<\/tbody>/.exec(body);
        const head = /<thead>([\s\S]*?)<\/thead>/.exec(body)[1];
        // Data columns in table order; the Region/Island column is the rowspan region-cell
        const columns = [...head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)]
            .map((h) => HEADER_KEYS[norm(text(h[1]))])
            .filter(Boolean);
        const tbodyStart = bodyStart + tb.index + '<tbody>'.length;
        const rows = [];
        let subRegion = null;
        let hasRegionCells = false;
        for (const tr of tb[1].split(/<tr[^>]*>/).slice(1)) {
            const cells = [...tr.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)];
            if (!cells.length) continue;
            if (/region-cell/.test(cells[0][1])) {
                subRegion = text(cells[0][2]);
                hasRegionCells = true;
                cells.shift();
            }
            const row = { section: key, subRegion, index: rows.length, html: {}, text: {} };
            COLUMNS.forEach((col) => {
                const i = columns.indexOf(col);
                row.html[col] = i >= 0 ? cells[i]?.[2].trim() ?? '' : '';
                row.text[col] = i >= 0 && cells[i] ? text(cells[i][2]) : '';
            });
            rows.push(row);
        }
        sections.push({ key, rows, columns, hasRegionCells, tbodyStart, tbodyEnd: tbodyStart + tb[1].length });
    }
    const version = (/Verified for:\s*v?([\d.]+)/.exec(html) ?? [])[1] ?? null;
    return { sections, version };
}

// Rows that are activities rather than areas in the unlock graph
const MANUAL = /^(farm|underground|breeding|roamers?|sevii roamers|day care|fossils|any route|any battle cafe|e4 rematch)$/i;

const battleNumber = (n) => (n.kind === 'battle' ? +(/\d+$/.exec(n.name) ?? [0])[0] : 0);

function makeMatcher(graph, aliases) {
    const regionByKey = Object.fromEntries(graph.regions.map((r) => [r.key, r.region]));
    const index = new Map(); // norm(name) -> [node]
    const addName = (name, n) => {
        const k = norm(name);
        if (!k) return;
        if (!index.has(k)) index.set(k, []);
        if (!index.get(k).includes(n)) index.get(k).push(n);
    };
    for (const n of graph.nodes) {
        addName(n.name, n);
        if (n.kind === 'route') {
            const short = n.name.replace(new RegExp(`^${graph.regions[n.region].name} `), '');
            addName(short, n);
            addName(`Route ${n.number}`, n);
        }
        if (n.kind === 'gym') {
            addName(`${n.name} Gym`, n);
            addName(`${n.name.replace(/\d+$/, '')} Gyms`, n);
        }
        if (n.kind === 'battle' && n.displayName) addName(n.displayName, n);
    }
    const battles = graph.nodes.filter((n) => n.kind === 'battle');
    const sequencePos = new Map();

    // Prefer the section's region, then any region
    const pick = (list, region) => {
        const inRegion = list.filter((n) => n.region === region);
        return inRegion.length ? inRegion : list;
    };

    return function match(row, used) {
        const area = row.text.area;
        const region = regionByKey[row.section];
        let alias = aliases[`${row.section}|${area}`] ?? aliases[area];
        // { "sequence": [...] } gives repeated rows with the same text one entry each, in order
        if (alias?.sequence) {
            const key = `${row.section}|${area}`;
            const i = sequencePos.get(key) ?? 0;
            sequencePos.set(key, i + 1);
            alias = alias.sequence[Math.min(i, alias.sequence.length - 1)];
        }
        if (alias === 'manual' || (!alias && MANUAL.test(area))) return { type: 'manual' };
        if (alias) return { type: 'node', ids: [].concat(alias) };

        // Bare route number ("22")
        if (/^\d+$/.test(area)) {
            const n = graph.nodes.find((x) => x.kind === 'route' && x.region === region && x.number === +area);
            if (n) return { type: 'node', ids: [n.id] };
        }
        // "Pewter City Gym", "Stow-on-Side Gyms"
        if (/ gyms?$/i.test(area)) {
            const list = index.get(norm(area));
            if (list) {
                const gyms = pick(list.filter((n) => n.kind === 'gym'), region);
                if (gyms.length) return { type: 'node', ids: gyms.map((n) => n.id) };
            }
        }
        // "E4" / "Kalos E4": the region's Elite Four and Champion
        if (/(^|\s)E4$/i.test(area)) {
            const gyms = graph.nodes.filter((n) => n.kind === 'gym' && n.elite && n.region === region);
            if (gyms.length) return { type: 'node', ids: gyms.map((n) => n.id) };
        }
        // Exact name
        // Exact name. Several battles share a display name ("Rival Blue"), so take the
        // lowest-numbered one not used yet.
        const exact = index.get(norm(area));
        if (exact) {
            const list = pick(exact, region).slice().sort((a, b) => battleNumber(a) - battleNumber(b));
            return { type: 'node', ids: [(list.find((n) => !used.has(n.id)) ?? list[0]).id] };
        }
        // Rival/trainer rows: "Rival Blue", "PkTr May (R103)", "Fight Mirages (Slumbering Weald)"
        const base = area
            .replace(/\(.*?\)/g, '')
            .replace(/^(rival|pktr|tsa?|fight)\s+/i, '')
            .trim();
        if (base) {
            const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( route)?( \\d+)?$`, 'i');
            const cands = battles.filter((b) => re.test(b.name) && !used.has(b.id));
            if (cands.length) {
                // Rival battles are numbered in story order, even when one happens in another region
                cands.sort((a, b) => battleNumber(a) - battleNumber(b));
                return { type: 'node', ids: [cands[0].id] };
            }
        }
        return { type: 'unmatched' };
    };
}

// Adds row.match = { type: 'node'|'revisit'|'manual'|'unmatched', ids }
function matchGuide(guide, graph, aliases) {
    const match = makeMatcher(graph, aliases);
    const used = new Set();
    for (const section of guide.sections) {
        for (const row of section.rows) {
            if (!row.text.area) {
                row.match = { type: 'manual' };
                continue;
            }
            const m = match(row, used);
            if (m.type === 'node') {
                const fresh = m.ids.filter((id) => !used.has(id));
                if (!fresh.length) {
                    row.match = { type: 'revisit', ids: m.ids };
                    continue;
                }
                fresh.forEach((id) => used.add(id));
                row.match = { type: 'node', ids: fresh };
            } else {
                row.match = m;
            }
        }
    }
    return guide;
}

module.exports = { parseGuide, matchGuide, norm, text };
