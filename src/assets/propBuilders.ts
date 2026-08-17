import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import type { BattlefieldLayout } from '../world/layout';
import type { BattlefieldTheme } from './themes';
import { heightAt } from '../world/terrain';

/**
 * 程序化物件生成器：建筑、植被、据点标记。
 * 低多边形像素风，全部由基础几何体组合，按主题着色。
 * 建筑合并为少量整mesh，植被用 thin instance，控制 draw call。
 * 载具由 src/vehicle/vehicle.ts 单独构建（可驾驶实体）。
 */

function makeMat(scene: Scene, name: string, color: Color3, emissive = 0): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = color;
  mat.specularColor = Color3.Black();
  if (emissive > 0) {
    mat.emissiveColor = color.scale(emissive);
  }
  return mat;
}

/** 建筑组：墙体 + 屋顶，各 merge 成一个 mesh */
export function buildBuildings(scene: Scene, layout: BattlefieldLayout, theme: BattlefieldTheme): Mesh[] {
  const walls: Mesh[] = [];
  const roofs: Mesh[] = [];
  const accents: Mesh[] = [];

  for (const b of layout.buildings) {
    const y = heightAt(b.x, b.z);

    const wall = MeshBuilder.CreateBox(`wall`, { width: b.width, depth: b.depth, height: b.height }, scene);
    wall.position.set(b.x, y + b.height / 2 - 0.3, b.z);
    wall.rotation.y = b.rotationY;
    walls.push(wall);

    if (theme.id === 'ww2') {
      // 双坡屋顶
      const roof = MeshBuilder.CreateCylinder(
        'roof',
        { diameter: Math.max(b.width, b.depth) * 1.15, height: b.depth * 1.15, tessellation: 3 },
        scene,
      );
      roof.rotation.z = Math.PI / 2;
      roof.rotation.y = b.rotationY;
      roof.position.set(b.x, y + b.height + 0.8, b.z);
      roofs.push(roof);
    } else {
      // 平顶 + 发光边条
      const roof = MeshBuilder.CreateBox('roof', { width: b.width + 0.6, depth: b.depth + 0.6, height: 0.6 }, scene);
      roof.position.set(b.x, y + b.height + 0.2, b.z);
      roof.rotation.y = b.rotationY;
      roofs.push(roof);

      const strip = MeshBuilder.CreateBox('strip', { width: b.width * 0.9, depth: 0.3, height: 0.3 }, scene);
      strip.position.set(b.x, y + b.height * 0.7, b.z);
      strip.rotation.y = b.rotationY;
      accents.push(strip);
    }
  }

  const parts: Mesh[] = [];
  if (walls.length > 0) {
    const wallMesh = Mesh.MergeMeshes(walls, true, true);
    if (wallMesh) {
      wallMesh.name = `buildings_walls_${theme.id}`;
      wallMesh.material = makeMat(scene, `wallMat_${theme.id}`, theme.buildingWall);
      wallMesh.freezeWorldMatrix();
      parts.push(wallMesh);
    }
  }
  if (roofs.length > 0) {
    const roofMesh = Mesh.MergeMeshes(roofs, true, true);
    if (roofMesh) {
      roofMesh.name = `buildings_roofs_${theme.id}`;
      roofMesh.material = makeMat(scene, `roofMat_${theme.id}`, theme.buildingRoof);
      roofMesh.freezeWorldMatrix();
      parts.push(roofMesh);
    }
  }
  if (accents.length > 0) {
    const accentMesh = Mesh.MergeMeshes(accents, true, true);
    if (accentMesh) {
      accentMesh.name = `buildings_accents_${theme.id}`;
      accentMesh.material = makeMat(scene, `accentMat_${theme.id}`, theme.accent, theme.accentEmissive);
      accentMesh.freezeWorldMatrix();
      parts.push(accentMesh);
    }
  }
  return parts;
}

