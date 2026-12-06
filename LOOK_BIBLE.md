# MINE-COASTER: REDSTONE RAILS — Visual Look Bible

**Milestone:** R0 (Audit & Art Direction Specification)  
**Target Aesthetic:** High-Fidelity Stylised Realism (crafted tactile materials, atmospheric depth, crisp silhouettes, warm-vs-cool lighting polarity, cohesive original mining identity).  
**Identity Guardrails:** Preserve the original orange-and-cream **Snu-Miner** identity, the Redstone-Crystal Steam Locomotive + Coaster Car, Wonderla water flumes, the Homestead Village Builder, and the 3D Farm Terrace. Never copy Reddit Snoo mascot geometry or third-party voxel/Minecraft assets. Zero external network requests at runtime.

---

## 1. R0 Baseline Audit & Measured Numbers

Inspected files: `devvit.json`, `package.json`, `vite.config.ts`, `vite.local.config.ts`, `eslint.config.js`, `src/shared/*`, `src/server/*`, `src/client/splash.*`, `src/client/game.*`, `src/client/game3d/*`.

### Current Rendering Architecture
- **Entrypoints (`devvit.json`):** `default -> splash.html` (launches `game3d`), `game -> game.html` (Phaser 4.2.1 2.5D fallback), `game3d -> game3d/game3d.html` (`src/client/game3d/core.ts`).
- **Renderer (`src/client/game3d/core.ts`):** `THREE.WebGLRenderer` (`antialias: !isSoftwareGl`, `pixelRatio: isSoftwareGl ? 1 : Math.min(dpr, 1.5)`, `SRGBColorSpace`, `ACESFilmicToneMapping` exposure `1.24`, `PCFSoftShadowMap`).
- **Current Lighting:** `HemisphereLight` (`1.25`) + static-frustum `DirectionalLight` (`±240 m` ortho shadow camera, `2048x2048`, disabled on software GL) + 2 scene fill `PointLight`s + >15 scattered `PointLight`s across `environment.ts` (stations, forge, 4 lanterns, 6 crystal clusters, locomotive) and `character.ts` (helmet lamp). `RoomEnvironment` PMREM is used for all outdoor and underground scenes, producing flat studio-like highlights.
- **Current Geometry & Materials:** 256 px diffuse-only procedural `CanvasTexture`s (`grass`, `rock`, `bark`, `wood`, `water`, `waterfall`) without normal, roughness, metalness, or AO maps, and without anisotropy. Track uses `TubeGeometry` rails and un-instanced sleepers/arches/slabs during endless runs; train wheels are static cylinders without crank linkages or suspension.

### Baseline Measurements (Captured via Vite Build & Headless SwiftShader WebGL2)

| Metric | Desktop (`1280x720`) | Mobile (`390x844`) | Target (High / Low) |
|---|---:|---:|---|
| **Home Base Draw Calls** | **573** | **305** | `<= 250` / `<= 120` |
| **Home Base Triangles** | **501,914** | **488,622** | `<= 400k` / `<= 120k` |
| **Active Ride Draw Calls** | **927** | **751** | `<= 250` / `<= 120` |
| **Active Ride Triangles** | **452,678** | **441,950** | `<= 400k` / `<= 120k` |
| **JS Heap (`usedJSHeapSize`)** | **40.1 MB** | **40.1 MB** | `< 400 MB` / `< 250 MB` |
| **Console / Page Errors** | **0** | **0** | **0** |

### Production Bundle Sizes (`dist/client`, Raw / Gzip)
- `game3d.js`: **826,439 B** (`214,112 B` gz)
- `game3d.css`: **17,530 B** (`4,198 B` gz)
- `daily.js` (shared chunk): **3,389 B** (`1,614 B` gz)
- `default.js` (splash): **9,595 B** (`3,455 B` gz)
- `game.js` (Phaser fallback): **1,403,624 B** (`363,021 B` gz)
- `game3d` core payload total (JS + CSS + HTML): **~220.5 KiB gz** (well below `4 MB` High / `2.5 MB` Low caps).

