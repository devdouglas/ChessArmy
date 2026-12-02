class_name HexMap
extends Node3D
## Builds placeholder 3D terrain from a parsed level (see LevelLoader).
## Every cell becomes a Node3D "Hex_<col>_<row>" holding one MeshInstance3D per stacked slab
## ("Slab_0" is the bottom). Slabs share one ArrayMesh hex prism per (tile type, slab kind).
## No units/tokens/game logic. Blender models will later replace the prism meshes.

@export var level_path: String = "../public/data/levels/lvl-mvkwq47l-z7bim.json"
## Gap (fraction of hex size) between neighbouring prisms so each hex edge reads clearly.
@export var hex_gap: float = 0.03

var level: Dictionary = {}
var _mesh_cache := {}   # "type|half" -> ArrayMesh
var _mat_cache := {}    # "type|dark" -> StandardMaterial3D


func load_level(path: String = level_path) -> bool:
	for c in get_children():
		c.queue_free()
		remove_child(c)
	level = LevelLoader.load_level(path)
	if not level["ok"]:
		push_error(level["error"])
		return false
	var size := TerrainDefs.HEX_SIZE
	var orientation: String = level["orientation"]
	for cell in level["cells"]:
		var col: int = cell["col"]
		var row: int = cell["row"]
		var t: String = cell["type"]
		var p := HexMath.hex_to_world(col, row, size, orientation)
		var root := Node3D.new()
		root.name = "Hex_%d_%d" % [col, row]
		root.position = Vector3(p.x, 0.0, p.y)
		root.set_meta("col", col)
		root.set_meta("row", row)
		root.set_meta("tile_type", t)
		root.set_meta("level", cell["level"])
		add_child(root)
		var slabs: int = cell["slabs"]
		for i in range(slabs):
			var is_top := i == slabs - 1
			var half := t == "water"   # water: single half-height slab, top at -0.5 slab
			var inst := MeshInstance3D.new()
			inst.name = "Slab_%d" % i
			inst.mesh = _hex_prism(t, half)
			inst.material_override = _material(t, not is_top)
			inst.position = Vector3(0.0, i * TerrainDefs.SLAB_HEIGHT, 0.0)
			root.add_child(inst)
	return true


## Axis-aligned bounds of the built terrain (world space, y from 0 to tallest top).
func get_bounds() -> AABB:
	var lo := Vector3(INF, 0.0, INF)
	var hi := Vector3(-INF, 0.0, -INF)
	for cell in level.get("cells", []):
		var p := HexMath.hex_to_world(cell["col"], cell["row"], TerrainDefs.HEX_SIZE, level["orientation"])
		lo.x = minf(lo.x, p.x - TerrainDefs.HEX_SIZE)
		lo.z = minf(lo.z, p.y - TerrainDefs.HEX_SIZE)
		hi.x = maxf(hi.x, p.x + TerrainDefs.HEX_SIZE)
		hi.z = maxf(hi.z, p.y + TerrainDefs.HEX_SIZE)
		hi.y = maxf(hi.y, TerrainDefs.top_in_slabs_for_level(int(cell["level"]), cell["type"]) * TerrainDefs.SLAB_HEIGHT)
	if lo.x == INF:
		return AABB()
	return AABB(lo, hi - lo)


## Stack summary: tile type counts, stack-height histogram, total slab count.
func summarize() -> Dictionary:
	var heights := {}
	var slabs := 0
	for cell in level.get("cells", []):
		heights[cell["slabs"]] = int(heights.get(cell["slabs"], 0)) + 1
		slabs += int(cell["slabs"])
	return {"cells": level.get("cells", []).size(), "slabs": slabs, "stack_heights": heights, "counts": level.get("counts", {})}


func _material(t: String, darker: bool) -> StandardMaterial3D:
	var key := "%s|%s" % [t, darker]
	if _mat_cache.has(key):
		return _mat_cache[key]
	var m := StandardMaterial3D.new()
	var c: Color = TerrainDefs.COLOR[t]
	m.albedo_color = c.darkened(0.22) if darker else c
	m.roughness = 0.9
	_mat_cache[key] = m
	return m


## Hex prism: top cap + 6 side quads (+ bottom cap). Built with SurfaceTool; Godot front faces
## are clockwise when seen from outside, so triangles are emitted in that order.
func _hex_prism(t: String, half: bool) -> ArrayMesh:
	var key := "%s|%s" % [t, half]
	if _mesh_cache.has(key):
		return _mesh_cache[key]
	var orientation: String = level["orientation"]
	var r := TerrainDefs.HEX_SIZE * (1.0 - hex_gap)
	var h := TerrainDefs.SLAB_HEIGHT * (0.5 if half else 1.0)
	var corners: Array[Vector3] = []
	for i in range(6):
		var o := HexMath.corner_offset(i, r, orientation)
		corners.append(Vector3(o.x, 0.0, o.y))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var top := Vector3(0.0, h, 0.0)
	var bot := Vector3.ZERO
	for i in range(6):
		var a: Vector3 = corners[i]
		var b: Vector3 = corners[(i + 1) % 6]
		# Corner angle grows towards +Z (JS y down), i.e. clockwise seen from above (+Y looking
		# down), which is Godot's front-face order for an upward-facing top cap.
		_tri(st, top, a + Vector3(0, h, 0), b + Vector3(0, h, 0), Vector3.UP)
		_tri(st, bot, b, a, Vector3.DOWN)
		var n := ((a + b) * 0.5).normalized()
		var a_t := a + Vector3(0, h, 0)
		var b_t := b + Vector3(0, h, 0)
		_tri(st, a, b_t, a_t, n)
		_tri(st, a, b, b_t, n)
	var mesh := st.commit()
	_mesh_cache[key] = mesh
	return mesh


func _tri(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> void:
	for v in [a, b, c]:
		st.set_normal(n)
		st.add_vertex(v)
