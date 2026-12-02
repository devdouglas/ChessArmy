class_name HexMath
extends RefCounted
## Port of src/hex.ts: offset coords (pointy = odd-r, flat = odd-q), cube distance, hexToPixel.
## JS screen (x, y) maps to Godot ground plane (x, z): JS "up/north" (-y) is Godot -Z, so a
## camera south of the map looking north sees the same layout as the browser prototype.

const SQRT3 := 1.7320508075688772


static func is_flat(orientation: String) -> bool:
	return orientation == "flat"


## Pixel/world centre of an offset hex (JS hexToPixel). Returns Vector2(x, z).
static func hex_to_world(col: int, row: int, size: float, orientation: String) -> Vector2:
	if is_flat(orientation):
		return Vector2(size * 1.5 * col, size * SQRT3 * (row + 0.5 * (col & 1)))
	return Vector2(size * SQRT3 * (col + 0.5 * (row & 1)), size * 1.5 * row)


## Corner i, angle in the x/z plane (JS hexCorners: flat starts at 0 deg, pointy at -30 deg).
static func corner_offset(i: int, size: float, orientation: String) -> Vector2:
	var start := 0.0 if is_flat(orientation) else -30.0
	var a := deg_to_rad(60.0 * i + start)
	return Vector2(cos(a), sin(a)) * size


static func offset_to_cube(col: int, row: int, orientation: String) -> Vector3i:
	if is_flat(orientation):
		var q := col
		var r := row - (col - (col & 1)) / 2
		return Vector3i(q, r, -q - r)
	var q2 := col - (row - (row & 1)) / 2
	return Vector3i(q2, row, -q2 - row)


static func cube_to_offset(c: Vector3i, orientation: String) -> Vector2i:
	if is_flat(orientation):
		return Vector2i(c.x, c.y + (c.x - (c.x & 1)) / 2)
	return Vector2i(c.x + (c.y - (c.y & 1)) / 2, c.y)


static func distance(a: Vector2i, b: Vector2i, orientation: String) -> int:
	var ca := offset_to_cube(a.x, a.y, orientation)
	var cb := offset_to_cube(b.x, b.y, orientation)
	return maxi(maxi(absi(ca.x - cb.x), absi(ca.y - cb.y)), absi(ca.z - cb.z))


## Port of hexDisk(): returns { cols, rows, center }. Used only when level.hexRadius > 0.
static func hex_disk(radius: int, orientation: String) -> Dictionary:
	var raw: Array[Vector2i] = []
	for q in range(-radius, radius + 1):
		var r0 := maxi(-radius, -q - radius)
		var r1 := mini(radius, -q + radius)
		for rr in range(r0, r1 + 1):
			raw.append(cube_to_offset(Vector3i(q, rr, -q - rr), orientation))
	var min_c := 0
	var min_r := 0
	var max_c := 0
	var max_r := 0
	for h in raw:
		min_c = mini(min_c, h.x)
		min_r = mini(min_r, h.y)
		max_c = maxi(max_c, h.x)
		max_r = maxi(max_r, h.y)
	var origin := cube_to_offset(Vector3i.ZERO, orientation)
	return {
		"cols": max_c - min_c + 1,
		"rows": max_r - min_r + 1,
		"center": Vector2i(origin.x - min_c, origin.y - min_r),
	}
