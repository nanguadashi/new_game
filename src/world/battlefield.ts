import { Mesh, Scene, TransformNode } from '@babylonjs/core';
import type { BattlefieldLayout } from './layout';
import type { BattlefieldTheme } from '../assets/themes';
import { createTerrainMesh } from './terrain';
import {
  buildBuildings,
  buildStrategicPointMarkers,
  buildTrees,
  buildVehicles,
} from '../assets/propBuilders';

/**
 * 单个战场：共享布局 + 主题渲染。
 * 所有内容挂在同一个根节点下，整体切换可见性。
 */
export class Battlefield {
  readonly theme: BattlefieldTheme;
  readonly layout: BattlefieldLayout;
  readonly root: TransformNode;
  /** 可阻挡子弹的物件 mesh（建筑墙体/屋顶、载具、据点标记；不含地形与树木） */
  readonly blockers: Mesh[] = [];

  constructor(scene: Scene, layout: BattlefieldLayout, theme: BattlefieldTheme) {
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

    const groups = [
      ...buildBuildings(scene, layout, theme),
      ...buildVehicles(scene, layout, theme),
      ...buildStrategicPointMarkers(scene, layout, theme),
    ];
    for (const mesh of groups) {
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
