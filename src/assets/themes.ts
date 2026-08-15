import { Color3 } from '@babylonjs/core';

/**
 * 战场主题：把同一份布局渲染成不同时代的视觉风格。
 * 两战场共用布局数据，仅主题不同。
 */
export interface BattlefieldTheme {
  id: 'ww2' | 'future';
  /** HUD 显示名 */
  name: string;
  /** 天空/雾颜色 */
  skyColor: Color3;
  /** 太阳光颜色与强度 */
  sunColor: Color3;
  sunIntensity: number;
  /** 环境光强度 */
  hemiIntensity: number;
  /** 地形分层配色（低地/中海拔/高地） */
  terrainGrass: Color3;
  terrainDirt: Color3;
  terrainRock: Color3;
  /** 建筑 */
  buildingWall: Color3;
  buildingRoof: Color3;
  /** 主题强调色（近未来用于发光元素） */
  accent: Color3;
  accentEmissive: number;
  /** 植被 */
  treeTrunk: Color3;
  treeFoliage: Color3;
  foliageEmissive: number;
}

/** 二战主题：1940s 暖土色调 */
export const WW2_THEME: BattlefieldTheme = {
  id: 'ww2',
  name: '二战战场 · 1944',
  skyColor: new Color3(0.66, 0.72, 0.78),
  sunColor: new Color3(1.0, 0.94, 0.82),
  sunIntensity: 1.1,
  hemiIntensity: 0.55,
  terrainGrass: new Color3(0.42, 0.5, 0.3),
  terrainDirt: new Color3(0.5, 0.42, 0.3),
  terrainRock: new Color3(0.46, 0.45, 0.42),
  buildingWall: new Color3(0.62, 0.5, 0.38),
  buildingRoof: new Color3(0.32, 0.2, 0.14),
  accent: new Color3(0.7, 0.15, 0.12),
  accentEmissive: 0,
  treeTrunk: new Color3(0.35, 0.26, 0.18),
  treeFoliage: new Color3(0.22, 0.36, 0.16),
  foliageEmissive: 0,
};

/** 近未来主题：2050 冷青色调 */
export const FUTURE_THEME: BattlefieldTheme = {
  id: 'future',
  name: '近未来战场 · 2050',
  skyColor: new Color3(0.4, 0.52, 0.66),
  sunColor: new Color3(0.85, 0.92, 1.0),
  sunIntensity: 1.0,
  hemiIntensity: 0.65,
  terrainGrass: new Color3(0.28, 0.38, 0.34),
  terrainDirt: new Color3(0.36, 0.36, 0.34),
  terrainRock: new Color3(0.42, 0.48, 0.56),
  buildingWall: new Color3(0.72, 0.78, 0.82),
  buildingRoof: new Color3(0.3, 0.38, 0.46),
  accent: new Color3(0.2, 0.85, 0.95),
  accentEmissive: 0.9,
  treeTrunk: new Color3(0.24, 0.28, 0.34),
  treeFoliage: new Color3(0.35, 0.9, 0.75),
  foliageEmissive: 0.55,
};

export const THEMES: BattlefieldTheme[] = [WW2_THEME, FUTURE_THEME];
