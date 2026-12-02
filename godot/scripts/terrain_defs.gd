class_name TerrainDefs
extends RefCounted
## Terrain tile types, exactly as used by the JS prototype (src/engine.ts `Terrain`).
## Heights come from engine.ts `terrainHeight()` (rock 3, plateau 2, high 1, land/water 0).
## Colours come from the :root CSS variables in src/style.css.
##
## 'wall' is still in the JS `Terrain` type but the prototype lifts it to land + a wall
## token on load (engine.ts `liftWallTerrain`); no level file contains it. We treat it as
## land and count it in the loader summary so it is never silent.

const TILE_TYPES: Array[String] = ["land", "water", "high", "plateau", "rock"]

## JS terrainHeight(): walkable elevation in whole levels above the land plane.
const LEVEL := {
	"land": 0,
	"water": 0,
	"high": 1,
	"plateau": 2,
	"rock": 3,
}

## JS heights.ts LEVEL_TABLE draws water half a slab below the grass plane.
const WATER_DRAW_OFFSET := -0.5

const COLOR := {
	"land": Color("#5a7c48"),
	"water": Color("#2a4a5c"),
	"high": Color("#8a7348"),
	"plateau": Color("#6a6560"),
	"rock": Color("#524e49"),
}

## World size of one slab (one stacked block) and the hex circumradius (JS size = 1).
const HEX_SIZE := 1.0
const SLAB_HEIGHT := 0.5


static func normalize(t: String) -> String:
	if t == "wall":
		return "land"
	return t if LEVEL.has(t) else ""


## Number of slabs in a tile's stack. A land tile is 1 slab (the base plane);
## level N is N extra slabs on top. Water is a half-height slab.
static func slab_count(t: String) -> int:
	return int(LEVEL[t]) + 1


static func slab_count_for_level(level: int) -> int:
	return maxi(0, level) + 1


## Top surface height in slabs (JS LEVEL_TABLE + 1 base slab).
static func top_in_slabs(t: String) -> float:
	return top_in_slabs_for_level(int(LEVEL[t]), t)


## Prefer explicit JSON height; water still sinks half a slab by type.
static func top_in_slabs_for_level(level: int, t: String) -> float:
	var top := float(level) + 1.0
	if t == "water":
		top += WATER_DRAW_OFFSET
	return top
