// node --test   (no game needed)
const test = require('node:test');
const assert = require('node:assert');
const { buildOrder } = require('./order');

const regions = (n) => Array.from({ length: n }, (_, region) => ({ region, key: `r${region}`, name: `R${region}`, champion: null }));
const node = (id, kind, req = null, extra = {}) => ({ id, kind, name: id, region: 0, achIndex: 0, req, ...extra });
const ids = (order) => order.steps.filter((s) => s.id).map((s) => s.id);

test('earliest unlock first; same step: town, battle, then Achievement List order', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('town:A', 'town'),
            node('route:0:2', 'route', { node: 'town:A' }, { achIndex: 2 }),
            node('route:0:1', 'route', { node: 'town:A' }, { achIndex: 1 }),
            node('battle:B', 'battle', { node: 'town:A' }),
            node('town:C', 'town', { node: 'town:A' }),
            node('dungeon:D', 'dungeon', { node: 'route:0:2' }),
        ],
    };
    assert.deepStrictEqual(ids(buildOrder(graph)), ['town:A', 'town:C', 'battle:B', 'route:0:1', 'route:0:2', 'dungeon:D']);
});

test('any-of is satisfied by one alternative', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('town:A', 'town'),
            node('town:Never', 'town', { node: 'town:Missing' }),
            node('gym:G', 'gym', { any: [{ node: 'town:Never' }, { node: 'town:A' }] }),
        ],
    };
    const order = buildOrder(graph);
    assert.deepStrictEqual(ids(order), ['town:A', 'gym:G']);
    assert.deepStrictEqual(order.blocked.map((b) => b.id), ['town:Never']);
});

test('next region needs the region cleared and its champion; end-of-region rows are emitted', () => {
    const graph = {
        regions: [{ ...regions(2)[0], champion: 'gym:Champ' }, regions(2)[1]],
        nodes: [
            node('town:Start0', 'town'),
            node('gym:Champ', 'gym', { node: 'town:Start0' }),
            node('route:0:9', 'route', { node: 'town:Start0' }, { achIndex: 9 }),
            node('town:Start1', 'town', null, { region: 1 }),
            // DockRequirement: previous region cleared
            node('route:1:1', 'route', { node: 'regionClear:0' }, { region: 1 }),
        ],
    };
    const order = buildOrder(graph);
    const names = order.steps.map((s) => s.id ?? s.name);
    assert.deepStrictEqual(names, ['town:Start0', 'route:0:9', 'gym:Champ', 'Underground', 'Breeding', 'Roamers',
        'town:Start1', 'route:1:1', 'Underground', 'Breeding', 'Roamers']);
    assert.strictEqual(order.steps.find((s) => s.id === 'town:Start1').section, 1);
});

test('a requirement on the node itself is ignored', () => {
    const graph = { regions: regions(1), nodes: [node('gym:G', 'gym', { all: [{ node: 'gym:G' }] })] };
    assert.deepStrictEqual(ids(buildOrder(graph)), ['gym:G']);
});

test('a requirement cycle is forced at the member the guide lists first, and reported', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('town:A', 'town'),
            node('route:0:26', 'route', { all: [{ node: 'town:A' }, { node: 'dungeon:Hill' }] }),
            node('dungeon:Hill', 'dungeon', { all: [{ node: 'town:A' }, { node: 'route:0:26' }] }),
        ],
    };
    const order = buildOrder(graph, { guideIndex: new Map([['dungeon:Hill', 5], ['route:0:26', 6]]) });
    assert.deepStrictEqual(ids(order), ['town:A', 'dungeon:Hill', 'route:0:26']);
    assert.strictEqual(order.cycles.length, 1);
    assert.strictEqual(order.cycles[0].forced, 'dungeon:Hill');
    assert.deepStrictEqual(order.steps.find((s) => s.id === 'dungeon:Hill').forced, ['route:0:26']);
});

test('unresolved requirements pass but are reported; overrides add edges; optional subregions drop out', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('gym:F', 'gym'),
            node('town:Safari', 'town', { unresolved: 'Obtain the Safari Ticket' }),
            node('route:0:50', 'route', null, { subRegion: 'Magikarp Jump' }),
        ],
    };
    const order = buildOrder(graph, { overrides: { requires: { 'town:Safari': ['gym:F'] }, optionalSubRegions: ['Magikarp Jump'] } });
    assert.deepStrictEqual(ids(order), ['gym:F', 'town:Safari']);
    assert.deepStrictEqual(order.steps[1].unresolved, ['Obtain the Safari Ticket']);
    assert.deepStrictEqual(order.excluded, [{ id: 'route:0:50', reason: 'optional subregion Magikarp Jump' }]);
});

