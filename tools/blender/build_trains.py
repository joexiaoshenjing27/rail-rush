"""
Build aerodynamic curved-roof Subway Train (train.glb) and
Climbable Striped Ramp (train_ramp.glb) matching CONFIG dimensions:
  TRAIN_WIDTH  = 2.15
  TRAIN_HEIGHT = 3.30
  TRAIN_LENGTH = 13.50
  RAMP_LENGTH  = 5.50

Orientation:
  Blender +Y -> glTF -Z -> Babylon -Z (front cab facing approaching player!)
  Blender +Z -> glTF +Y -> Babylon +Y (up)

Run via:
  blender --background --python tools/blender/build_trains.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)

TRAIN_W = 2.15
TRAIN_H = 3.30
TRAIN_L = 13.50
RAMP_L = 5.50


def hex_to_linear_rgba(hex_str: str, alpha: float = 1.0):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0

    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_lin(r), to_lin(g), to_lin(b), alpha)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name: str, hex_str: str, roughness: float = 0.45, metallic: float = 0.15, emissive: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    rgba = hex_to_linear_rgba(hex_str)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emissive > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emissive
    return mat


def create_box(name, size_xyz, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(size_xyz)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.shade_smooth()
        obj.select_set(False)
    return obj


def create_cyl(name, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)
    return obj


def create_extruded_roof(name, width, length, z_base, z_top, mat):
    """Smooth aerodynamic curved roof profile extruded along Y from -length/2 to +length/2."""
    hw = width * 0.5
    hl = length * 0.5
    # Cross-section in XZ (rounded arch top sitting at z_top)
    pts_xz = [
        (-hw, z_base),
        (-hw, z_base + 0.08),
        (-hw + 0.14, z_top - 0.09),
        (-hw + 0.36, z_top - 0.015),
        (0.0, z_top),
        (hw - 0.36, z_top - 0.015),
        (hw - 0.14, z_top - 0.09),
        (hw, z_base + 0.08),
        (hw, z_base),
    ]
    bm = bmesh.new()
    front_v = [bm.verts.new((x, hl, z)) for x, z in pts_xz]
    back_v = [bm.verts.new((x, -hl, z)) for x, z in pts_xz]
    n = len(pts_xz)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((back_v[i], back_v[ni], front_v[ni], front_v[i]))
    bm.faces.new(front_v)
    bm.faces.new(list(reversed(back_v)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = 0.06
    mod.segments = 2
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)
    return obj


def build_train():
    clear_scene()
    print("Building Sculpted Subway Train (train.glb)...")

    m_body = make_mat("tr_body", "#2563eb", roughness=0.45, metallic=0.1)
    m_roof = make_mat("tr_roof", "#cbd5e1", roughness=0.4, metallic=0.3)
    m_dark = make_mat("tr_dark", "#1e293b", roughness=0.5, metallic=0.25)
    m_steel = make_mat("tr_steel", "#475569", roughness=0.45, metallic=0.35)
    m_chrome = make_mat("tr_chrome", "#e2e8f0", roughness=0.25, metallic=0.7)
    m_glass = make_mat("tr_glass", "#0f172a", roughness=0.12, metallic=0.1)
    m_glare = make_mat("tr_glare", "#38bdf8", roughness=0.15, emissive=0.4)
    m_hazard = make_mat("tr_hazard", "#facc15", roughness=0.45)
    m_headlight = make_mat("tr_headlight", "#fef08a", roughness=0.15, emissive=1.8)
    m_taillight = make_mat("tr_taillight", "#ef4444", roughness=0.15, emissive=1.6)
    m_led = make_mat("tr_led", "#38bdf8", roughness=0.2, emissive=1.5)

    w = TRAIN_W
    h = TRAIN_H
    l = TRAIN_L
    hl = l * 0.5

    # 1. Main Body (kept as separate named mesh 'TrainBody' so Train.ts can apply graffiti liveries!)
    chassis_z = 0.46
    roof_base_z = h - 0.42
    body_h = roof_base_z - chassis_z
    body = create_box("TrainBody", (w, l, body_h), loc=(0, 0, chassis_z + body_h * 0.5), mat=m_body, bevel=0.03)

    # Box-project clean UVs onto TrainBody so DynamicTexture graffiti liveries map crisply!
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(body.data)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        for loop in f.loops:
            co = loop.vert.co
            if abs(n.x) >= abs(n.y) and abs(n.x) >= abs(n.z):
                # Side faces: map Y (-hl..hl) -> U (0..1), Z (chassis..roof) -> V (0..1)
                u = (co.y + hl) / l
                v = (co.z - chassis_z) / body_h
            elif abs(n.y) >= abs(n.x) and abs(n.y) >= abs(n.z):
                # Front/Rear faces
                u = (co.x + w * 0.5) / w
                v = (co.z - chassis_z) / body_h
            else:
                u = (co.x + w * 0.5) / w
                v = (co.y + hl) / l
            loop[uv_layer].uv = (u, v)
    bmesh.update_edit_mesh(body.data)
    bpy.ops.object.mode_set(mode="OBJECT")
    body.select_set(False)

    details = []

    # 2. Aerodynamic Curved Roof + Rooftop AC Pods
    details.append(create_extruded_roof("TrainRoof", w + 0.04, l + 0.04, roof_base_z, h, m_roof))
    details.append(create_box("Chassis", (w + 0.06, l + 0.08, 0.24), loc=(0, 0, chassis_z - 0.08), mat=m_dark, bevel=0.02))

    # Side gutters & sliding door seams
    for sx in (-1, 1):
        side_x = sx * (w * 0.5 + 0.015)
        details.append(create_box(f"Gutter_{sx}", (0.04, l + 0.04, 0.06), loc=(side_x, 0, roof_base_z - 0.02), mat=m_chrome, bevel=0.008))
        for dy in (-l * 0.22, l * 0.22):
            details.append(create_box(f"DoorFrame_{sx}_{dy}", (0.03, 1.52, body_h * 0.92), loc=(side_x, dy, chassis_z + body_h * 0.5), mat=m_dark, bevel=0.008))
            details.append(create_box(f"DoorSeam_{sx}_{dy}", (0.045, 0.05, body_h * 0.90), loc=(side_x, dy, chassis_z + body_h * 0.5), mat=m_chrome, bevel=0.005))

    # Low-profile sculpted rooftop AC pods (flush enough for smooth roof running)
    for ay in (-l * 0.25, l * 0.25):
        details.append(create_box(f"ACPod_{ay}", (w * 0.54, 2.25, 0.11), loc=(0, ay, h + 0.045), mat=m_steel, bevel=0.04))
        details.append(create_box(f"ACVent_{ay}", (w * 0.42, 1.85, 0.03), loc=(0, ay, h + 0.10), mat=m_dark, bevel=0.005))

    # 3. Front Cab (+Y -> Babylon -Z) & Rear Cab (-Y -> Babylon +Z)
    for end_dir in (1, -1):
        fy = end_dir * (hl + 0.02)
        is_front = end_dir == 1

        details.append(create_box(f"WFrame_{end_dir}", (w * 0.84, 0.10, 1.02), loc=(0, fy, 2.22), mat=m_dark, bevel=0.02))
        details.append(create_box(f"Wind_{end_dir}", (w * 0.76, 0.06, 0.86), loc=(0, fy + end_dir * 0.028, 2.22), mat=m_glass, bevel=0.01))
        details.append(create_box(f"Mullion_{end_dir}", (0.075, 0.09, 0.90), loc=(0, fy + end_dir * 0.032, 2.22), mat=m_dark, bevel=0.008))
        details.append(create_box(f"Glare1_{end_dir}", (0.14, 0.02, 0.72), loc=(-0.42, fy + end_dir * 0.062, 2.24), rot=(0, 0.26, 0), mat=m_glare, bevel=0.003))
        details.append(create_box(f"Glare2_{end_dir}", (0.065, 0.02, 0.62), loc=(-0.22, fy + end_dir * 0.062, 2.24), rot=(0, 0.26, 0), mat=m_chrome, bevel=0.003))

        if is_front:
            for wx in (-0.36, 0.36):
                details.append(create_box(f"Wiper_{wx}", (0.035, 0.03, 0.44), loc=(wx, fy + 0.068, 2.02), rot=(0, -0.26, 0), mat=m_dark, bevel=0.005))

        # Destination LED bar
        details.append(create_box(f"LedBox_{end_dir}", (w * 0.58, 0.09, 0.20), loc=(0, fy, 2.84), mat=m_dark, bevel=0.015))
        details.append(create_box(f"LedGlow_{end_dir}", (w * 0.48, 0.05, 0.09), loc=(0, fy + end_dir * 0.032, 2.84), mat=m_led, bevel=0.006))

        # Recessed Chrome-Bezel Headlights / Tail Lights
        for sx in (-1, 1):
            details.append(create_cyl(f"Bezel_{end_dir}_{sx}", 0.18, 0.10, loc=(sx * 0.62, fy + end_dir * 0.02, 1.08), rot=(math.pi * 0.5, 0, 0), mat=m_chrome, verts=14))
            details.append(create_cyl(f"Lens_{end_dir}_{sx}", 0.125, 0.06, loc=(sx * 0.62, fy + end_dir * 0.055, 1.08), rot=(math.pi * 0.5, 0, 0), mat=(m_headlight if is_front else m_taillight), verts=14))
            details.append(create_box(f"Marker_{end_dir}_{sx}", (0.14, 0.06, 0.10), loc=(sx * 0.88, fy + end_dir * 0.02, 1.38), mat=m_taillight, bevel=0.01))

        # Chrome-trimmed Bumper, Hazard Stripe, Coupler & Cowcatcher
        details.append(create_box(f"Bumper_{end_dir}", (w + 0.10, 0.24, 0.26), loc=(0, fy + end_dir * 0.09, 0.52), mat=m_dark, bevel=0.025))
        details.append(create_box(f"BChrome_{end_dir}", (w + 0.04, 0.05, 0.065), loc=(0, fy + end_dir * 0.20, 0.61), mat=m_chrome, bevel=0.008))
        details.append(create_box(f"BStripe_{end_dir}", (w * 0.86, 0.04, 0.085), loc=(0, fy + end_dir * 0.205, 0.50), mat=m_hazard, bevel=0.006))
        details.append(create_cyl(f"Coupler_{end_dir}", 0.125, 0.36, loc=(0, fy + end_dir * 0.25, 0.52), rot=(math.pi * 0.5, 0, 0), mat=m_chrome, verts=12))
        details.append(create_box(f"Cow_{end_dir}", (w * 0.88, 0.15, 0.26), loc=(0, fy + end_dir * 0.07, 0.24), rot=(end_dir * -0.28, 0, 0), mat=m_dark, bevel=0.015))

    # 4. Chunky Undercarriage Bogies & Hubbed Steel Wheels
    for by in (-l * 0.32, l * 0.32):
        details.append(create_box(f"Bogie_{by}", (w * 0.86, 2.4, 0.24), loc=(0, by, 0.25), mat=m_dark, bevel=0.02))
        for wy in (-0.74, 0.74):
            for sx in (-1, 1):
                details.append(create_cyl(f"Wheel_{by}_{wy}_{sx}", 0.23, 0.15, loc=(sx * 0.72, by + wy, 0.23), rot=(0, math.pi * 0.5, 0), mat=m_steel, verts=16))
                details.append(create_cyl(f"Hub_{by}_{wy}_{sx}", 0.10, 0.18, loc=(sx * 0.72, by + wy, 0.23), rot=(0, math.pi * 0.5, 0), mat=m_chrome, verts=12))

    # Join static details into one mesh for fewer draw calls while keeping TrainBody separate
    bpy.ops.object.select_all(action="DESELECT")
    for d in details:
        d.select_set(True)
    bpy.context.view_layer.objects.active = details[0]
    bpy.ops.object.join()
    detail_mesh = bpy.context.active_object
    detail_mesh.name = "TrainDetails"

    out_path = os.path.join(OUT_DIR, "train.glb")
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    detail_mesh.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")


def build_train_ramp():
    clear_scene()
    print("Building Climbable Striped Train Ramp (train_ramp.glb)...")

    m_steel = make_mat("rmp_steel", "#475569", roughness=0.5, metallic=0.35)
    m_dark = make_mat("rmp_dark", "#1e293b", roughness=0.55, metallic=0.25)
    m_yellow = make_mat("rmp_yellow", "#facc15", roughness=0.42)

    hw = TRAIN_W * 0.47
    h = TRAIN_H
    rl = RAMP_L

    # Wedge in Blender coords:
    #   y = rl (glTF -rl -> Babylon -rl = bottom entry facing player)
    #   y = 0  (glTF 0   -> Babylon 0   = top meeting train front)
    bm = bmesh.new()
    v0 = bm.verts.new((-hw, rl, 0.0))
    v1 = bm.verts.new((hw, rl, 0.0))
    v2 = bm.verts.new((hw, 0.0, 0.0))
    v3 = bm.verts.new((-hw, 0.0, 0.0))
    v4 = bm.verts.new((-hw, 0.0, h))
    v5 = bm.verts.new((hw, 0.0, h))
    bm.faces.new((v0, v1, v5, v4))  # sloped deck
    bm.faces.new((v3, v4, v5, v2))  # back vertical wall
    bm.faces.new((v0, v4, v3))      # left side
    bm.faces.new((v1, v2, v5))      # right side
    bm.faces.new((v0, v3, v2, v1))  # bottom
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("RampWedge")
    bm.to_mesh(mesh)
    bm.free()
    wedge = bpy.data.objects.new("RampWedge", mesh)
    bpy.context.collection.objects.link(wedge)
    wedge.data.materials.append(m_steel)

    parts = [wedge]
    slope_angle = math.atan2(h, rl)
    slope_dist = math.hypot(h, rl)

    # Alternating yellow & dark hazard tread bars stepping up the slope
    treads = 7
    for i in range(treads):
        frac = (i + 0.5) / treads
        parts.append(
            create_box(
                f"Tread_{i}",
                (TRAIN_W * 0.86, 0.44, 0.055),
                loc=(0, rl * (1.0 - frac), frac * h + 0.025),
                rot=(-slope_angle, 0, 0),
                mat=(m_yellow if i % 2 == 0 else m_dark),
                bevel=0.01,
            )
        )

    # Yellow tubular safety guardrails & dark posts along both sides
    for sx in (-1, 1):
        parts.append(
            create_box(
                f"GuardRail_{sx}",
                (0.095, slope_dist, 0.12),
                loc=(sx * (TRAIN_W * 0.46), rl * 0.5, h * 0.5 + 0.24),
                rot=(-slope_angle, 0, 0),
                mat=m_yellow,
                bevel=0.02,
            )
        )
        for pfrac in (0.18, 0.52, 0.86):
            parts.append(
                create_box(
                    f"Post_{sx}_{pfrac}",
                    (0.08, 0.08, 0.28),
                    loc=(sx * (TRAIN_W * 0.46), rl * (1.0 - pfrac), pfrac * h + 0.13),
                    mat=m_dark,
                    bevel=0.01,
                )
            )

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ramp_mesh = bpy.context.active_object
    ramp_mesh.name = "TrainRamp"

    out_path = os.path.join(OUT_DIR, "train_ramp.glb")
    bpy.ops.object.select_all(action="DESELECT")
    ramp_mesh.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")


if __name__ == "__main__":
    build_train()
    build_train_ramp()
    print("Train & Ramp built successfully.")