### Key Visual & Performance Findings from R0 Screenshots
1. **Washed-out flat lighting & wide shadow frustum:** High ambient fill (`1.25`) + uniform sky color (`#7CC4B4`) + `±240 m` shadow bounds erase contact shadows and surface contrast.
2. **Draw-call and triangle explosion in Ride mode (`927` calls / `452k` tris):** Un-instanced endless sleepers, corridor slabs, portals, and un-hidden Home Base geometry saturate the draw-call budget.
3. **Material flatness:** 256 px stretched diffuse textures lack normal depth, roughness breakup, or steep-slope rock transitions.
4. **Static train & overlapping start track:** Endless track overlaps Home courtyard pavers at `0–5 m`; locomotive side rods and all 10 wheels are static.
5. **Portrait mobile HUD overlap (`390x844`):** `#ride-context-hint` slightly overlaps the mobile `BOOST` touch button; bottom hint text sits over light courtyard stone.

---

## 2. Art Direction Pillars

1. **Tactile Stylised Realism:** Retain bold readable shapes and proportions so hazards and rails read instantaneously at `140 km/h`, while grounding every surface with authentic roughness variation, normal-mapped micro-relief, edge speculars, and ambient occlusion.
2. **Directional Warm/Cool Polarity:** Pair warm sunlight (`~5500 K`) and golden furnace/lantern pools against cool atmospheric sky-fill shadows (`HemisphereLight`) and deep indigo/teal cavern interiors.
3. **Clear Depth Separation & Atmospheric Framing:** Silhouette foreground train/miner cleanly against sunlit mid-ground rails/biomes and softly hazed distant horizon silhouettes (`FogExp2` + height haze + sky gradient + clouds).
4. **Earned Motion:** Every wheel rotates at `distance / radius`, crank pins drive connecting rods and pistons, cart suspension responds with spring-damped pitch/roll/heave to rail curvature and landings, and Snu-Miner grips the rim via 2-bone IK while counter-leaning and reaching for loot.

---

## 3. Biome Color Script (6 Biomes + Wonderla Water Overlay)

Transitions between outdoor/underground biomes occur smoothly over **120 m monotonic `smoothstep` blends** in R4. **Emerald Meadow** owns `0–300 m` (with Homestead Base) and **Crystal Cavern** lands reliably at the **950 m Gold goal**.

