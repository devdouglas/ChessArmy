class_name LevelLoader
extends RefCounted
## Reads ONE ChessArmy level JSON (public/data/levels/*.json) and returns a plain Dictionary.
## Terrain only. Tokens, armies, AI, texts etc. in the file are deliberately ignored.
##
## JSON keys used (all real, from the JS prototype):
##   id, name        : strings
##   cols, rows      : ints
##   orientation     : "flat" | "pointy"   (JS sanitises anything else to the default, pointy)
##   hexRadius       : int, 0 = full rectangle; >0 = only cells within that hex distance of the
##                     board centre exist (see map.ts / hexDisk)
##   terrain         : terrain[row][col] -> "land"|"water"|"high"|"plateau"|"rock" (|"wall" legacy)
##   height          : optional height[row][col] -> 0..3 walkable elevation (engine.ts terrainHeight).
##                     Prefer this when present; otherwise derive from tile type via TerrainDefs.LEVEL.
##
## Result: {
##   ok: bool, error: String, path: String,
##   id, name, cols, rows, orientation, hex_radius,
##   cells: Array[Dictionary]  # { col, row, type, level, slabs }
##   counts: Dictionary        # tile type -> count
##   skipped: Dictionary       # { off_board: int, unknown_type: int, wall_as_land: int }
## }


static func resolve_path(path: String) -> String:
	if path.begins_with("res://") or path.begins_with("user://"):
		return ProjectSettings.globalize_path(path)
	if path.is_absolute_path():
		return path
	return ProjectSettings.globalize_path("res://").path_join(path).simplify_path()


static func load_level(path: String) -> Dictionary:
	var abs_path := resolve_path(path)
	var fail := func(msg: String) -> Dictionary:
		return {"ok": false, "error": msg, "path": abs_path}

	if not FileAccess.file_exists(abs_path):
		return fail.call("level file not found: %s" % abs_path)
	var text := FileAccess.get_file_as_string(abs_path)
	var json := JSON.new()
	if json.parse(text) != OK:
		return fail.call("JSON parse error line %d: %s" % [json.get_error_line(), json.get_error_message()])
	var d: Variant = json.data
	if typeof(d) != TYPE_DICTIONARY or not (d as Dictionary).has("terrain"):
		return fail.call("not a level file (no 'terrain')")
	var level: Dictionary = d

	var terrain: Array = level["terrain"]
	var rows: int = int(level.get("rows", terrain.size()))
	var cols: int = int(level.get("cols", (terrain[0] as Array).size() if terrain.size() > 0 else 0))
	var orientation: String = "flat" if str(level.get("orientation", "")) == "flat" else "pointy"
	var radius: int = maxi(0, int(level.get("hexRadius", 0)))
	var height_grid: Array = level["height"] if level.get("height") is Array else []

	# Mirrors map.ts: with a radius, cells outside the hex disk around the centre are off-board.
	var has_center := false
	var center := Vector2i.ZERO
	if radius > 0:
		var disk := HexMath.hex_disk(radius, orientation)
		has_center = true
		if disk["cols"] == cols and disk["rows"] == rows:
			center = disk["center"]
		else:
			center = Vector2i((cols - 1) / 2, (rows - 1) / 2)

	var cells: Array[Dictionary] = []
	var counts := {}
	var skipped := {"off_board": 0, "unknown_type": 0, "wall_as_land": 0}
	for row in range(mini(rows, terrain.size())):
		var line: Array = terrain[row]
		var hline: Array = height_grid[row] if row < height_grid.size() and height_grid[row] is Array else []
		for col in range(mini(cols, line.size())):
			if has_center and HexMath.distance(Vector2i(col, row), center, orientation) > radius:
				skipped["off_board"] += 1
				continue
			var raw := str(line[col])
			if raw == "wall":
				skipped["wall_as_land"] += 1
			var t := TerrainDefs.normalize(raw)
			if t == "":
				skipped["unknown_type"] += 1
				push_warning("unknown terrain '%s' at %d,%d (skipped)" % [raw, col, row])
				continue
			var level_n: int = int(TerrainDefs.LEVEL[t])
			if col < hline.size() and (typeof(hline[col]) == TYPE_FLOAT or typeof(hline[col]) == TYPE_INT):
				level_n = clampi(int(hline[col]), 0, 3)
			counts[t] = int(counts.get(t, 0)) + 1
			cells.append({
				"col": col,
				"row": row,
				"type": t,
				"level": level_n,
				"slabs": level_n + 1,
			})

	return {
		"ok": true,
		"error": "",
		"path": abs_path,
		"id": str(level.get("id", "")),
		"name": str(level.get("name", "")),
		"cols": cols,
		"rows": rows,
		"orientation": orientation,
		"hex_radius": radius,
		"cells": cells,
		"counts": counts,
		"skipped": skipped,
	}
