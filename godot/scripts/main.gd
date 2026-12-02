extends Node3D
## Step 1 entry point: load ONE level JSON, build stacked hex terrain, frame the camera.
## Optional CLI override:  godot --path godot -- --level=/abs/or/relative/path.json
## Optional capture:       godot --path godot -- --screenshot=/tmp/map.png [--yaw=30] [--pitch=40]

@onready var terrain: HexMap = $Terrain
@onready var cam: Camera3D = $Camera3D


func _ready() -> void:
	var shot := ""
	var yaw_deg := 0.0
	var pitch_deg := -1.0
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--level="):
			terrain.level_path = a.substr(8)
		elif a.begins_with("--screenshot="):
			shot = a.substr(13)
		elif a.begins_with("--yaw="):
			yaw_deg = float(a.substr(6))
		elif a.begins_with("--pitch="):
			pitch_deg = float(a.substr(8))
	if not terrain.load_level():
		return
	cam.frame_bounds(terrain.get_bounds())
	if pitch_deg > 0.0:
		cam.pitch = deg_to_rad(pitch_deg)
	cam.yaw = deg_to_rad(yaw_deg)
	cam._apply()
	var lv := terrain.level
	var s := terrain.summarize()
	print("[map] %s (%s) %dx%d %s hexRadius=%d" % [lv["name"], lv["id"], lv["cols"], lv["rows"], lv["orientation"], lv["hex_radius"]])
	print("[map] cells=%d slabs=%d tile counts=%s stack heights(slabs->cells)=%s" % [s["cells"], s["slabs"], s["counts"], s["stack_heights"]])
	if shot != "":
		await get_tree().process_frame
		await get_tree().process_frame
		await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png(shot)
		print("[map] screenshot saved: ", shot)
		get_tree().quit()
