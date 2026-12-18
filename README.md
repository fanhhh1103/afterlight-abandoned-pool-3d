# Afterlight · Abandoned Sunset Municipal Pool 3D (`afterlight-abandoned-pool-3d`)

> **Live Demo / 在线试玩**：https://fanhhh1103.github.io/afterlight-abandoned-pool-3d/<br>
> Built with pure **GPT-6.3 Astra** — interactive 4K-capable browser 3D abandoned French municipal pool & industrial sand-filter CRT corridor using hybrid **offline C++17 5-bounce path-traced GI** + **Three.js WebGL 2**.

---

## Controls / 操作按键

*(Desktop browser with WebGL 2 hardware acceleration recommended / 建议使用支持 WebGL 2 硬件加速的桌面浏览器)*

| Key / 按键 | Action / 功能 |
| --- | --- |
| `W` `A` `S` `D` | First-person walk with 0.22 m circle collision & sub-step sliding / 第一人称走动（带真实碰撞与步态） |
| `Space` | Jump once per press / Space: 跳跃。按住方向键可从池沿跃入池底，长按空格不会连跳。 |
| Mouse Drag / 鼠标拖拽 | Look around / 环视四周 |
| `G` | Toggle real-time 5-bounce Global Illumination (bounced sunlight) / 实时开关屋里反弹阳光 |
| `F` | Toggle dynamic shadow-casting flashlight with single-bounce & doorway occlusion / 开关动态手电筒 |
| `H` | Toggle Director Telemetry HUD / 开关导演调试面板 |
| `P` | Export clean HUD-free `3840×2160` 4K PNG snapshot / 一键导出 4K 无 HUD 实机截图 |

### Quick Camera Presets / 快捷机位直达

Append `?start=<view>` to the live URL (add `&hud=0` to hide HUD):
- `?start=opening` — Sunset arched windows & drained pool hall / 开场夕阳高拱窗全景
- `?start=underfoot` — Wet ceramic tiles, scattered rubble & puddle mirror / 低头湿瓷砖与镜面水洼
- `?start=reverse_bounce` — Shaded graffiti colonnade wall & cast-iron radiator / 东侧背光涂鸦廊墙
- `?start=doorway_approach` — Maintenance iron doorway (`LOCAL TECHNIQUE`) / 维护铁门入口
- `?start=filter_corridor` — Industrial sand-filter pump corridor / 工业沙缸过滤走廊
- `?start=crt_monitors` — 6-screen 1980s CRT console replaying live pool feeds / 后台 6 台老电视监控墙

---

## Architecture Highlights / 架构亮点

- **Hybrid Offline + Real-Time Global Illumination**:
  - Offline multithreaded C++17 BVH path tracer (`dimillian-studio/baker/path_tracer.cpp`) baking `512×512` 33-chart UV2 lightmaps (`512 spp`, up to 5 bounces) and an `8×4×10` 6-axis directional light-probe volume (`320` probes, `96 spp/dir`) into `public/baked/`.
  - Real-time Three.js WebGL 2 renderer combining baked sky + bounce GI with `4096²` solar shadow maps, `1024²` dynamic flashlight shadows, and instant `G`-key GI toggling.
- **Anti-Sticker Procedural PBR & Specular Puddles**:
  - Only 3 flat seamless albedo base textures (`ceramic`, `concrete_plaster`, `rust_stain`); mortar seams, tile bevels, mineral deposits, water absorption darkening, and planar mirror puddles (`roughness 0.015`, Schlick Fresnel) are computed procedurally in GLSL.
  - Web Worker deterministic scatter of `100,000` ceramic/rubble instances with chunked frustum culling.
- **Bodycam jump** — 3.5 m/s takeoff with 10 m/s² gravity gives 0.61 m of rise in the hall. A 90 ms input buffer and 90 ms grace after leaving a ledge help time jumps. The maintenance lintel and pipe rack limit headroom. Only ground contact triggers steps, with a deeper camera dip and a heavier thud or splash on longer drops.
- **Zero-Asset Procedural Web Audio Soundscape**:
  - Synthesized 52/104 Hz sand-filter pump hum, 39 Hz tank pulsation, pipe flow, water drips, and 5-surface footsteps driven by real post-collision displacement, routed through dual convolution reverbs (`2.55s` pool hall vault ↔ `0.65s` tight filter corridor) with smooth `C¹` threshold blending.
- **Live 6-Screen CRT Security Wall**:
  - Real-time 6-camera offscreen render atlas feeding curved 1980s CRT monitors inside the filter room with scanlines, phosphor bloom, and subtle per-screen sync drift.

---

## Local Development / 本地运行

```bash
npm install
npm run dev
```

Build & verify unit tests (`49/49` Vitest):

```bash
npm run build
npm test
```

Re-bake offline C++17 lightmaps (optional, pre-baked assets are already in `public/baked/`):

```bash
cd dimillian-studio/baker
make
./path_tracer --width 512 --height 512 --spp 512 --bounces 5 --probe-grid 8x4x10 --probe-spp 96 --out-dir ../../public/baked
```

---

## Credits / 致谢

- Architecture methodology & visual inspiration credited to **@Dimillian** (*Afterlight*) and the OpenAI engineering blog post.
- License: [MIT](./LICENSE)
