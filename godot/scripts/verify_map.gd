extends SceneTree
## Headless check:  godot --headless --path godot --script res://scripts/verify_map.gd [-- --level=PATH]
## Re-reads the raw JSON independently and compares against what HexMap built.

func _initialize() -> void:
	var path := "../public/data/levels/lvl-mvkwq47l-z7bim.json"
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--level="):
			path = a.substr(8)
	var terrain := HexMap.new()
	root.add_child(terrain)
	var ok := terrain.load_level(path)
	var fails := 0
	if not ok:
		printerr("VERIFY FAIL: load_level false")
		quit(1)
		return
	var lv := terrain.level
	print("level: %s | %s | %dx%d | %s | hexRadius=%d" % [lv["name"], lv["path"], lv["cols"], lv["rows"], lv["orientation"], lv["hex_radius"]])
	# Independent recount straight from the file.
	var raw: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(lv["path"]))
	var exp_counts := {}
	var exp_cells := 0
	var exp_slabs := 0
	for row in raw["terrain"]:
		for t in row:
			exp_counts[t] = int(exp_counts.get(t, 0)) + 1
			exp_cells += 1
			exp_slabs += int(TerrainDefs.LEVEL[t]) + 1
	var s := terrain.summarize()
	print("cells: %d (expected %d)" % [s["cells"], exp_cells])
	print("slabs: %d (expected %d)" % [s["slabs"], exp_slabs])
	print("tile counts: ", s["counts"])
	print("expected   : ", exp_counts)
	print("stack heights (slabs -> cells): ", s["stack_heights"])
	if s["cells"] != exp_cells: fails += 1
	if s["slabs"] != exp_slabs: fails += 1
	for k in exp_counts:
		if int(s["counts"].get(k, 0)) != exp_counts[k]: fails += 1
	# Scene-tree check: real nodes, MeshInstance3D slabs, y positions.
	var hex_nodes := 0
	var slab_nodes := 0
	var tallest := 0.0
	for hexn in terrain.get_children():
		hex_nodes += 1
		for sl in hexn.get_children():
			if sl is MeshInstance3D and (sl as MeshInstance3D).mesh != null:
				slab_nodes += 1
				tallest = maxf(tallest, sl.position.y)
	print("scene nodes: hex=%d slab meshes=%d top slab base y=%.2f" % [hex_nodes, slab_nodes, tallest])
	if hex_nodes != exp_cells: fails += 1
	if slab_nodes != exp_slabs: fails += 1
	# Spot-check positions against JS hexToPixel (flat: x=1.5*col, y=sqrt3*(row+0.5*(col&1))).
	var n: Node3D = terrain.get_node_or_null("Hex_3_2")
	if n:
		var o: String = lv["orientation"]
		var e := HexMath.hex_to_world(3, 2, 1.0, o)
		print("Hex_3_2 pos=%s expected(x,z)=%s type=%s level=%s" % [n.position, e, n.get_meta("tile_type"), n.get_meta("level")])
	var b := terrain.get_bounds()
	print("bounds: pos=%s size=%s" % [b.position, b.size])
	print("VERIFY ", "PASS" if fails == 0 else "FAIL (%d)" % fails)
	quit(0 if fails == 0 else 1)
