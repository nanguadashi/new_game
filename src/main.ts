import { Engine } from '@babylonjs/core';
import { Game } from './core/game';

const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
const overlay = document.getElementById('overlay') as HTMLDivElement;

const engine = new Engine(canvas, true, {
  preserveDrawingBuffer: true,
  stencil: true,
});

window.addEventListener('resize', () => engine.resize());

// 指针锁定提示层：进入锁定后隐藏，退出后重新显示
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  overlay.style.display = locked ? 'none' : 'flex';
});

// overlay 覆盖在 canvas 上方，点击需由 overlay 转发为指针锁定请求
overlay.addEventListener('click', () => {
  canvas.requestPointerLock();
});

const game = new Game(engine, canvas);
game.start();
