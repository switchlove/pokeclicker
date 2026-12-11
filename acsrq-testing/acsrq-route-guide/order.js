// Turns the extracted graph into the ACSRQ step order. Pure Node, no game needed.
//
// Rules modelled (acsrq.app/rules.html + acsrq-movement.js):
// - An area can be done once its requirement expression is satisfied by finished areas.
// - Pick whatever unlocked earliest. Ties: towns, then battles, then Achievement List order
//   (routes by map order, then gyms, then dungeons), then the current guide's order, then name.
// - regionClear:r (DockRequirement / MapHelper.isRegionCleared, roamer catches) is reached once
//   nothing else can be done. If areas of this region wait on it, a Roamers stop is emitted first.
// - Underground / Breeding / Roamers rows come last, when the region has no areas left.
// - regionStart:r needs regionClear:r-1 and the champion of r-1. Every node in region r >= 1
//   needs regionStart:r. The next region only opens once nothing is left to do in this one, so
//   anything unlocked at the end of a region (roamer-gated battles) stays in that region.
// - { goal } requirements (gems, type counts, ...) have no area: satisfied, listed separately.
// - Areas that can only wait on an excluded area (dev-only, event-only) are excluded too.
// - If progress stops while some areas wait on each other (a requirement cycle), one cycle
//   member is forced and reported. The member the current guide lists first is chosen, so the
//   generated order follows how players actually get past it.

const KIND_PRIORITY = { town: 0, battle: 1, route: 2, gym: 3, dungeon: 4 };
const END_OF_REGION = ['Underground', 'Breeding', 'Roamers'];
const isPseudo = (id) => /^region(Clear|Start):/.test(id);

// Returns { ok, unresolved: [labels], goals: [labels] } for an expression against a "done" predicate.
function evaluate(expr, isDone) {
    const none = { unresolved: [], goals: [] };
    if (!expr) return { ok: true, ...none };
    if (expr.node) return { ok: isDone(expr.node), ...none };
    if (expr.unresolved) return { ok: true, unresolved: [expr.unresolved], goals: [] };
    if (expr.goal) return { ok: true, unresolved: [], goals: [expr.goal] };
    if (expr.exclude) return { ok: false, ...none };
    if (expr.all) {
        const results = expr.all.map((e) => evaluate(e, isDone));
        return {
            ok: results.every((r) => r.ok),
            unresolved: results.flatMap((r) => r.unresolved),
            goals: results.flatMap((r) => r.goals),
        };
    }
    if (expr.any) {
        const hit = expr.any.map((e) => evaluate(e, isDone)).find((r) => r.ok);
        return hit ?? { ok: false, ...none };
    }
    throw new Error(`Unknown expression ${JSON.stringify(expr)}`);
}

// Node ids that still have to be done for the expression to pass. For an unsatisfied any-of,
// the alternative with the fewest missing nodes is reported.
function missingNodes(expr, isDone) {
    if (!expr || expr.unresolved || expr.goal || expr.exclude) return [];
    if (expr.node) return isDone(expr.node) ? [] : [expr.node];
    if (expr.all) return [...new Set(expr.all.flatMap((e) => missingNodes(e, isDone)))];
    if (expr.any) {
        if (evaluate(expr, isDone).ok) return [];
        return expr.any.map((e) => missingNodes(e, isDone)).sort((a, b) => a.length - b.length)[0] ?? [];
    }
    return [];
}

// Every node id an expression mentions (for reporting).
function referencedNodes(expr, out = new Set()) {
    if (!expr) return out;
    if (expr.node) out.add(expr.node);
    for (const e of expr.all ?? expr.any ?? []) referencedNodes(e, out);
    return out;
}

