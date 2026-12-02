> Living Godot project is now `~/let-there-be-legions`. This `godot/` folder is the earlier scaffold and is left in place.

# There Will Be Legions: Godot 4 port, step 1 (map only)

Loads ONE level JSON from the JS prototype and renders stacked placeholder hex prisms.
No units, tokens, game logic or Blender models yet.

- Open `godot/project.godot` in Godot 4.4+ (tested on 4.7.2) and press F5.
- Level: `../public/data/levels/lvl-mvkwq47l-z7bim.json` ("Battle of Issus", read in place, not copied).
  Change `level_path` on the `Terrain` node, or run `godot --path godot -- --level=/path/to/level.json`.
- Headless check: `godot --headless --path godot --script res://scripts/verify_map.gd`
- Screenshot: `godot --path godot -- --screenshot=/tmp/map.png [--yaw=-40 --pitch=28]`
- Camera: right-drag orbit, middle-drag pan, wheel zoom, WASD/arrows pan, Q/E orbit, R reset.

## JSON used (real keys)
`id, name, cols, rows, orientation ("flat"|"pointy"), hexRadius, terrain[row][col], height[row][col]`.
Everything else (tokens, armies, texts, AI) is ignored in this step.
Tile types: `land, water, high, plateau, rock` (legacy `wall` is treated as land, as the JS does).

## Height / stacking
Prefer explicit `height[row][col]` (0–3 walkable elevation, same as `engine.ts terrainHeight()`).
If missing, derive from tile type: land/water 0, high 1, plateau 2, rock 3.
Each tile = 1 base slab + `level` extra slabs (land 1, high 2, plateau 3, rock 4 slabs).
Water = one half-height slab (JS `heights.ts` draws water at -0.5). One slab = 0.5 world units.

## Coordinates
Offset coords as in `src/hex.ts`: flat = odd-q, pointy = odd-r, hex size 1.0.
JS pixel (x, y) -> Godot (x, z); north (up) is -Z. Default camera sits south looking north.

## Files
`scripts/terrain_defs.gd` types/heights/colours, `hex_math.gd` port of hex.ts,
`level_loader.gd` JSON parser, `hex_map.gd` builds the 3D stacks, `camera_rig.gd`, `main.gd`,
`verify_map.gd` headless check, `scenes/main.tscn`.
