import { mulberry32 } from './noise';
import { WORLD_HALF } from './terrain';

/** 战略点（据点）：两战场位置一致 */
export interface StrategicPoint {
  name: string;
  x: number;
  z: number;
  radius: number;
}

/** 建筑点位（聚落内或散布） */
export interface BuildingSpot {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY: number;
  /** 聚落建筑 = true（更大更密集），野外交错小屋 = false */
  inSettlement: boolean;
}

/** 植被点位 */
export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
}

/** 载具停放点 */
export interface VehicleSpot {
  x: number;
  z: number;
  rotationY: number;
}

/**
 * 战场布局：地形结构、战略点、建筑、植被、载具分布。
 * 由单一种子确定性地生成，两个战场共用同一份实例，
 * 因此地形/战略点/载具分布/可交互元素数量天然一致。
 */
export interface BattlefieldLayout {
  seed: number;
  strategicPoints: StrategicPoint[];
  buildings: BuildingSpot[];
  trees: TreeSpot[];
  vehicles: VehicleSpot[];
}

const STRATEGIC_POINT_NAMES = ['A', 'B', 'C', 'D', 'E'];

/** 生成共享布局 */
export function generateLayout(seed = 42): BattlefieldLayout {
  const rng = mulberry32(seed);

  // 5 个战略点：围绕地图中心大致均匀分布（半径 2200~3400，角度均分 + 抖动）
  const strategicPoints: StrategicPoint[] = [];
  const count = STRATEGIC_POINT_NAMES.length;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    const radius = 2200 + rng() * 1200;
    strategicPoints.push({
      name: STRATEGIC_POINT_NAMES[i],
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      radius: 60,
    });
  }

  const dist2ToNearestPoint = (x: number, z: number): number => {
    let best = Infinity;
    for (const p of strategicPoints) {
      const dx = x - p.x;
      const dz = z - p.z;
      best = Math.min(best, dx * dx + dz * dz);
    }
    return best;
  };

  // 建筑：每个战略点周围聚落 12 栋 + 全图散布 160 栋小屋
  const buildings: BuildingSpot[] = [];
  for (const p of strategicPoints) {
    for (let i = 0; i < 12; i++) {
      const angle = rng() * Math.PI * 2;
      const r = 35 + rng() * 130;
      buildings.push({
        x: p.x + Math.cos(angle) * r,
        z: p.z + Math.sin(angle) * r,
        width: 8 + rng() * 8,
        depth: 8 + rng() * 8,
        height: 6 + rng() * 8,
        rotationY: rng() * Math.PI,
        inSettlement: true,
      });
    }
  }
  let scattered = 0;
  let guard = 0;
  while (scattered < 160 && guard < 5000) {
    guard++;
    const x = (rng() * 2 - 1) * (WORLD_HALF - 200);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 200);
    // 距战略点至少 300m，避免与聚落重叠
    if (dist2ToNearestPoint(x, z) < 300 * 300) {
      continue;
    }
    buildings.push({
      x,
      z,
      width: 5 + rng() * 5,
      depth: 5 + rng() * 5,
      height: 4 + rng() * 4,
      rotationY: rng() * Math.PI,
      inSettlement: false,
    });
    scattered++;
  }

  // 植被：全图 4000 棵，避开战略点核心区
  const trees: TreeSpot[] = [];
  guard = 0;
  while (trees.length < 4000 && guard < 30000) {
    guard++;
    const x = (rng() * 2 - 1) * (WORLD_HALF - 100);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 100);
    if (dist2ToNearestPoint(x, z) < 120 * 120) {
      continue;
    }
    trees.push({ x, z, scale: 0.7 + rng() * 0.9 });
  }

  // 载具：每个战略点 2 辆，停放在据点边缘
  const vehicles: VehicleSpot[] = [];
  for (const p of strategicPoints) {
    for (let i = 0; i < 2; i++) {
      const angle = rng() * Math.PI * 2;
      const r = 50 + rng() * 40;
      vehicles.push({
        x: p.x + Math.cos(angle) * r,
        z: p.z + Math.sin(angle) * r,
        rotationY: rng() * Math.PI * 2,
      });
    }
  }

  return { seed, strategicPoints, buildings, trees, vehicles };
}
