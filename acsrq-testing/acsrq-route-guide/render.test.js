// node --test   (no game needed)
const test = require('node:test');
const assert = require('node:assert');
const { parseGuide, matchGuide } = require('./parse-guide');
const { renderGuideHtml, neverListed } = require('./render');
const { prepareGuideRows } = require('./guide-rows');

const HEAD = '<thead><tr><th>Area</th><th>Key Items</th><th>Shop Items</th><th>Items Needed</th><th>Catch</th><th>More Info</th></tr></thead>';
const tr = (area, catchCell = 'N/A', moreInfo = '', itemsNeeded = '') => `<tr><td>${area}</td><td></td><td></td><td>${itemsNeeded}</td><td>${catchCell}</td><td>${moreInfo}</td></tr>`;
const section = (key, rows) => `<section class="region-section" id="region-${key}"><table>${HEAD}<tbody>\n${rows.join('\n')}\n</tbody></table></section>`;

// Kanto: a hand-kept Day Care row lists Lapras; Route 2 still names Squad Leader Squirtle and
// Route 3 a stale Houndour. Johto's Union Cave has Lapras in its pool.
const GUIDE = `<!DOCTYPE html><html><body><p>Verified for: v1</p>
${section('kanto', [
        tr('1', 'Pidgey'),
        tr('Day Care', 'Lapras, Starmie', '', 'Mystery Eggs, Water Stone'),
        tr('2', 'Rattata, Squad Leader Squirtle'),
        tr('3', 'Spearow, Houndour'),
        tr('Breeding', 'Venusaur'),
    ])}
${section('johto', [
        tr('Union Cave', 'Zubat, Lapras'),
        tr('Team Rockets Hideout', 'Koffing'),
        tr('Breeding', 'Pichu'),
    ])}
</body></html>`;

const node = (id, kind, name, region, pokemon, extra = {}) => ({ id, kind, name, region, achIndex: 0, req: null, pokemon, ...extra });
const GRAPH = {
    version: '9.9.9',
    regions: [{ region: 0, key: 'kanto', name: 'Kanto' }, { region: 1, key: 'johto', name: 'Johto' }],
    nodes: [
        node('route:0:1', 'route', 'Kanto Route 1', 0, ['Pidgey'], { number: 1 }),
        node('route:0:2', 'route', 'Kanto Route 2', 0, ['Rattata', 'Squad Leader Squirtle'], { number: 2 }),
        node('route:0:3', 'route', 'Kanto Route 3', 0, ['Spearow'], { number: 3, selfGated: ['Houndour'] }),
        node('dungeon:Union Cave', 'dungeon', 'Union Cave', 1, ['Zubat', 'Lapras']),
        node('dungeon:Team Rocket\'s Hideout', 'dungeon', 'Team Rocket\'s Hideout', 1, ['Koffing']),
    ],
    allPokemon: ['Pidgey', 'Lapras', 'Starmie', 'Rattata', 'Squad Leader Squirtle', 'Spearow', 'Houndour', 'Venusaur',
        'Zubat', 'Koffing', 'Pichu', 'Mega Venusaur', 'Magikarp Calico (Orange, White)', 'Mew']
        .map((name) => ({ name, region: 0 })),
};
const step = (id, section) => ({ id, section });
const manual = (name, section) => ({ id: null, kind: 'manual', name, section });
const ORDER = {
    steps: [
        step('route:0:1', 0), step('route:0:2', 0), step('route:0:3', 0), manual('Breeding', 0),
        step('dungeon:Union Cave', 1), step('dungeon:Team Rocket\'s Hideout', 1), manual('Breeding', 1),
    ],
};

const GUIDE_ROWS = {
    'kanto|Day Care': { after: 'route:0:2', remove: ['Starmie'], itemsNeeded: 'Mystery Eggs' },
    'dungeon:Team Rocket\'s Hideout': { add: ['Squad Leader Squirtle'], note: 'Black Glasses drop here.' },
    'kanto|Breeding': { add: ['Magikarp Calico (Orange, White)'] },
    'johto|Mega Evolution': { new: true, after: 'johto|Breeding', add: ['/^Mega /'], note: 'Mega Stones.' },
};