test('event-only areas are excluded', () => {
    const graph = { regions: regions(1), nodes: [node('battle:Santa', 'battle', { all: [{ exclude: 'event: Merry Christmas!' }] })] };
    const order = buildOrder(graph);
    assert.deepStrictEqual(ids(order), []);
    assert.deepStrictEqual(order.excluded, [{ id: 'battle:Santa', reason: 'event: Merry Christmas!' }]);
});

test('goals pass and are listed separately from unresolved requirements', () => {
    const graph = { regions: regions(1), nodes: [node('battle:Hoopa', 'battle', { all: [{ goal: 'Catch 100 Hoopa' }, { unresolved: 'CustomRequirement' }] })] };
    const step = buildOrder(graph).steps[0];
    assert.deepStrictEqual(step.goals, ['Catch 100 Hoopa']);
    assert.deepStrictEqual(step.unresolved, ['CustomRequirement']);
});

test('areas unlocked by the end of a region (roamers) stay in that region', () => {
    const graph = {
        regions: [{ ...regions(2)[0], champion: 'gym:Champ' }, regions(2)[1]],
        nodes: [
            node('gym:Champ', 'gym'),
            node('battle:Kimono Girls', 'battle', { node: 'regionClear:0' }),
            node('town:Start1', 'town', null, { region: 1 }),
        ],
    };
    const order = buildOrder(graph);
    assert.deepStrictEqual(order.steps.map((s) => s.id ?? s.name),
        ['gym:Champ', 'Roamers', 'battle:Kimono Girls', 'Underground', 'Breeding', 'Roamers', 'town:Start1', 'Underground', 'Breeding', 'Roamers']);
    assert.deepStrictEqual(order.steps.filter((s) => s.stop).map((s) => s.step), [1]);
    assert.strictEqual(order.steps.find((s) => s.id === 'battle:Kimono Girls').section, 0);
});

test('areas that can only wait on an excluded area are excluded too', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('battle:Mina', 'battle', { exclude: 'development only' }),
            node('battle:Ilima', 'battle', { node: 'battle:Mina' }),
            node('battle:Mallow', 'battle', { node: 'battle:Ilima' }),
        ],
    };
    const order = buildOrder(graph);
    assert.deepStrictEqual(order.blocked, []);
    assert.deepStrictEqual(order.excluded, [
        { id: 'battle:Mina', reason: 'development only' },
        { id: 'battle:Ilima', reason: 'needs Mina (development only)' },
        { id: 'battle:Mallow', reason: 'needs Ilima (development only)' },
    ]);
});

test('subRegionAfter: a subregion waits while the listed one has areas left, and still goes when nothing else can', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('town:Hub', 'town'),
            node('town:Orre1', 'town', { node: 'town:Hub' }, { subRegion: 'Orre', achIndex: 1 }),
            node('town:Sevii1', 'town', { node: 'town:Hub' }, { subRegion: 'Sevii', achIndex: 2 }),
            node('town:Sevii2', 'town', { node: 'town:Sevii1' }, { subRegion: 'Sevii', achIndex: 3 }),
            node('town:Orre2', 'town', { node: 'town:Orre1' }, { subRegion: 'Orre', achIndex: 4 }),
            // never reachable: keeps Sevii "unfinished" for good
            node('town:Sevii3', 'town', { node: 'town:Missing' }, { subRegion: 'Sevii', achIndex: 5 }),
        ],
    };
    assert.deepStrictEqual(ids(buildOrder(graph)), ['town:Hub', 'town:Orre1', 'town:Sevii1', 'town:Orre2', 'town:Sevii2']);
    const order = buildOrder(graph, { overrides: { subRegionAfter: { Orre: ['Sevii'] } } });
    assert.deepStrictEqual(ids(order), ['town:Hub', 'town:Sevii1', 'town:Sevii2', 'town:Orre1', 'town:Orre2']);
});

test('a full tie keeps the current guide order before falling back to the name; unlisted areas go last', () => {
    const graph = {
        regions: regions(1),
        nodes: [
            node('town:Hub', 'town'),
            node('gym:Avery', 'gym', { node: 'town:Hub' }),
            node('gym:Klara', 'gym', { node: 'town:Hub' }),
            node('gym:Aaa', 'gym', { node: 'town:Hub' }),
        ],
    };
    assert.deepStrictEqual(ids(buildOrder(graph)), ['town:Hub', 'gym:Aaa', 'gym:Avery', 'gym:Klara']);
    const order = buildOrder(graph, { guideIndex: new Map([['gym:Klara', 3], ['gym:Avery', 4]]) });
    assert.deepStrictEqual(ids(order), ['town:Hub', 'gym:Klara', 'gym:Avery', 'gym:Aaa']);
});