| Biome | Distance Window | Sun Key (Color / Temp / Elev / Int) | Hemi Sky / Ground | Sky Zenith -> Horizon | Fog Color & `FogExp2` Density | Primary Albedo Palette | Emissive / Accent |
|---|---|---|---|---|---|---|---|
| **Emerald Meadow** *(Home + Start)* | `0 – 300 m` | `#FFF1D0` · `5500K` · `34°` · `2.5` | `#8FD8FF` / `#3E5C38` | `#4E9CE0` -> `#C2EAE2` | `#B2E0D6` · `0.0020` | Turf `#4D8F45`, Meadow `#74B156`, Limestone `#7A8479`, Timber `#7B5035` | Emerald Crystal `#2EE6A6` |
| **Pine Forest** *(Middle A)* | `300 – 950 m` *(seeded)* | `#FFE6B5` · `5000K` · `28°` · `2.2` | `#74B8D8` / `#2E4530` | `#3B7FA8` -> `#A6CFBD` | `#96C2B0` · `0.0031` | Pine `#224E34`, Moss `#4C8244`, Bark `#4A3123`, Loam `#594433` | Amber Lantern `#FFA940` |
| **Red Canyon** *(Middle B)* | `300 – 950 m` *(seeded)* | `#FFD099` · `4300K` · `25°` · `2.7` | `#84B3E0` / `#6E3E26` | `#497CB8` -> `#EDC095` | `#DDA984` · `0.0026` | Terracotta `#B65732`, Red Rock `#8A3C23`, Sandstone `#DC9B62`, Scrub `#6E7D44` | Turquoise Vein `#38D6CE` |
| **Crystal Cavern** *(Gold Target)* | `950 – 1300 m` | `#A4C6FF` · `7500K` · `45°` · `0.45` | `#24485E` / `#101A22` | `#0A141E` -> `#18303D` | `#122836` · `0.0078` | Basalt `#2B343E`, Slate `#3F4C59`, Damp Stone `#222B33` | Cyan `#38ECFF`, Emerald `#2AF5A8`, Amber `#FF9838` |
| **Frozen Depths** | `1300 – 1700 m` | `#DDF0FF` · `6800K` · `30°` · `2.1` | `#A8D8FA` / `#4A657A` | `#5F99CC` -> `#DCF1FC` | `#C2E2F2` · `0.0035` | Snow `#ECF5FA`, Glacial Ice `#78D6F5`, Permafrost `#495A6B` | Frost Cyan `#78F5FF` |
| **Nether Foundry** | `1700 m+` *(cycles)* | `#FF964F` · `3200K` · `22°` · `1.6` | `#803C2A` / `#261311` | `#261110` -> `#782C18` | `#4A1D14` · `0.0048` | Obsidian `#1E181A`, Basalt `#362826`, Scorched Iron `#4F3832` | Molten Lava `#FF5218`, Redstone `#FF3B3B` |
| **Wonderla Flume Overlay** | Water sections | Blends key specular tint `+25%` cool | Tint `+0.35 #7BD8E6` | Horizon haze `+0.3` | Blend -> `#7AD8E6` (`0.0028`) | Flume Concrete `#68848C`, Turquoise Water `#1BA6BD`, Foam `#ECFDFF` | Hydro Cyan `#42EEFF` |

---

## 4. PBR Material Calibration & Texture Spec

All procedural textures generated offline/on-boot in bundled TypeScript (`512x512` `DataTexture`/`CanvasTexture`, zero external URLs):
- **Color space rule:** `SRGBColorSpace` on all albedo/`map` textures; default linear (`NoColorSpace`) on `roughnessMap`, `metalnessMap`, `normalMap`, `aoMap`.
- **Filtering & Anisotropy:** `RepeatWrapping`, `LinearMipmapLinearFilter`, `anisotropy = 8` (High), `4` (Med), `1` (Low). Tangents computed on curved rail/chassis/terrain surfaces where needed.

| Material Class | Shader Type | Roughness Range | Metalness | Extra PBR Channels |
|---|---|---:|---:|---|
| **Brushed Rail Steel / Chassis** | `MeshStandardMaterial` | `0.24 – 0.42` | `0.86` | `512px` directional brush `normalMap` + `roughnessMap` + flange wear |
| **Brass Trim / Boiler Bands** | `MeshStandardMaterial` | `0.22 – 0.36` | `0.88` | Warm gold `#E6B554` + subtle oil/tarnish roughness variation |
| **Painted Loco Iron (`#E85E2A` / `#283240`)** | `MeshStandardMaterial` | `0.34 – 0.52` | `0.25` | Chipped rivet normal map + edge roughness wear |
| **Weathered Timber / Sleepers / Trestles** | `MeshStandardMaterial` | `0.78 – 0.92` | `0.02` | Wood grain albedo + Sobel `normalMap` + `roughnessMap` |
| **Track Ballast & Embankment** | `MeshStandardMaterial` | `0.88 – 0.96` | `0.00` | Crushed granite/redstone gravel albedo + high-relief `normalMap` |
| **Biome Terrain (4-Layer + Triplanar Cliffs)** | Custom `onBeforeCompile` `MeshStandardMaterial` | `0.78 – 0.95` | `0.00 – 0.04` | Macro terrain color noise + triplanar cliff rock above slope threshold + track-bed AO darkening |
| **Foliage Cards & Wind-Sway Grass** | `MeshStandardMaterial` (`alphaTest: 0.45`, `DoubleSide`) | `0.68 – 0.85` | `0.00` | Alpha leaf cluster texture + vertex shader wind sway |
| **Wonderla Water / Glacial Ice** | `MeshPhysicalMaterial` | `0.06 – 0.16` | `0.00` | `clearcoat: 0.85`, scrolling dual-layer wave `normalMap`, crest foam highlights |
| **Crystals & Redstone Core** | `MeshPhysicalMaterial` | `0.14 – 0.28` | `0.05` | `clearcoat: 0.9`, controlled `emissiveIntensity` (`0.8 – 1.8`, HDR only for bloom highlights) |
| **Snu-Miner Suit / Leather / Skin** | `MeshStandardMaterial` | `0.62 – 0.88` | `0.00 – 0.12` | Woven canvas `normalMap` on jacket (`#E85E2A`), soft matte cream skin (`#F2D8BC`, roughness `0.74`) |