function render(html, config = {}) {
    const guide = matchGuide(parseGuide(html), GRAPH, {});
    const guideRows = prepareGuideRows(GRAPH, guide, config);
    return { html: renderGuideHtml(html, GRAPH, ORDER, guide, guideRows), guideRows };
}
// [section, Area, Items Needed, Catch, More Info] for every row of the output
function rowsOf(html) {
    return parseGuide(html).sections.flatMap((s) => s.rows.map((r) => [s.key, r.text.area, r.text.itemsNeeded, r.text.catch, r.text.moreInfo]));
}
const row = (html, sectionKey, area) => rowsOf(html).find((r) => r[0] === sectionKey && r[1] === area);

test('a Pokémon listed on an earlier hand-kept row is not asked for again in a later region', () => {
    const { html } = render(GUIDE);
    assert.strictEqual(row(html, 'johto', 'Union Cave')[3], 'Zubat');
});

test('an encounter that needs the Pokémon owned first drops a stale copy from the old row', () => {
    const { html } = render(GUIDE);
    assert.strictEqual(row(html, 'kanto', '3')[3], 'Spearow');
});

test('guideRows: add moves a Pokémon off every other row and appends the note once', () => {
    const { html } = render(GUIDE, GUIDE_ROWS);
    assert.strictEqual(row(html, 'kanto', '2')[3], 'Rattata');
    const hideout = row(html, 'johto', 'Team Rockets Hideout');
    assert.strictEqual(hideout[3], 'Koffing, Squad Leader Squirtle');
    assert.strictEqual(hideout[4], 'Black Glasses drop here.');
});

test('guideRows: after moves a hand-kept row; remove and itemsNeeded rewrite its cells', () => {
    const { html } = render(GUIDE, GUIDE_ROWS);
    assert.deepStrictEqual(rowsOf(html).filter((r) => r[0] === 'kanto').map((r) => r[1]), ['1', '2', 'Day Care', '3', 'Breeding']);
    const dayCare = row(html, 'kanto', 'Day Care');
    assert.strictEqual(dayCare[2], 'Mystery Eggs');
    assert.strictEqual(dayCare[3], 'Lapras');
});

test('guideRows: new adds a row after its anchor, with regex adds', () => {
    const { html } = render(GUIDE, GUIDE_ROWS);
    assert.deepStrictEqual(rowsOf(html).filter((r) => r[0] === 'johto').map((r) => r[1]), ['Union Cave', 'Team Rockets Hideout', 'Breeding', 'Mega Evolution']);
    assert.deepStrictEqual(row(html, 'johto', 'Mega Evolution').slice(3), ['Mega Venusaur', 'Mega Stones.']);
});

test('rendering a guide this tool wrote gives the same guide back', () => {
    const first = render(GUIDE, GUIDE_ROWS).html;
    const second = render(first, GUIDE_ROWS);
    assert.strictEqual(second.html, first);
    assert.deepStrictEqual(second.guideRows.problems, []);
    // A name with a comma inside its parentheses stays one Pokémon
    assert.match(row(first, 'kanto', 'Breeding')[3], /, Magikarp Calico \(Orange, White\)$/);
});

test('guideRows problems: unknown rows, unknown Pokémon and anchors are reported', () => {
    const { guideRows } = render(GUIDE, {
        'kanto|Nowhere': { add: ['Pidgey'] },
        'route:0:1': { add: ['Missingmon'] },
        'kanto|Day Care': { after: 'kanto|Nowhere' },
    });
    const keys = guideRows.problems.map((p) => `${p.key}: ${p.problem}`);
    assert.ok(keys.some((k) => k.startsWith('kanto|Nowhere') && /no such row/.test(k)), keys.join('\n'));
    assert.ok(keys.some((k) => /no Pokémon named "Missingmon"/.test(k)), keys.join('\n'));
    assert.ok(keys.some((k) => /after: kanto\|nowhere#1 not found/.test(k)), keys.join('\n'));
});

test('neverListed: Pokémon no Catch cell names, minus notRequiredPokemon and unlistedOk', () => {
    const { html } = render(GUIDE, GUIDE_ROWS);
    assert.deepStrictEqual(neverListed(html, GRAPH, {}).map((p) => p.name), ['Starmie', 'Houndour', 'Mew']);
    assert.deepStrictEqual(neverListed(html, GRAPH, { notRequiredPokemon: ['^Starmie'], unlistedOk: { '^Mew$': 'event' } }).map((p) => p.name), ['Houndour']);
});
