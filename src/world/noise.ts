/**
 * 确定性噪声工具：种子随机 + 2D value noise + fbm。
 * 全部为纯函数/确定序列，保证两个战场与多次运行结果完全一致。
 */

/** mulberry32 种子随机数生成器，返回 [0,1) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 哈希两个整数到 [0,1)，用于 value noise 的格点值 */
function hash2(ix: number, iz: number, seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ ix, 0x27d4eb2d);
  h = Math.imul(h ^ iz, 0x165667b1);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * 2D value noise，返回 [-1, 1]。
 * scale 越大地形越平缓（波长 = 2π·scale 级别）。
 */
export function valueNoise2D(x: number, z: number, scale: number, seed: number): number {
  const fx = x / scale;
  const fz = z / scale;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = smoothstep(fx - ix);
  const tz = smoothstep(fz - iz);

  const v00 = hash2(ix, iz, seed);
  const v10 = hash2(ix + 1, iz, seed);
  const v01 = hash2(ix, iz + 1, seed);
  const v11 = hash2(ix + 1, iz + 1, seed);

  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return (a + (b - a) * tz) * 2 - 1;
}

/** 分形叠加噪声（fbm），返回约 [-1, 1] */
export function fbm2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4,
  baseScale = 1200,
  lacunarity = 2,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let scale = baseScale;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x, z, scale, seed + i * 1013) * amp;
    norm += amp;
    amp *= gain;
    scale /= lacunarity;
  }
  return sum / norm;
}