/** 植被组：树干 + 树冠 thin instance */
export function buildTrees(scene: Scene, layout: BattlefieldLayout, theme: BattlefieldTheme): Mesh[] {
  const trunk = MeshBuilder.CreateCylinder('tree_trunk', { diameterTop: 0.4, diameterBottom: 0.7, height: 4 }, scene);

  const foliage =
    theme.id === 'ww2'
      ? MeshBuilder.CreateCylinder('tree_foliage', { diameterTop: 0, diameterBottom: 4.5, height: 6, tessellation: 6 }, scene)
      : MeshBuilder.CreatePolyhedron('tree_foliage', { type: 1, size: 2.2 }, scene); // 八面体发光晶体树冠

  const trunkMatrices = new Float32Array(layout.trees.length * 16);
  const foliageMatrices = new Float32Array(layout.trees.length * 16);
  const scale = new Vector3();
  const rotation = new Quaternion();
  const translation = new Vector3();

  layout.trees.forEach((t, i) => {
    const y = heightAt(t.x, t.z);
    const s = t.scale;

    scale.set(s, s, s);
    rotation.set(0, 0, 0, 1);
    translation.set(t.x, y + 2 * s, t.z);
    Matrix.ComposeToRef(scale, rotation, translation, new Matrix()).copyToArray(trunkMatrices, i * 16);

    const foliageY = theme.id === 'ww2' ? y + 6 * s : y + 5 * s;
    translation.set(t.x, foliageY, t.z);
    // 绕 Y 轴随机朝向，避免呆板（须用单位四元数）
    Quaternion.RotationYawPitchRollToRef(t.x * 0.37 + t.z * 0.11, 0, 0, rotation);
    Matrix.ComposeToRef(scale, rotation, translation, new Matrix()).copyToArray(foliageMatrices, i * 16);
  });

  trunk.thinInstanceSetBuffer('matrix', trunkMatrices, 16);
  foliage.thinInstanceSetBuffer('matrix', foliageMatrices, 16);

  trunk.material = makeMat(scene, `trunkMat_${theme.id}`, theme.treeTrunk);
  foliage.material = makeMat(scene, `foliageMat_${theme.id}`, theme.treeFoliage, theme.foliageEmissive);
  trunk.freezeWorldMatrix();
  foliage.freezeWorldMatrix();

  return [trunk, foliage];
}

/** 据点标记：二战旗帜 / 未来全息信标 */
export function buildStrategicPointMarkers(scene: Scene, layout: BattlefieldLayout, theme: BattlefieldTheme): Mesh[] {
  const poles: Mesh[] = [];
  const flags: Mesh[] = [];

  for (const p of layout.strategicPoints) {
    const y = heightAt(p.x, p.z);

    const pole = MeshBuilder.CreateCylinder('sp_pole', { diameter: 0.3, height: 12, tessellation: 6 }, scene);
    pole.position.set(p.x, y + 6, p.z);
    poles.push(pole);

    if (theme.id === 'ww2') {
      const flag = MeshBuilder.CreateBox('sp_flag', { width: 3, height: 2, depth: 0.1 }, scene);
      flag.position.set(p.x + 1.5, y + 10.5, p.z);
      flags.push(flag);
    } else {
      // 发光信标柱
      const beacon = MeshBuilder.CreateCylinder('sp_beacon', { diameterTop: 0, diameterBottom: 2.4, height: 18, tessellation: 8 }, scene);
      beacon.position.set(p.x, y + 9, p.z);
      flags.push(beacon);
    }
  }

  const parts: Mesh[] = [];
  const poleMesh = Mesh.MergeMeshes(poles, true, true);
  if (poleMesh) {
    poleMesh.name = `sp_poles_${theme.id}`;
    poleMesh.material = makeMat(scene, `spPoleMat_${theme.id}`, new Color3(0.5, 0.5, 0.5));
    poleMesh.freezeWorldMatrix();
    parts.push(poleMesh);
  }
  const flagMesh = Mesh.MergeMeshes(flags, true, true);
  if (flagMesh) {
    flagMesh.name = `sp_flags_${theme.id}`;
    flagMesh.material = makeMat(scene, `spFlagMat_${theme.id}`, theme.accent, theme.id === 'future' ? 0.7 : 0.05);
    flagMesh.freezeWorldMatrix();
    parts.push(flagMesh);
  }
  return parts;
}
