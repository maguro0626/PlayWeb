---
name: threejs-shaders
description: PlayWeb のThree.js r185でWebGL シェーダー拡張を実装し、実際のゲームシーンで視覚品質を検証するときに使う。
---

# WebGL シェーダー拡張

r185 の ShaderLib の該当チャンクが存在するか確認する。既存の onBeforeCompile と cacheKey を保護し、材質やプログラムをフレームごとに生成しない。軽量時の Phong と標準時の PBR を両方コンパイルし、WebGLリンクエラーと白飛びを確認する。

リポジトリの AGENTS.md と QA.md の撮影・実測手順を使う。元資料は r186 向け。以下は WebGL の共通部分の抜粋。PlayWeb の同梱 r185 を優先する。

## Extending Built-in Materials

`onBeforeCompile` rewrites the shader strings of a built-in material. It runs once per program, before includes are resolved.

```javascript
const material = new THREE.MeshStandardMaterial({ color: 0x00ff00 });

material.onBeforeCompile = (shader) => {
  shader.uniforms.time = { value: 0 };
  material.userData.shader = shader; // keep the reference for updates

  shader.vertexShader = "uniform float time;\n" + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace(
    "#include <begin_vertex>",
    `
    #include <begin_vertex>
    transformed.y += sin(position.x * 10.0 + time) * 0.1;
    `,
  );
};

// in the frame loop, with timer.update() first as in the Quick Start:
// if (material.userData.shader) material.userData.shader.uniforms.time.value = timer.getElapsed();
```

Injection points in the built-in shaders: vertex `#include <begin_vertex>` (declares `vec3 transformed = vec3(position)`), `#include <beginnormal_vertex>` (`vec3 objectNormal`) and `#include <project_vertex>` (sets `gl_Position`); fragment `#include <color_fragment>` (`diffuseColor` after map and vertex colors), `#include <opaque_fragment>` (writes `gl_FragColor` before tone mapping) and `#include <fog_fragment>` (after tone mapping, color space and fog).

If `onBeforeCompile` produces different shaders for different materials (for example depending on `material.userData` values), also define `material.customProgramCacheKey()` returning a distinct string per variant, or the renderer reuses one cached program for all of them.

[CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills/blob/0e181866f095b5f06d005133876e926515390d95/skills/threejs-shaders/SKILL.md) • [MIT](LICENSE.txt)
