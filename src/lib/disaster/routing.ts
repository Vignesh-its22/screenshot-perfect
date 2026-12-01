/** Shortest-path routing over the known road network. Blocked segments are never used. */
import { haversineM } from "./geo";
import type { LatLon, RoadNetwork, RoadNode } from "./types";

export interface Route {
  nodeIds: string[];
  path: LatLon[];
  edgeNames: string[];
  distanceM: number;
}

export function nearestNode(network: RoadNetwork, point: LatLon): RoadNode | null {
  let best: RoadNode | null = null;
  let bestD = Infinity;
  for (const n of network.nodes) {
    const d = haversineM(n, point);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** Dijkstra over open segments. Returns null when no road data or no open route exists. */
export function findRoute(network: RoadNetwork, from: LatLon, to: LatLon): Route | null {
  const start = nearestNode(network, from);
  const goal = nearestNode(network, to);
  if (!start || !goal) return null;
  const nodes = new Map(network.nodes.map((n) => [n.id, n]));
  const adjacency = new Map<string, Array<{ to: string; cost: number; name: string }>>();
  for (const e of network.edges) {
    if (e.status !== "open") continue;
    const a = nodes.get(e.from);
    const b = nodes.get(e.to);
    if (!a || !b) continue;
    const cost = haversineM(a, b);
    adjacency.set(e.from, [...(adjacency.get(e.from) ?? []), { to: e.to, cost, name: e.name }]);
    adjacency.set(e.to, [...(adjacency.get(e.to) ?? []), { to: e.from, cost, name: e.name }]);
  }
  const dist = new Map<string, number>([[start.id, 0]]);
  const prev = new Map<string, { id: string; name: string }>();
  const open = new Set<string>([start.id]);
  const done = new Set<string>();
  while (open.size > 0) {
    let current: string | null = null;
    let currentD = Infinity;
    for (const id of open) {
      const d = dist.get(id) ?? Infinity;
      if (d < currentD) {
        currentD = d;
        current = id;
      }
    }
    if (current === null) break;
    if (current === goal.id) break;
    open.delete(current);
    done.add(current);
    for (const edge of adjacency.get(current) ?? []) {
      if (done.has(edge.to)) continue;
      const next = currentD + edge.cost;
      if (next < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, next);
        prev.set(edge.to, { id: current, name: edge.name });
        open.add(edge.to);
      }
    }
  }
  const total = dist.get(goal.id);
  if (total === undefined) return null;
  const nodeIds: string[] = [goal.id];
  const edgeNames: string[] = [];
  let cursor = goal.id;
  while (cursor !== start.id) {
    const p = prev.get(cursor);
    if (!p) return null;
    nodeIds.unshift(p.id);
    if (edgeNames[0] !== p.name) edgeNames.unshift(p.name);
    cursor = p.id;
  }
  const path = nodeIds.flatMap((id) => {
    const n = nodes.get(id);
    return n ? [{ lat: n.lat, lon: n.lon }] : [];
  });
  return { nodeIds, path, edgeNames, distanceM: total };
}
