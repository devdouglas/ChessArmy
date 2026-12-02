extends Camera3D
## Simple map camera. Auto-frames the terrain, from the south looking north (like the browser view).
## Right-mouse drag = orbit, middle-mouse drag (or Shift+right drag) = pan, wheel = zoom.
## Keys: arrows/WASD pan, Q/E orbit, R reset.

var target := Vector3.ZERO
var distance := 20.0
var yaw := 0.0                       # 0 = camera south of target looking north (-Z)
var pitch := deg_to_rad(55.0)        # angle above the ground plane
var _home := {}


func frame_bounds(b: AABB) -> void:
	target = b.get_center()
	target.y = b.size.y * 0.5
	var extent := maxf(b.size.x, b.size.z)
	distance = extent * 1.05 / tan(deg_to_rad(fov) * 0.5) * 0.55 + b.size.y
	_home = {"target": target, "distance": distance, "yaw": 0.0, "pitch": pitch}
	yaw = 0.0
	_apply()


func _apply() -> void:
	var dir := Vector3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
	global_position = target + dir * distance
	look_at(target, Vector3.UP)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		var m := event as InputEventMouseMotion
		if m.button_mask & MOUSE_BUTTON_MASK_MIDDLE or (m.button_mask & MOUSE_BUTTON_MASK_RIGHT and m.shift_pressed):
			var right := global_transform.basis.x
			var fwd := Vector3(-global_transform.basis.z.x, 0.0, -global_transform.basis.z.z).normalized()
			target += (-right * m.relative.x + fwd * m.relative.y) * distance * 0.0015
			_apply()
		elif m.button_mask & MOUSE_BUTTON_MASK_RIGHT:
			yaw -= m.relative.x * 0.005
			pitch = clampf(pitch + m.relative.y * 0.005, deg_to_rad(10.0), deg_to_rad(89.0))
			_apply()
	elif event is InputEventMouseButton and event.pressed:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP:
			distance = maxf(3.0, distance * 0.9)
			_apply()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			distance = minf(200.0, distance * 1.1)
			_apply()


func _process(delta: float) -> void:
	var move := Vector2.ZERO
	if Input.is_key_pressed(KEY_LEFT) or Input.is_key_pressed(KEY_A): move.x -= 1
	if Input.is_key_pressed(KEY_RIGHT) or Input.is_key_pressed(KEY_D): move.x += 1
	if Input.is_key_pressed(KEY_UP) or Input.is_key_pressed(KEY_W): move.y -= 1
	if Input.is_key_pressed(KEY_DOWN) or Input.is_key_pressed(KEY_S): move.y += 1
	var turn := 0.0
	if Input.is_key_pressed(KEY_Q): turn -= 1.0
	if Input.is_key_pressed(KEY_E): turn += 1.0
	if Input.is_key_pressed(KEY_R) and not _home.is_empty():
		target = _home["target"]; distance = _home["distance"]; yaw = _home["yaw"]; pitch = _home["pitch"]
		_apply()
	elif move != Vector2.ZERO or turn != 0.0:
		var right := global_transform.basis.x
		var fwd := Vector3(-global_transform.basis.z.x, 0.0, -global_transform.basis.z.z).normalized()
		target += (right * move.x - fwd * -move.y) * distance * 0.6 * delta
		yaw += turn * 1.5 * delta
		_apply()
