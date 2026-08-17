import type { BattlefieldLayout } from './layout';

/**
 * 静态物件碰撞（简化方案，无物理引擎）：
 * - 建筑：旋转包围盒（OBB），圆形角色通过「最近点钳制 + 推出」求解
 * - 树木：圆形障碍，用均匀网格加速查询（4000 棵全图遍历也无压力，网格更严谨）
 * - 载具为动态实体，自碰撞时只对建筑求解（见 Vehicle），玩家碰撞用 resolveCircle
 * 两战场共用布局 → 一份碰撞数据两战场通用，坐标天然一致。
 */

/** OBB 碰撞体（俯视 2D：半宽沿局部 X，半深沿局部 Z，绕 Y 旋转） */
export interface BoxObstacle {
  x: number;
  z: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
}

/** 圆形碰撞体 */
export interface CircleObstacle {
  x: number;
  z: number;
  r: number;
}

/** 树木网格单元边长（米）。远大于树半径+角色半径，查询覆盖完备 */
const TREE_CELL = 20;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class WorldCollision {
  /** 建筑（精确占地矩形） */
  readonly buildings: BoxObstacle[];

  private readonly treeCells = new Map<number, CircleObstacle[]>();

  constructor(layout: BattlefieldLayout) {
    this.buildings = layout.buildings.map((b) => ({
      x: b.x,
      z: b.z,
      hx: b.width / 2,
      hz: b.depth / 2,
      cos: Math.cos(b.rotationY),
      sin: Math.sin(b.rotationY),
    }));

    for (const t of layout.trees) {
      const obs: CircleObstacle = { x: t.x, z: t.z, r: 0.35 * t.scale };
      const key = Math.floor(t.x / TREE_CELL) * 65536 + Math.floor(t.z / TREE_CELL);
      let bucket = this.treeCells.get(key);
      if (!bucket) {
        bucket = [];
        this.treeCells.set(key, bucket);
      }
      bucket.push(obs);
    }
  }

  /**
   * 将圆形角色推出所有静态碰撞体（建筑 + 树木），就地修改 pos.x / pos.z。
   * radius 为角色半径（米）。仅处理水平面（XZ），垂直贴地由地形采样负责。
   */
  resolve(pos: { x: number; z: number }, radius: number): void {
    this.resolveBuildings(pos, radius);
    this.resolveTrees(pos, radius);
  }

  /** 仅对建筑求解（载具自碰撞用：载具不撞树、不与其它载具互撞） */
  resolveBuildings(pos: { x: number; z: number }, radius: number): void {
    for (const b of this.buildings) {
      this.resolveBox(pos, radius, b);
    }
  }

  /** 将角色推出动态圆形障碍（当前战场载具）。由 Game 每帧调用。 */
  resolveCircles(pos: { x: number; z: number }, radius: number, circles: readonly CircleObstacle[]): void {
    for (const c of circles) {
      this.resolveCircle(pos, radius, c);
    }
  }

  /** 圆形 vs 圆形：把 pos 推出 circle（公开，供载具阻挡玩家） */
  resolveCircle(pos: { x: number; z: number }, radius: number, c: CircleObstacle): void {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const r = radius + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r || d2 <= 1e-9) {
      return;
    }
    const d = Math.sqrt(d2);
    const push = (r - d) / d;
    pos.x += dx * push;
    pos.z += dz * push;
  }

  /** 只查角色所在格 + 周围 8 格（树半径 + 角色半径 < 1.6m ≪ 20m 网格） */
  private resolveTrees(pos: { x: number; z: number }, radius: number): void {
    const cx = Math.floor(pos.x / TREE_CELL);
    const cz = Math.floor(pos.z / TREE_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = this.treeCells.get((cx + ox) * 65536 + (cz + oz));
        if (!bucket) {
          continue;
        }
        for (const t of bucket) {
          this.resolveCircle(pos, radius, t);
        }
      }
    }
  }

  /** 圆形角色 vs OBB：旋转到局部系 → 最近点钳制 → 推出（含中心在盒内的情况） */
  private resolveBox(pos: { x: number; z: number }, radius: number, b: BoxObstacle): void {
    const dx = pos.x - b.x;
    const dz = pos.z - b.z;
    // 世界 → 局部（绕 Y 旋转 -yaw）
    const lx = dx * b.cos + dz * b.sin;
    const lz = -dx * b.sin + dz * b.cos;

    // 局部矩形上距角色中心最近的点
    const cx = clamp(lx, -b.hx, b.hx);
    const cz = clamp(lz, -b.hz, b.hz);
    const ox = lx - cx;
    const oz = lz - cz;
    const d2 = ox * ox + oz * oz;

    if (d2 >= radius * radius) {
      return; // 未接触
    }

    if (d2 > 1e-9) {
      // 中心在盒外：沿最近点方向推出到表面 + radius
      const d = Math.sqrt(d2);
      const push = radius - d;
      const px = (ox / d) * push;
      const pz = (oz / d) * push;
      // 局部 → 世界（绕 Y 旋转 +yaw）
      pos.x += px * b.cos - pz * b.sin;
      pos.z += px * b.sin + pz * b.cos;
    } else {
      // 中心在盒内：沿穿透最浅的面推出
      const penX = b.hx - Math.abs(lx) + radius;
      const penZ = b.hz - Math.abs(lz) + radius;
      if (penX < penZ) {
        const s = lx >= 0 ? 1 : -1;
        pos.x += s * penX * b.cos;
        pos.z += s * penX * b.sin;
      } else {
        const s = lz >= 0 ? 1 : -1;
        pos.x += -s * penZ * b.sin;
        pos.z += s * penZ * b.cos;
      }
    }
  }
}
