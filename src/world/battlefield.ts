import { Mesh, Scene, TransformNode } from '@babylonjs/core';
import type { BattlefieldLayout } from './layout';
import type { BattlefieldTheme } from '../assets/themes';
import type { WorldCollision } from './collision';
import { createTerrainMesh } from './terrain';
import { buildBuildings, buildStrategicPointMarkers, buildTrees } from '../assets/propBuilders';
import { Vehicle } from '../vehicle/vehicle';

/**
 * 单个战场：共享布局 + 主题渲染。
 * 所有内容挂在同一个根节点下，整体切换可见性。
 * 载具为独立实体（可驾驶），未驾驶时保持原位 → 两战场载具状态各自独立。
 */
export class Battlefield {
  readonly theme: BattlefieldTheme;
  readonly layout: BattlefieldLayout;
  readonly root: TransformNode;
  /** 可阻挡子弹的物件 mesh（建筑墙体/屋顶、载具、据点标记；不含地形与树木） */
  readonly blockers: Mesh[] = [];
  /** 本战场载具（10 辆，状态独立保存） */
  readonly vehicles: Vehicle[] = [];

  constructor(scene: Scene, layout: BattlefieldLayout, theme: BattlefieldTheme, collision: WorldCollision) {
    this.theme = theme;
    this.layout = layout;
    this.root = new TransformNode(`battlefield_${theme.id}`, scene);

    // 地形单独挂载（不参与子弹阻挡，避免 4 万顶点网格射线检测）
    const terrain = createTerrainMesh(scene, theme);
    terrain.parent = this.root;

    // 树木为 4000 实例的薄实例网格，逐发射线检测代价高 → 仅挂载、不阻挡子弹
    for (const tree of buildTrees(scene, layout, theme)) {
      tree.parent = this.root;
    }

    for (const mesh of buildBuildings(scene, layout, theme)) {
      mesh.parent = this.root;
      this.blockers.push(mesh);
    }

    // 载具：每个布局点位一辆可驾驶载具
    for (const spot of layout.vehicles) {
      const vehicle = new Vehicle(scene, theme, spot.x, spot.z, spot.rotationY, collision);
      vehicle.root.parent = this.root;
      this.vehicles.push(vehicle);
      this.blockers.push(...vehicle.meshes);
    }

    for (const mesh of buildStrategicPointMarkers(scene, layout, theme)) {
      mesh.parent = this.root;
      this.blockers.push(mesh);
    }
  }

  setVisible(visible: boolean): void {
    this.root.setEnabled(visible);
  }

  dispose(): void {
    this.root.dispose(false, false);
  }
}
