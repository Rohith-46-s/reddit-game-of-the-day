# MINE-COASTER: REDSTONE RAILS — Asset Provenance & Procedural Pipeline Log

All assets shipped inside the Devvit client bundle (`dist/client`) must be **original procedural creations or verified CC0**, with **zero external runtime network requests**. This file tracks every static bundled asset and every procedural asset generator across milestones R0–R5.

---

## 1. Existing Bundled Static Assets (Pre-R0)

| Path | License / Origin | Usage | Notes |
|---|---|---|---|
| `public/snoo.png` | Reddit Devvit template starter icon | Static fallback icon (`splash.html` / template) | Retained; 3D character does **not** copy Snoo mascot geometry. |
| `public/assets/bg.png` | Project starter asset | Phaser 2.5D fallback background (`game.ts`) | Preserved for legacy `/game.html` compatibility. |
| `public/assets/logo.png` | Project starter asset | Phaser 2.5D fallback logo (`game.ts`) | Preserved for legacy `/game.html` compatibility. |

---

## 2. Procedural Assets Log (Planned & Implemented by Milestone)

| Milestone | Asset ID / Module | Type | Dimensions / Poly Budget | Origin & Rules |
|---|---|---|---|---|
| **R0** | Existing inline textures (`src/client/game3d/environment.ts`, `endlessTrack.ts`) | Procedural `CanvasTexture` | `256x256` RGB | Original Canvas2D generators (superseded in R1 by `textures.ts` 512 px PBR atlas). |
| **R1** *(Implemented)* | `src/client/game3d/textures.ts` | Procedural PBR Texture Atlas (`grass`, `rock`, `ballast`, `steel`, `wood`, `bark`, `fabric`, `water`, `waterfall`, crossed `foliageCardMap` & `grassTuftCardMap`) | `512x512` (`DataTexture` / `CanvasTexture`) | Original deterministic periodic fBm + Sobel normal generation + triplanar terrain & wind-sway shader hooks; zero external fetches. |
| **R1** *(Implemented)* | `src/client/game3d/sky.ts` | Procedural Sky Dome, Sun Halo, fBm Cloud Layer & PMREM IBL | Sky dome (`920m`) + cached `PMREMGenerator` cubes | Original shader dome per biome/tunnel/water state; zero external HDRIs (`RoomEnvironment` removed). |
| **R1** *(Implemented)* | `src/client/game3d/particles.ts` | Pooled `InstancedMesh` Biome Particles (steam, dust/wake mist, biome leaves/dust/spores/embers) | `140` (Low) / `320` (Med) / `600` (High) instances | Original single `InstancedMesh` octahedra capped by quality tier. |
| **R1** *(Implemented)* | `src/client/game3d/postfx.ts` | Tiered `EffectComposer` (`GTAOPass`, `UnrealBloomPass`, `BiomeGradeShaderPass`, `OutputPass`) | Half-res GTAO + bloom + grading | Built-in `three/addons/postprocessing/*` + original GLSL grading/vignette/boost radial blur (`high`/`medium`/`off`). |
| **R2** *(Implemented)* | `src/client/game3d/train.ts` | Redstone-Crystal Locomotive + Coaster Cart (LOD0/LOD1/LOD2 + Hydro Pontoons + Articulated Coupler) | `8,396` tris Loco + `4,292` tris Cart = `12,688` tris combined LOD0 (`< 30k` budget) | Original procedural `LatheGeometry`/`ExtrudeGeometry`/`TubeGeometry` geometry with flanged wheels, 90° quartered crank pins, coupling & slider-crank main rods, spring suspension, and deployable pontoons. |
| **R2** *(Implemented)* | `src/client/game3d/character.ts` | Upgraded Snu-Miner Rig (Merged Per-Pivot Meshes + Distance Detail LOD + 2-Bone Analytical IK) | `5,416` tris total (`~4,850` tris active LOD0) | Original orange-and-cream miner geometry (`mergeGeometries` per pivot + holstered backpack pickaxe while riding); does not copy Snoo or third-party rigs. |
| **R3** *(Implemented)* | `src/client/game3d/trackGeometry.ts` + `src/client/game3d/endlessTrack.ts` | Swept Vignoles I-Beam Rails, Crushed-Gravel Ballast Embankment, Instanced Beveled Sleepers/Tie Plates/Spikes/Fishplates, Timber Trestles, Wonderla Flumes + Foam Crests, `100 m` Mileposts & Medal Gantries, 11 Multi-Part Hurdle Kits, Pooled Ballistic Fracture Debris | Instanced & swept per chunk (`96` pooled debris instances; `512x256` dynamic milepost `CanvasTexture`s) | Original upright-frame swept profiles, consolidated multi-material hurdle kits, and Canvas2D signage (`SRGBColorSpace`, `anisotropy = 8`); zero external fetches. |
| **R4** *(Implemented)* | `src/shared/terrain.ts` + `src/client/game3d/terrainChunks.ts` | Pure Heightfield + Pooled Corridor Chunks + 6-Biome Triplanar Shader + 8 Global Landmark `InstancedMesh`es | `9` pooled strip slots (`17 x 25` = `768` tris/chunk, `±46 m` span + outer skirt drop) + capped `InstancedMesh` landmark pools (`trunk`, `canopy`, `pine`, `hoodoo`, `crystal`, `iceSpire`, `obsidian`, `magma`) | Deterministic pure-TS `evaluateBiomeWeightsAtDistance` + `evaluateTracksideTerrain` (`meadow`, `forest`, `canyon`, `crystal-cavern`, `frozen`, `foundry`), linear-space GLSL shader blending + Nether Foundry magma emissive cracks, and grounded biome prop kits; zero external fetches. |
| **R5** *(Implemented)* | `src/client/game3d/audio.ts` + `src/client/game3d/train.ts` | Synchronized Web Audio Synthesizer (distance-locked double-axle rail joints, 4-beat steam chuff cadence, curve wheel-flange squeal, 6-biome + tunnel + flume ambient bed) & Low-tier contact-shadow blobs | Real-time Web Audio nodes + `64x64` radial `CanvasTexture` blobs | Zero external `.mp3`/`.ogg`/`.wav` files; 100% Web Audio API synthesis + procedural Canvas2D alpha shadow discs. |
| **M2** *(Implemented)* | `src/client/game3d/trackGeometry.ts` (`createStoryGeos`, `createStoryGateSignTexture`) | Story Mode Golden Keys, Halo Rings, Vertical Beacons & Prison Gate Arch Signboard | Merged Key + 640×192 `CanvasTexture` | Original procedural geometry & Canvas2D signage; zero external fetches. |
| **M3** *(Implemented)* | `src/client/game3d/story/characters.ts` (`FernFoxRig`, `RailBaronRig`, `PrisonCageRig`) + `src/client/game3d/story/cutscene.ts` | Original Fox Cub ("Fern" with forehead goggles, teal scarf, white-tipped bushy tail), Badger Villain ("The Rail Baron" with stovepipe hat & swinging brass lantern), Iron Prison Cage + Flying Keys, and Cutscene SFX (`audio.ts`) | ~1,200–1,900 tris per character rig | 100% original procedural Three.js rigs with 5 articulated poses (`idle`, `walk`, `happy`, `scared`, `sad`); no third-party or copyrighted mascot parts. |
| **V1** *(Implemented)* | `src/client/game3d/endlessTrack.ts` + `trackGeometry.ts` | Open tunnel half-torus ribs, emissive hazard top stripes, enlarged additive key halo rings and additive gate-lock rings | Instanced open ribs at ≤11 m spacing; thin procedural geometry | Original procedural Three.js geometry and bundled materials; no external assets or runtime requests. |