---

## 5. Lighting, Shadow, IBL & Post-Processing Architecture

- **Lights:**
  1. `DirectionalLight` sun key with **cart-following orthographic shadow camera** (`±28 m` High / `±18 m` Med), snapped to shadow texel increments (`(frustumWidth / mapSize)`) to eliminate shadow crawl.
  2. `HemisphereLight` for sky-to-ground ambient bounce, tinted smoothly per biome.
  3. **Max 2 active dynamic `PointLight`s**: (a) Locomotive forward headlamp spot/point pool (stronger in tunnels/caverns), (b) nearest dynamic crystal/forge/ember light reassigned from a 1-light pool (`0` shadow casting on point lights). Existing static point lights in `environment.ts` converted to emissive blooms/shared pool.
- **Procedural IBL:** Replace `RoomEnvironment` with a procedural `Sky + Sun + Horizon + Ground` `PMREMGenerator` environment cube, cached per major biome key and blended cleanly without frame spikes.
- **Post-Processing (`PostFX`):**
  - **High:** `EffectComposer` -> `RenderPass` -> half-res `GTAOPass` (soft AO) -> restrained `UnrealBloomPass` (`threshold: 1.05`, `strength: 0.34`, `radius: 0.4`) -> `BiomeGradeShaderPass` (ACES/AgX curve, per-biome tint, subtle vignette + 1.5% film grain, turbo speed radial blur) -> `OutputPass`.
  - **Medium:** `RenderPass` -> restrained `UnrealBloomPass` -> `BiomeGradeShaderPass` -> `OutputPass` (no GTAO).
  - **Low / SwiftShader:** Direct `renderer.render(scene, camera)` with native `ACESFilmicToneMapping` (zero composer overhead).
  - **Auto-Downgrade Guard:** Rolling 5-second frame-time average `> 28 ms` automatically steps `High -> Medium -> Low` cleanly once per cooldown window.

---

## 6. Quality Tiers & Hard Performance Budgets

| Budget / Feature | High Tier | Medium Tier | Low Tier |
|---|---|---|---|
| **Target Frame Rate** | `60 fps` | `45–60 fps` | `>= 30 fps` floor |
| **Max Draw Calls** | `<= 250` | `<= 180` | `<= 120` |
| **Max Triangles** | `<= 400,000` | `<= 240,000` | `<= 120,000` |
| **Shadow Map** | `2048 x 2048` (`±28 m`) | `1024 x 1024` (`±18 m`) | `512 x 512` or contact shadow |
| **Max Active Particles** | `1,000` | `500` | `250` |
| **Texture Cap / Anisotropy** | `512 px` / `8x` | `512 px` / `4x` | `256–512 px` / `1x` |
| **Pixel Ratio Cap** | `min(dpr, 1.5)` | `min(dpr, 1.25)` | `1.0` |
| **Post-Processing** | GTAO + Bloom + Grade | Bloom + Grade | Disabled (Native ACES) |
| **Memory & Bundle Caps** | `< 400 MB` · `<= 4 MB gz` | `< 300 MB` | `< 250 MB` · `<= 2.5 MB gz` |
| **Locomotive + Cart LOD0** | `< 30k` tris combined (`8k–15k` each) | LOD1 default at mid dist | LOD1/LOD2 |
