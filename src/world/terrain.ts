import { Mesh, MeshBuilder, Scene, StandardMaterial, VertexBuffer } from '@babylonjs/core';
import { Color3 } from '@babylonjs/core';
import { fbm2D } from './noise';
import type { BattlefieldTheme } from '../assets/themes';

/** 战场边长（米）：10km × 10km */
export const WORLD_SIZE = 10000;
export const WORLD_HALF = WORLD_SIZE / 2;

/** 地形整体高度种子（两战场共用，保证地形结构一致） */
const TERRAIN_SEED = 20260815;

/**
 * 任意坐标处的地形高度（米）。纯函数，两战场共享。
 * 大尺度缓丘 + 中尺度起伏，适合载具通行的开阔战场。
 */
export function heightAt(x: number, z: number): number {
  const broad = fbm2D(x, z, TERRAIN_SEED, 3, 2600, 2, 0.5) * 48;
  const detail = fbm2D(x, z, TERRAIN_SEED + 77, 3, 380, 2, 0.5) * 9;
  return broad + detail;
}

/**
 * 生成 10km×10km 低多边形地形网格，顶点色按高度分层并由主题调色。
 * 200×200 分段 ≈ 4 万顶点，单个 draw call。
 */
export function createTerrainMesh(scene: Scene, theme: BattlefieldTheme): Mesh {
  const subdivisions = 200;
  const ground = MeshBuilder.CreateGround(
    'terrain',
    { width: WORLD_SIZE, height: WORLD_SIZE, subdivisions, updatable: true },
    scene,
  );

  // 置换顶点高度 + 计算按高度分层的顶点色
  const positions = ground.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) {
    throw new Error('地形顶点数据缺失');
  }
  const vertexCount = positions.length / 3;
  const colors = new Float32Array(vertexCount * 4);

  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3];
    const z = positions[i * 3 + 2];
    const y = heightAt(x, z);
    positions[i * 3 + 1] = y;

    // 低地草地 → 中海拔土地 → 高地岩石，按主题配色
    let c: Color3;
    if (y < 12) {
      c = theme.terrainGrass;
    } else if (y < 32) {
      c = theme.terrainDirt;
    } else {
      c = theme.terrainRock;
    }
    colors[i * 4] = c.r;
    colors[i * 4 + 1] = c.g;
    colors[i * 4 + 2] = c.b;
    colors[i * 4 + 3] = 1;
  }

  ground.updateVerticesData(VertexBuffer.PositionKind, positions);
  ground.setVerticesData(VertexBuffer.ColorKind, colors);

  const mat = new StandardMaterial('terrainMat', scene);
  mat.diffuseColor = Color3.White(); // 顶点色直接作为漫反射
  mat.specularColor = Color3.Black();
  ground.material = mat;
  ground.freezeWorldMatrix();

  return ground;
}
