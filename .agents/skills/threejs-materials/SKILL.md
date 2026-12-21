---
name: threejs-materials
description: PlayWeb のThree.js r185で物理ベースの材質を実装し、実際のゲームシーンで視覚品質を検証するときに使う。
---

# 物理ベースの材質

同梱の PWStage.environment と Three.js のトーンマッピングを使う。樹脂、陶器、布、金属の表面粗さと反射率を分ける。既存の物理材質、多面材質、透過、発光パネルの役割を維持する。

リポジトリの AGENTS.md と QA.md の撮影・実測手順を使う。元資料は r186 向け。以下は WebGL の共通部分の抜粋。PlayWeb の同梱 r185 を優先する。

## Environment Maps

An equirectangular HDR file lights and reflects every PBR material in the scene. Both renderers prefilter it themselves - no PMREM step needed.

[CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills/blob/0e181866f095b5f06d005133876e926515390d95/skills/threejs-materials/SKILL.md) • [MIT](LICENSE.txt)