// Being at a node satisfies requirements that point back at it (e.g. Konikoni City Gym needs
// the quest step "defeat Konikoni City Gym", or a quest NPC who stands in that same town).
function stripSelf(expr, id) {
    if (!expr) return null;
    if (expr.node) return expr.node === id ? null : expr;
    if (expr.all) {
        const parts = expr.all.map((e) => stripSelf(e, id)).filter(Boolean);
        return parts.length ? { all: parts } : null;
    }
    if (expr.any) {
        const parts = expr.any.map((e) => stripSelf(e, id));
        return parts.some((p) => !p) ? null : { any: parts };
    }
    return expr;
}

function findExclude(expr) {
    if (!expr) return null;
    if (expr.exclude) return expr.exclude;
    for (const e of expr.all ?? []) {
        const r = findExclude(e);
        if (r) return r;
    }
    return null;
}

// Areas not in the guide go after those that are; NaN (neither is) falls through to the name.
function compareCandidates(a, b, guideIndex = new Map()) {
    return a.unlockedAt - b.unlockedAt
        || KIND_PRIORITY[a.node.kind] - KIND_PRIORITY[b.node.kind]
        || (a.node.region ?? 99) - (b.node.region ?? 99)
        || a.node.achIndex - b.node.achIndex
        || (guideIndex.get(a.node.id) ?? Infinity) - (guideIndex.get(b.node.id) ?? Infinity)
        || a.node.name.localeCompare(b.node.name);
}

