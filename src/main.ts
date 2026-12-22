import './styles.css';
import '@babylonjs/core/Meshes/instancedMesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Rendering/outlineRenderer';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Particles/particleSystemComponent';
import '@babylonjs/loaders/glTF';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Game } from './core/Game';

const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false }, true);

async function boot(): Promise<void> {
  const game = await Game.create(engine, canvas);

  let fpsFrames = 0;
  let fpsLast = performance.now();

  engine.runRenderLoop(() => {
    const dt = Math.min(0.05, Math.max(0.001, engine.getDeltaTime() / 1000));
    game.update(dt);
    game.scene.render();

    fpsFrames += 1;
    const now = performance.now();
    if (now - fpsLast >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
      game.ui.hud.setFps(fps);
      fpsFrames = 0;
      fpsLast = now;
    }
  });
}

void boot();

window.addEventListener('resize', () => engine.resize());
