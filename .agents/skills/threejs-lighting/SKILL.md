---
name: threejs-lighting
description: PlayWeb のThree.js r185で光源と陰影を実装し、実際のゲームシーンで視覚品質を検証するときに使う。
---

# 光源と陰影

背景の一番明るい方向と、実際に影を落とす主光の向きをそろえる。静的接地影、遠景の空気遠近、動的な影を分ける。PWRender の段階的軽量化が働いた後の画面も撮る。

リポジトリの AGENTS.md と QA.md の撮影・実測手順を使う。元資料は r186 向け。以下は WebGL の共通部分の抜粋。PlayWeb の同梱 r185 を優先する。

## Performance

- Every shadow-casting light adds depth passes (six per point light). Leave `castShadow` off where nothing needs the shadow.
- Static scenes: render a light's shadow on demand with `light.shadow.autoUpdate = false; light.shadow.needsUpdate = true;` and set `light.shadow.needsUpdate = true` again after something moves (both renderers; WebGLRenderer also has the global `renderer.shadowMap.autoUpdate`).

[CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills/blob/0e181866f095b5f06d005133876e926515390d95/skills/threejs-lighting/SKILL.md) • [MIT](LICENSE.txt)
