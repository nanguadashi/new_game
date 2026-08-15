import { Scene, TransformNode } from '@babylonjs/core';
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
  private readonly root: TransformNode;

  constructor(scene: Scene, layout: BattlefieldLayout, theme: BattlefieldTheme) {
    this.theme = theme;
    this.layout = layout;
    this.root = new TransformNode(`battlefield_${theme.id}`, scene);

    const groups = [
      createTerrainMesh(scene, theme),
      ...buildBuildings(scene, layout, theme),
      ...buildTrees(scene, layout, theme),
      ...buildVehicles(scene, layout, theme),
      ...buildStrategicPointMarkers(scene, layout, theme),
    ];
    for (const mesh of groups) {
      mesh.parent = this.root;
    }
  }

  setVisible(visible: boolean): void {
    this.root.setEnabled(visible);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}