// overrides: { requires: { nodeId: [nodeId, ...] } } for gates the code can't see
// (key items, quest lines started by NPCs).
// guideIndex: Map nodeId -> position in the current guide, used to pick which member of a
// requirement cycle to force and to break ties before falling back to the name.
function buildOrder(graph, { overrides = {}, guideIndex = new Map() } = {}) {
    const byId = new Map();
    const excluded = [];
    for (const n of graph.nodes) {
        const reason = (overrides.optionalSubRegions ?? []).includes(n.subRegion) ? `optional subregion ${n.subRegion}` : findExclude(n.req);
        if (reason) {
            excluded.push({ id: n.id, reason });
            continue;
        }
        const extra = (overrides.requires?.[n.id] ?? []).map((id) => ({ node: id }));
        const parts = [n.region >= 1 ? { node: `regionStart:${n.region}` } : null, ...extra, stripSelf(n.req, n.id)].filter(Boolean);
        byId.set(n.id, { ...n, req: parts.length > 1 ? { all: parts } : parts[0] ?? null, overridden: extra.length > 0 });
    }

    // subRegionAfter: { "Orre": ["Sevii Islands 4567", ...] } - a subregion's areas wait while the
    // listed subregions still have areas left (they still go when nothing else is available).
    const after = overrides.subRegionAfter ?? {};
    const remaining = new Map();
    for (const n of byId.values()) remaining.set(n.subRegion, (remaining.get(n.subRegion) ?? 0) + 1);
    const deferred = (n) => (after[n.subRegion] ?? []).some((s) => remaining.get(s) > 0);

    const done = new Set();
    const isDone = (id) => done.has(id);
    const unlockedAt = new Map();
    const steps = [];
    const cycles = [];
    let section = 0; // progression region the player is in
    let step = 0;

    const emitManual = (name, extra = {}) => {
        steps.push({ id: null, kind: 'manual', name, region: section, section, unlockedAt: step, step, ...extra });
    };
    const emit = (n, at, extra = {}) => {
        done.add(n.id);
        if (remaining.has(n.subRegion)) remaining.set(n.subRegion, remaining.get(n.subRegion) - 1);
        steps.push({
            id: n.id,
            kind: n.kind,
            name: n.name,
            region: n.region ?? section,
            section,
            unlockedAt: at,
            step: step++,
            ...(({ unresolved, goals }) => ({ unresolved, goals }))(evaluate(n.req, isDone)),
            overridden: n.overridden || undefined,
            ...extra,
        });
    };

    // Does this locked node only wait on other locked nodes (never on a region gate)?
    const waitsOnRegion = (id, seen = new Set()) => {
        if (isPseudo(id)) return !done.has(id);
        if (seen.has(id) || done.has(id)) return false;
        seen.add(id);
        const n = byId.get(id);
        if (!n) return false;
        return missingNodes(n.req, isDone).some((m) => waitsOnRegion(m, seen));
    };
    const reaches = (from, target, seen = new Set()) => {
        if (seen.has(from) || isPseudo(from) || done.has(from)) return false;
        seen.add(from);
        const n = byId.get(from);
        return !!n && missingNodes(n.req, isDone).some((m) => m === target || reaches(m, target, seen));
    };

    while (true) {
        for (const [id, n] of byId) {
            if (done.has(id) || unlockedAt.has(id)) continue;
            if (evaluate(n.req, isDone).ok) unlockedAt.set(id, step);
        }

        const candidates = [...unlockedAt.keys()].filter((id) => !done.has(id))
            .map((id) => ({ node: byId.get(id), unlockedAt: unlockedAt.get(id) }));
        if (candidates.length) {
            candidates.sort((a, b) => deferred(a.node) - deferred(b.node) || compareCandidates(a, b, guideIndex));
            emit(candidates[0].node, candidates[0].unlockedAt);
            continue;
        }

        // Nothing left here: the next region opens once this one is cleared and its champion beaten
        const next = section + 1;
        const champ = graph.regions[section]?.champion;
        if (graph.regions[next] && done.has(`regionClear:${section}`) && (!champ || done.has(champ))) {
            END_OF_REGION.forEach((name) => emitManual(name));
            done.add(`regionStart:${next}`);
            section = next;
            continue;
        }

        // Stuck. First look for areas in reached regions that wait only on each other.
        const deadlocked = [...byId.values()].filter((n) => !done.has(n.id) && (n.region ?? section) <= section
            && !waitsOnRegion(n.id));
        const inCycle = deadlocked.filter((n) => reaches(n.id, n.id));
        if (inCycle.length) {
            inCycle.sort((a, b) => (guideIndex.get(a.id) ?? Infinity) - (guideIndex.get(b.id) ?? Infinity)
                || compareCandidates({ node: a, unlockedAt: 0 }, { node: b, unlockedAt: 0 }, guideIndex));
            const forced = inCycle[0];
            const missing = missingNodes(forced.req, isDone);
            cycles.push({ forced: forced.id, missing, members: inCycle.map((n) => n.id), step });
            emit(forced, step, { forced: missing });
            continue;
        }

        // Otherwise only roamer-gated areas can be left in the current region
        if (!done.has(`regionClear:${section}`)) {
            done.add(`regionClear:${section}`);
            if ([...byId.values()].some((n) => !done.has(n.id) && evaluate(n.req, isDone).ok)) emitManual('Roamers', { stop: true });
            continue;
        }
        END_OF_REGION.forEach((name) => emitManual(name));
        break;
    }

    // Areas stuck only behind an excluded area are left out for that reason, not "never reachable"
    const excludedWhy = new Map(excluded.map((e) => [e.id, e.reason]));
    let stuck = [...byId.values()].filter((n) => !done.has(n.id))
        .map((n) => ({ id: n.id, missing: missingNodes(n.req, isDone) }));
    for (let changed = true; changed;) {
        changed = false;
        stuck = stuck.filter((b) => {
            const via = b.missing.find((m) => excludedWhy.has(m));
            if (!via) return true;
            const reason = `needs ${via.replace(/^\w+:/, '')} (${excludedWhy.get(via).replace(/^needs .*\((.*)\)$/, '$1')})`;
            excluded.push({ id: b.id, reason });
            excludedWhy.set(b.id, reason);
            changed = true;
            return false;
        });
    }
    const blocked = stuck;

    // Final requirement per node (region gate + overrides + self-references removed)
    const reqs = Object.fromEntries([...byId].map(([id, n]) => [id, n.req]));
    return { steps, blocked, excluded, cycles, reqs };
}

module.exports = { buildOrder, evaluate, missingNodes, referencedNodes, stripSelf, isPseudo, END_OF_REGION };
