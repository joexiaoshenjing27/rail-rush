"""
Build 6 distinct, high-craft, Subway-Surfers-inspired stylized 3D cartoon
characters in Blender 5.x with custom sculpted silhouettes, crisp beveled
streetwear, iconic back-view accessories, expressive faces, smooth armature
skinning, and 9 Bézier NLA animations:
  kai.glb, mia.glb, leo.glb, hana.glb, zoe.glb, rex.glb

Run via:
  blender --background --python tools/blender/build_characters.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)

CHARACTERS = [
    {
        "id": "kai",
        "jacket": "#2563eb",     # Electric Cobalt Hoodie/Vest
        "inner": "#f8fafc",      # Crisp White Tee
        "pants": "#1e3a5f",      # Street Denim Blue
        "skin": "#ffd2ae",
        "cap": "#ef4444",        # Classic Crimson Snapback
        "shoes": "#facc15",      # Bright Yellow Hi-Tops
        "accent": "#38bdf8",     # Cyan Neon Accents
        "iris": "#0284c7",
        "hair": "#3b2314",
        "pack": "#dc2626",
    },
    {
        "id": "mia",
        "jacket": "#ec4899",     # Hot Pink Cropped Bomber
        "inner": "#fef08a",      # Pastel Lemon Tee
        "pants": "#1e1b4b",      # Deep Indigo Skirt/Leggings
        "skin": "#ffd7b8",
        "cap": "#22d3ee",        # Neon Cyan Cat-Ear Headphones
        "shoes": "#f43f5e",      # Berry Platform Sneakers
        "accent": "#22d3ee",     # Electric Aqua
        "iris": "#9333ea",
        "hair": "#7c3aed",       # Vibrant Violet Twin Ponytails
        "pack": "#facc15",
    },
    {
        "id": "leo",
        "jacket": "#16a34a",     # Emerald Varsity Jacket
        "inner": "#f8fafc",      # Cream Sleeves & Collar
        "pants": "#1f2937",      # Charcoal Cargo Joggers
        "skin": "#e2a87b",
        "cap": "#f97316",        # Vivid Orange Slouchy Beanie
        "shoes": "#fb923c",      # Retro Orange High-Tops
        "accent": "#facc15",     # Gold Chain & Stripes
        "iris": "#15803d",
        "hair": "#1c1917",       # Braided Locs
        "pack": "#334155",       # Boombox Pack
    },
    {
        "id": "hana",
        "jacket": "#f472b6",     # Sakura Street Haori
        "inner": "#1e1b4b",      # Indigo Street Underlayer
        "pants": "#0f172a",      # Sleek Tech Shorts/Leggings
        "skin": "#ffe4ce",
        "cap": "#ffffff",        # Kitsune Fox Mask Accent
        "shoes": "#f43f5e",      # Red-White Street Boots
        "accent": "#fde047",     # Gold Obi & Hairpins
        "iris": "#e11d48",
        "hair": "#1e1b4b",       # Midnight Blue Twin Buns
        "pack": "#ef4444",
    },
    {
        "id": "zoe",
        "jacket": "#18181b",     # Punk Black Moto Jacket
        "inner": "#ef4444",      # Crimson Graphic Tee & Scarf
        "pants": "#334155",      # Washed Slate Street Jeans
        "skin": "#fbcba8",
        "cap": "#a855f7",        # Tilted Street Beret / Bucket
        "shoes": "#f97316",      # Flame Orange Skate Shoes
        "accent": "#a855f7",     # Neon Purple Trim
        "iris": "#10b981",
        "hair": "#be123c",       # Ruby Asymmetrical Bob
        "pack": "#22d3ee",       # Cruiser Skateboard Deck
    },
    {
        "id": "rex",
        "jacket": "#f97316",     # Streetwear Safety-Orange Puffer Vest
        "inner": "#334155",      # Titanium Chassis
        "pants": "#1e293b",      # Articulated Dark Exo-Legs
        "skin": "#e2e8f0",       # Glossy Pearl-White Bot Shell
        "cap": "#0f172a",        # Visor Glass
        "shoes": "#38bdf8",      # Plasma Thruster Boots
        "accent": "#22d3ee",     # Glowing Cyan LED Optics
        "iris": "#22d3ee",
        "hair": "#475569",
        "pack": "#0284c7",       # Twin Thruster Pack
    },
]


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


def make_mat(name: str, hex_str: str, roughness: float = 0.45, metallic: float = 0.0, emissive: float = 0.0):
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


def apply_smooth(obj, subsurf_levels: int = 0, bevel_w: float = 0.0):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if bevel_w > 0.0:
        bm = obj.modifiers.new(name="Bevel", type="BEVEL")
        bm.width = bevel_w
        bm.segments = 2
        bpy.ops.object.modifier_apply(modifier=bm.name)
    if subsurf_levels > 0:
        sm = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        sm.levels = subsurf_levels
        sm.render_levels = subsurf_levels
        bpy.ops.object.modifier_apply(modifier=sm.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)


def create_box(name, size_xyz, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.018, subsurf=0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(size_xyz)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=subsurf, bevel_w=bevel)
    return obj


def create_cyl(name, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, verts=16, subsurf=0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=subsurf)
    return obj


def create_sphere(name, radius, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None, segs=16, rings=10, subsurf=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=subsurf)
    return obj


def create_torus(name, major_r, minor_r, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, maj_seg=22, min_seg=10):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r,
        minor_radius=minor_r,
        major_segments=maj_seg,
        minor_segments=min_seg,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, 0)
    return obj


def create_lathe_mesh(name, profile_rz, segments=18, scale_xyz=(1.0, 1.0, 1.0), loc=(0, 0, 0), mat=None, subsurf=1, front_flat=0.0):
    """Smooth revolved solid around Z. Optional front_flat flattens/shapes -Y front face subtly."""
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        ring = []
        for i in range(segments):
            ang = (i / segments) * math.tau
            vx = math.cos(ang) * r * scale_xyz[0]
            vy = math.sin(ang) * r * scale_xyz[1]
            if front_flat > 0 and vy < 0:
                vy *= (1.0 - front_flat)
            v = bm.verts.new((vx, vy, z * scale_xyz[2]))
            ring.append(v)
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(segments):
            ni = (i + 1) % segments
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=subsurf)
    return obj


def create_hair_strand(name, pts_xyz_r, mat=None, segs=10):
    """Build a sculpted sweeping hair lock/ponytail/scarf along a 3D spine of (x, y, z, rx, ry)."""
    bm = bmesh.new()
    rings = []
    n = len(pts_xyz_r)
    for idx, (px, py, pz, rx, ry) in enumerate(pts_xyz_r):
        # Compute tangent
        p_cur = Vector((px, py, pz))
        if idx == 0:
            tang = (Vector(pts_xyz_r[1][:3]) - p_cur).normalized()
        elif idx == n - 1:
            tang = (p_cur - Vector(pts_xyz_r[idx - 1][:3])).normalized()
        else:
            tang = (Vector(pts_xyz_r[idx + 1][:3]) - Vector(pts_xyz_r[idx - 1][:3])).normalized()
        if tang.length < 1e-4:
            tang = Vector((0, 0, -1))
        up_ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
        side = tang.cross(up_ref).normalized()
        ortho = side.cross(tang).normalized()

        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            pt = p_cur + side * (math.cos(a) * rx) + ortho * (math.sin(a) * ry)
            ring.append(bm.verts.new(pt))
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=1)
    return obj


def create_curved_visor(name, inner_r, outer_r, width_angle_rad, thickness, loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    """Crisp sculpted baseball cap flat/curved brim (NOT a squished sphere!)."""
    bm = bmesh.new()
    steps = 12
    top_in, top_out, bot_in, bot_out = [], [], [], []
    for i in range(steps + 1):
        t = i / steps
        ang = -width_angle_rad * 0.5 + t * width_angle_rad
        # Slight upward curve on brim edges
        dip = -0.012 * math.cos(ang * 1.4)
        # Brim protrudes along +Y (backward) before rot
        xi, yi = math.sin(ang) * inner_r, math.cos(ang) * inner_r
        xo, yo = math.sin(ang) * outer_r, math.cos(ang) * outer_r
        top_in.append(bm.verts.new((xi, yi, thickness * 0.5)))
        top_out.append(bm.verts.new((xo, yo, thickness * 0.5 + dip)))
        bot_in.append(bm.verts.new((xi, yi, -thickness * 0.5)))
        bot_out.append(bm.verts.new((xo, yo, -thickness * 0.5 + dip)))

    for i in range(steps):
        bm.faces.new((top_in[i], top_out[i], top_out[i + 1], top_in[i + 1]))
        bm.faces.new((bot_in[i + 1], bot_out[i + 1], bot_out[i], bot_in[i]))
        bm.faces.new((top_out[i], bot_out[i], bot_out[i + 1], top_out[i + 1]))
        bm.faces.new((bot_in[i], top_in[i], top_in[i + 1], bot_in[i + 1]))
    bm.faces.new((top_in[0], bot_in[0], bot_out[0], top_out[0]))
    bm.faces.new((top_out[-1], bot_out[-1], bot_in[-1], top_in[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.select_set(False)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=1)
    return obj


def create_sculpted_head(name, mat, is_female=False):
    """Stylized Subway-Surfers-like anime/cartoon head with gentle V-chin, cute cheeks & smooth cranium."""
    bm = bmesh.new()
    # Profile from chin (z=1.47) up to crown (z=1.96)
    rings_spec = [
        # (z, rx, ry_front, ry_back, y_shift)
        (1.475, 0.035, 0.045, 0.030, -0.025),
        (1.505, 0.115 if is_female else 0.130, 0.145, 0.105, -0.020),
        (1.565, 0.188 if is_female else 0.198, 0.205, 0.175, -0.012),
        (1.645, 0.228 if is_female else 0.236, 0.228, 0.215, -0.004),
        (1.740, 0.238, 0.228, 0.232,  0.004),
        (1.835, 0.222, 0.210, 0.224,  0.008),
        (1.905, 0.168, 0.160, 0.174,  0.010),
        (1.950, 0.082, 0.080, 0.088,  0.010),
        (1.965, 0.015, 0.015, 0.015,  0.010),
    ]
    segs = 20
    rings = []
    for z, rx, ry_f, ry_b, ysh in rings_spec:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            cx, sy = math.cos(a), math.sin(a)
            ry = ry_f if sy < 0 else ry_b
            ring.append(bm.verts.new((cx * rx, sy * ry + ysh, z)))
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    apply_smooth(obj, subsurf_levels=1)
    return obj


def create_chunky_sneaker(prefix, fx, m_shoe, m_white, m_accent, m_dark, add_rigid_fn, foot_bone):
    """Sculpted Subway Surfers chunky skate hi-top sneaker sitting cleanly at Z=0.0."""
    # 1. Oversized chunky beveled flat rubber outsole (iconic big Subway Surfers skate shoes!)
    sole = create_box(
        f"{prefix}_Sole",
        (0.285, 0.50, 0.082),
        loc=(fx, -0.085, 0.042),
        mat=m_white,
        bevel=0.026,
        subsurf=0,
    )
    add_rigid_fn(sole, foot_bone)

    # Dark rubber outsole tread strip at very bottom
    tread = create_box(
        f"{prefix}_Tread",
        (0.276, 0.485, 0.024),
        loc=(fx, -0.085, 0.012),
        mat=m_dark,
        bevel=0.008,
        subsurf=0,
    )
    add_rigid_fn(tread, foot_bone)

    # 2. Main chunky sneaker body (slanted toe + high ankle counter)
    upper_rear = create_box(
        f"{prefix}_UpperRear",
        (0.258, 0.29, 0.165),
        loc=(fx, -0.02, 0.145),
        mat=m_shoe,
        bevel=0.038,
        subsurf=0,
    )
    add_rigid_fn(upper_rear, foot_bone)

    upper_toe = create_box(
        f"{prefix}_UpperToe",
        (0.222, 0.21, 0.095),
        loc=(fx, -0.175, 0.105),
        rot=(math.radians(10), 0, 0),
        mat=m_shoe,
        bevel=0.034,
        subsurf=0,
    )
    add_rigid_fn(upper_toe, foot_bone)

    # White rubber skate toe bumper cap
    toe_cap = create_box(
        f"{prefix}_ToeCap",
        (0.228, 0.10, 0.072),
        loc=(fx, -0.25, 0.078),
        mat=m_white,
        bevel=0.028,
        subsurf=0,
    )
    add_rigid_fn(toe_cap, foot_bone)

    # Side racing stripe accent on both sides of shoe
    for side in (-1, 1):
        stripe = create_box(
            f"{prefix}_Stripe_{side}",
            (0.02, 0.22, 0.042),
            loc=(fx + side * 0.108, -0.06, 0.125),
            rot=(math.radians(-12), 0, 0),
            mat=m_accent,
            bevel=0.008,
        )
        add_rigid_fn(stripe, foot_bone)

    # High-top padded ankle collar & tongue
    collar = create_torus(
        f"{prefix}_Collar",
        0.098,
        0.032,
        loc=(fx, 0.005, 0.205),
        scale=(1.0, 1.15, 0.9),
        mat=m_accent,
        maj_seg=16,
        min_seg=8,
    )
    add_rigid_fn(collar, foot_bone)

    tongue = create_box(
        f"{prefix}_Tongue",
        (0.135, 0.048, 0.12),
        loc=(fx, -0.095, 0.21),
        rot=(math.radians(-22), 0, 0),
        mat=m_white,
        bevel=0.016,
    )
    add_rigid_fn(tongue, foot_bone)

    # Crisp white shoelaces
    for idx, (ly, lz) in enumerate([(-0.115, 0.192), (-0.155, 0.168), (-0.195, 0.145)]):
        lace = create_box(
            f"{prefix}_Lace_{idx}",
            (0.13, 0.022, 0.016),
            loc=(fx, ly, lz),
            mat=m_white,
            bevel=0.006,
        )
        add_rigid_fn(lace, foot_bone)


def create_tapered_limb(name, profile_rz, x_pos, mat, segs=14):
    """Continuous limb along Z from custom (radius, z) profile for baggy pants or athletic sleeves."""
    return create_lathe_mesh(name, profile_rz, segments=segs, loc=(x_pos, 0.0, 0.0), mat=mat, subsurf=0)


def set_bone_weights_rigid(obj, bone_name: str):
    vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    idx = [v.index for v in obj.data.vertices]
    vg.add(idx, 1.0, "REPLACE")


def set_bone_weights_z_blend(obj, zones):
    for _, bname in zones:
        if not obj.vertex_groups.get(bname):
            obj.vertex_groups.new(name=bname)
    mat_w = obj.matrix_world
    for v in obj.data.vertices:
        wz = (mat_w @ v.co).z
        if wz <= zones[0][0]:
            obj.vertex_groups[zones[0][1]].add([v.index], 1.0, "REPLACE")
        elif wz >= zones[-1][0]:
            obj.vertex_groups[zones[-1][1]].add([v.index], 1.0, "REPLACE")
        else:
            for i in range(len(zones) - 1):
                z0, b0 = zones[i]
                z1, b1 = zones[i + 1]
                if z0 <= wz <= z1:
                    t = (wz - z0) / max(1e-5, (z1 - z0))
                    s = t * t * (3.0 - 2.0 * t)
                    obj.vertex_groups[b0].add([v.index], 1.0 - s, "REPLACE")
                    obj.vertex_groups[b1].add([v.index], s, "REPLACE")
                    break


def build_armature(name: str):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(bname, head, tail, parent_name=None, roll=0.0):
        b = eb.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent_name:
            b.parent = eb[parent_name]
        return b

    # Blender Z-up, facing -Y (glTF +Z forward, +Y up)
    add_bone("hips", (0, 0, 0.82), (0, 0, 0.94))
    add_bone("spine", (0, 0, 0.94), (0, 0, 1.10), "hips")
    add_bone("chest", (0, 0, 1.10), (0, 0, 1.38), "spine")
    add_bone("neck", (0, 0, 1.38), (0, 0, 1.48), "chest")
    add_bone("head", (0, 0, 1.48), (0, 0, 1.94), "neck")

    for side_label, sx in [("L", 1.0), ("R", -1.0)]:
        add_bone(f"upperArm.{side_label}", (sx * 0.27, 0, 1.33), (sx * 0.28, 0, 1.08), "chest")
        add_bone(f"foreArm.{side_label}", (sx * 0.28, 0, 1.08), (sx * 0.28, 0, 0.84), f"upperArm.{side_label}")
        add_bone(f"hand.{side_label}", (sx * 0.28, 0, 0.84), (sx * 0.28, 0, 0.72), f"foreArm.{side_label}")

        add_bone(f"thigh.{side_label}", (sx * 0.145, 0, 0.80), (sx * 0.145, 0, 0.45), "hips")
        add_bone(f"shin.{side_label}", (sx * 0.145, 0, 0.45), (sx * 0.145, 0, 0.14), f"thigh.{side_label}")
        add_bone(f"foot.{side_label}", (sx * 0.145, 0, 0.14), (sx * 0.145, -0.22, 0.06), f"shin.{side_label}")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def pose_reset(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.location = Vector((0, 0, 0))
        pb.rotation_euler = Euler((0, 0, 0), "XYZ")
        pb.scale = Vector((1, 1, 1))


def key_all(arm_obj, frame: int):
    for pb in arm_obj.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        if pb.name == "hips":
            pb.keyframe_insert(data_path="location", frame=frame)
            pb.keyframe_insert(data_path="scale", frame=frame)


def set_rot(arm_obj, bname: str, rx_deg: float, ry_deg: float = 0.0, rz_deg: float = 0.0):
    pb = arm_obj.pose.bones[bname]
    pb.rotation_euler = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ")


def bake_nla_action(arm_obj, anim_name: str, start_frame: int, end_frame: int, key_fn):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    action = bpy.data.actions.new(name=anim_name)
    arm_obj.animation_data.action = action
    pose_reset(arm_obj)
    key_fn(arm_obj)
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = anim_name
    strip = track.strips.new(anim_name, start_frame, action)
    strip.action_frame_start = start_frame
    strip.action_frame_end = end_frame
    arm_obj.animation_data.action = None


def create_character_animations(arm_obj):
    """9 smooth Bézier NLA AnimationGroups with biomechanical 8-phase street sprint."""
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    # 1. IDLE (60 frames — true confident Subway Surfers street stance with attitude!)
    def anim_idle(arm):
        frames = [1, 16, 31, 46, 61]
        for idx, f in enumerate(frames):
            t = (idx / 4.0) * math.tau
            breath = math.sin(t)
            sway = math.sin(t * 0.5)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0.03 + sway * 0.018, 0, -0.025 + breath * 0.022))
            set_rot(arm, "hips", 4, -18 + sway * 5, -4)
            set_rot(arm, "spine", breath * 2.0, 8, 3)
            set_rot(arm, "chest", breath * 2.5, 10 - sway * 4, 2)
            set_rot(arm, "head", -2 + math.sin(t) * 3, 10 + math.sin(t) * 10, -4 + math.sin(t) * 3)
            set_rot(arm, "upperArm.L", 16 + breath * 4, 0, 26 + breath * 3)
            set_rot(arm, "foreArm.L", -52 - breath * 6, 0, -10)
            set_rot(arm, "upperArm.R", -24 - breath * 4, 0, -28 - breath * 3)
            set_rot(arm, "foreArm.R", -64 + breath * 6, 0, 12)
            set_rot(arm, "thigh.L", -16, 6, 7)
            set_rot(arm, "shin.L", 22, 0, 0)
            set_rot(arm, "foot.L", -6, 0, 0)
            set_rot(arm, "thigh.R", 8, -8, -6)
            set_rot(arm, "shin.R", 10, 0, 0)
            set_rot(arm, "foot.R", -10, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Idle", 1, 61, anim_idle)

    # 2. RUN (24 frames @ 30fps = 0.80s — 8-phase energetic parkour sprint)
    def anim_run(arm):
        leg_table = [
            (-0.04, -56,  10, -18),
            (-0.09, -24,  34,   0),
            (-0.01,   4,  12,   2),
            ( 0.08,  42,  10,  34),
            ( 0.04,  32,  94,  18),
            (-0.05,   4, 112,   4),
            ( 0.03, -44,  86, -12),
            ( 0.06, -62,  34, -20),
        ]
        arm_table = [
            ( 44, -68),
            ( 18, -76),
            (-16, -86),
            (-52, -98),
            (-42, -94),
            (  2, -82),
            ( 38, -72),
            ( 52, -64),
        ]
        n = len(leg_table)
        for step in range(n + 1):
            i = step % n
            opp = (i + n // 2) % n
            f = 1 + step * 3
            phase = (step / n) * math.tau
            s = math.sin(phase)

            bob_l, th_l, sh_l, ft_l = leg_table[i]
            bob_r, th_r, sh_r, ft_r = leg_table[opp]
            ua_l, fa_l = arm_table[i]
            ua_r, fa_r = arm_table[opp]
            bounce = (bob_l + bob_r) * 0.55

            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((s * 0.025, 0, bounce))
            set_rot(arm, "hips", 6, s * 9, s * 4)
            set_rot(arm, "spine", 5, -s * 7, -s * 2)
            set_rot(arm, "chest", 6, -s * 12, -s * 2)
            set_rot(arm, "neck", -6, s * 4, 0)
            set_rot(arm, "head", -10, s * 6, 0)

            set_rot(arm, "thigh.L", th_l, 0, 2)
            set_rot(arm, "shin.L", sh_l, 0, 0)
            set_rot(arm, "foot.L", ft_l, 0, 0)

            set_rot(arm, "thigh.R", th_r, 0, -2)
            set_rot(arm, "shin.R", sh_r, 0, 0)
            set_rot(arm, "foot.R", ft_r, 0, 0)

            set_rot(arm, "upperArm.L", ua_l, 0, 12)
            set_rot(arm, "foreArm.L", fa_l, 0, -6)
            set_rot(arm, "upperArm.R", ua_r, 0, -12)
            set_rot(arm, "foreArm.R", fa_r, 0, 6)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Run", 1, 25, anim_run)

    # 3. JUMP
    def anim_jump(arm):
        for f, lift in [(1, 0.0), (8, 1.0), (20, 0.85)]:
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.06 * lift))
            set_rot(arm, "hips", 10 * lift, -6 * lift, 0)
            set_rot(arm, "spine", 5 * lift, 4 * lift, 0)
            set_rot(arm, "chest", 5 * lift, 6 * lift, 0)
            set_rot(arm, "head", -8 * lift, 0, 0)
            set_rot(arm, "upperArm.L", -72 * lift, 0, 24 * lift)
            set_rot(arm, "foreArm.L", -52 * lift, 0, 0)
            set_rot(arm, "upperArm.R", 40 * lift, 0, -24 * lift)
            set_rot(arm, "foreArm.R", -68 * lift, 0, 0)
            set_rot(arm, "thigh.L", -68 * lift, 0, 3)
            set_rot(arm, "shin.L", 92 * lift, 0, 0)
            set_rot(arm, "foot.L", 16 * lift, 0, 0)
            set_rot(arm, "thigh.R", 30 * lift, 0, -3)
            set_rot(arm, "shin.R", 54 * lift, 0, 0)
            set_rot(arm, "foot.R", 25 * lift, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Jump", 1, 20, anim_jump)

    # 4. FLIP
    def anim_flip(arm):
        for step in range(5):
            f = 1 + step * 6
            ang = step * 90.0
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.1))
            set_rot(arm, "hips", ang, 0, 0)
            set_rot(arm, "spine", 22, 0, 0)
            set_rot(arm, "chest", 22, 0, 0)
            set_rot(arm, "head", 16, 0, 0)
            set_rot(arm, "upperArm.L", -72, 0, 14)
            set_rot(arm, "foreArm.L", -92, 0, 0)
            set_rot(arm, "upperArm.R", -72, 0, -14)
            set_rot(arm, "foreArm.R", -92, 0, 0)
            set_rot(arm, "thigh.L", -86, 0, 4)
            set_rot(arm, "shin.L", 115, 0, 0)
            set_rot(arm, "thigh.R", -82, 0, -4)
            set_rot(arm, "shin.R", 110, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Flip", 1, 25, anim_flip)

    # 5. ROLL
    def anim_roll(arm):
        for step in range(5):
            f = 1 + step * 4.5
            ang = step * 90.0
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, -0.32))
            set_rot(arm, "hips", ang, 0, 0)
            set_rot(arm, "spine", 26, 0, 0)
            set_rot(arm, "chest", 28, 0, 0)
            set_rot(arm, "head", 22, 0, 0)
            set_rot(arm, "upperArm.L", -75, 0, 14)
            set_rot(arm, "foreArm.L", -96, 0, -14)
            set_rot(arm, "upperArm.R", -75, 0, -14)
            set_rot(arm, "foreArm.R", -96, 0, 14)
            set_rot(arm, "thigh.L", -92, 0, 5)
            set_rot(arm, "shin.L", 122, 0, 0)
            set_rot(arm, "thigh.R", -92, 0, -5)
            set_rot(arm, "shin.R", 122, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Roll", 1, 19, anim_roll)

    # 6. HOVERBOARD
    def anim_hoverboard(arm):
        for step in range(5):
            f = 1 + step * 7.5
            t = (step / 4.0) * math.tau
            sway = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.12 + sway * 0.04))
            set_rot(arm, "hips", 6, -38, sway * 4)
            set_rot(arm, "spine", 4, 10, 0)
            set_rot(arm, "chest", 4, 12, -sway * 3)
            set_rot(arm, "head", -4, 18, 0)
            set_rot(arm, "upperArm.L", -8, 0, 52 + sway * 6)
            set_rot(arm, "foreArm.L", -26, 0, 0)
            set_rot(arm, "upperArm.R", 8, 0, -52 - sway * 6)
            set_rot(arm, "foreArm.R", -26, 0, 0)
            set_rot(arm, "thigh.L", -22, 0, 12)
            set_rot(arm, "shin.L", 34, 0, 0)
            set_rot(arm, "foot.L", -12, 0, 0)
            set_rot(arm, "thigh.R", 14, 0, -12)
            set_rot(arm, "shin.R", 26, 0, 0)
            set_rot(arm, "foot.R", -14, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Hoverboard", 1, 31, anim_hoverboard)

    # 7. JETPACK
    def anim_jetpack(arm):
        for step in range(5):
            f = 1 + step * 7.5
            t = (step / 4.0) * math.tau
            bob = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.08 * bob))
            set_rot(arm, "hips", 32, 0, bob * 3)
            set_rot(arm, "spine", 8, 0, 0)
            set_rot(arm, "chest", 6, 0, 0)
            set_rot(arm, "neck", -14, 0, 0)
            set_rot(arm, "head", -22, 0, 0)
            set_rot(arm, "upperArm.L", 38, 0, 24)
            set_rot(arm, "foreArm.L", -18, 0, 0)
            set_rot(arm, "upperArm.R", 38, 0, -24)
            set_rot(arm, "foreArm.R", -18, 0, 0)
            set_rot(arm, "thigh.L", 16 + bob * 4, 0, 4)
            set_rot(arm, "shin.L", 26, 0, 0)
            set_rot(arm, "foot.L", 28, 0, 0)
            set_rot(arm, "thigh.R", 6 - bob * 4, 0, -4)
            set_rot(arm, "shin.R", 16, 0, 0)
            set_rot(arm, "foot.R", 22, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Jetpack", 1, 31, anim_jetpack)

    # 8. STUMBLE
    def anim_stumble(arm):
        for step in range(5):
            f = 1 + step * 4.5
            t = (step / 4.0) * math.tau
            w = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((w * 0.08, 0, -0.05))
            set_rot(arm, "hips", 16 + w * 12, w * 16, w * 14)
            set_rot(arm, "chest", 6, -w * 18, -w * 10)
            set_rot(arm, "head", -8, w * 14, 0)
            set_rot(arm, "upperArm.L", -45 + w * 40, 0, 55)
            set_rot(arm, "foreArm.L", -40, 0, 0)
            set_rot(arm, "upperArm.R", -45 - w * 40, 0, -55)
            set_rot(arm, "foreArm.R", -40, 0, 0)
            set_rot(arm, "thigh.L", -w * 48, 0, 6)
            set_rot(arm, "shin.L", 45, 0, 0)
            set_rot(arm, "thigh.R", w * 48, 0, -6)
            set_rot(arm, "shin.R", 45, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Stumble", 1, 19, anim_stumble)

    # 9. CAUGHT
    def anim_caught(arm):
        for f, p in [(1, 0.0), (10, 0.8), (24, 1.0)]:
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0.1 * p, -0.45 * p))
            set_rot(arm, "hips", -78 * p, 12 * p, 14 * p)
            set_rot(arm, "spine", -14 * p, 0, 0)
            set_rot(arm, "chest", -14 * p, 0, 0)
            set_rot(arm, "head", 18 * p, -16 * p, 12 * p)
            set_rot(arm, "upperArm.L", -95 * p, 0, 32 * p)
            set_rot(arm, "foreArm.L", -35 * p, 0, 0)
            set_rot(arm, "upperArm.R", -80 * p, 0, -32 * p)
            set_rot(arm, "foreArm.R", -42 * p, 0, 0)
            set_rot(arm, "thigh.L", -32 * p, 0, 8 * p)
            set_rot(arm, "shin.L", 52 * p, 0, 0)
            set_rot(arm, "thigh.R", -16 * p, 0, -8 * p)
            set_rot(arm, "shin.R", 34 * p, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Caught", 1, 24, anim_caught)

    bpy.ops.object.mode_set(mode="OBJECT")


def build_human_face(cid, m_skin, m_eye_w, m_iris, m_pupil, m_dark, m_hair, m_mouth, m_cheek, add_rigid, is_female=False):
    """Build crisp, charming Subway-Surfers-grade cartoon face on sculpted head."""
    head_obj = create_sculpted_head("Head", m_skin, is_female=is_female)
    add_rigid(head_obj, "head")

    # Tucked stylized ears & subtle flush cheek tint
    for sx in (-1, 1):
        ear = create_sphere(f"Ear_{sx}", 0.046, scale=(0.52, 0.70, 1.08), loc=(sx * 0.230, 0.015, 1.695), mat=m_skin)
        add_rigid(ear, "head")
        blush = create_sphere(f"Blush_{sx}", 0.036, scale=(1.1, 0.14, 0.48), loc=(sx * 0.128, -0.198, 1.635), mat=m_cheek)
        add_rigid(blush, "head")

    # Cute upturned cartoon nose
    nose = create_sphere("Nose", 0.026, scale=(0.95, 1.15, 0.78), loc=(0, -0.232, 1.672), mat=m_skin)
    add_rigid(nose, "head")

    # Big vibrant expressive almond eyes with dark upper lashline + dual catchlights
    for sx in (-1, 1):
        ex = sx * 0.092
        ez = 1.725
        # Dark upper eyeliner/lash arch
        lash = create_box(
            f"Lash_{sx}",
            (0.115, 0.032, 0.026),
            loc=(ex, -0.208, ez + 0.048),
            rot=(0, sx * -0.10, sx * -0.16),
            mat=m_dark,
            bevel=0.008,
        )
        add_rigid(lash, "head")

        # Sclera, vibrant iris, pupil, dual specular shines
        sclera = create_sphere(f"EyeW_{sx}", 0.056, scale=(0.95, 0.42, 1.12), loc=(ex, -0.202, ez), mat=m_eye_w)
        add_rigid(sclera, "head")
        iris = create_sphere(f"Iris_{sx}", 0.041, scale=(0.92, 0.42, 1.10), loc=(ex - sx * 0.004, -0.218, ez - 0.002), mat=m_iris)
        add_rigid(iris, "head")
        pupil = create_sphere(f"Pupil_{sx}", 0.024, scale=(0.90, 0.42, 1.05), loc=(ex - sx * 0.004, -0.227, ez - 0.002), mat=m_pupil)
        add_rigid(pupil, "head")
        shine1 = create_sphere(f"ShineA_{sx}", 0.013, loc=(ex - 0.016, -0.238, ez + 0.022), mat=m_eye_w)
        add_rigid(shine1, "head")
        shine2 = create_sphere(f"ShineB_{sx}", 0.007, loc=(ex + 0.014, -0.237, ez - 0.016), mat=m_eye_w)
        add_rigid(shine2, "head")

        # Expressive sculpted eyebrow
        brow = create_box(
            f"Brow_{sx}",
            (0.098, 0.026, 0.024 if not is_female else 0.017),
            loc=(ex, -0.205, ez + 0.088),
            rot=(0, sx * 0.14, sx * -0.18),
            mat=m_hair,
            bevel=0.007,
        )
        add_rigid(brow, "head")

    # Bright confident street grin (white teeth peek + warm smile arch)
    mouth_bg = create_box("MouthBg", (0.088, 0.024, 0.026), loc=(0, -0.208, 1.592), mat=m_mouth, bevel=0.009)
    add_rigid(mouth_bg, "head")
    teeth = create_box("Teeth", (0.068, 0.022, 0.013), loc=(0, -0.214, 1.599), mat=m_eye_w, bevel=0.004)
    add_rigid(teeth, "head")


def build_character(char_cfg):
    clear_scene()
    cid = char_cfg["id"]
    is_female = cid in ("mia", "hana", "zoe")
    is_bot = cid == "rex"
    print(f"Building stylized character: {cid}...")

    # Stylized vibrant materials (clean matte-satin finish so colors pop in Babylon.js)
    m_jacket = make_mat(f"{cid}_jacket", char_cfg["jacket"], roughness=0.48)
    m_inner = make_mat(f"{cid}_inner", char_cfg["inner"], roughness=0.52)
    m_pants = make_mat(f"{cid}_pants", char_cfg["pants"], roughness=0.56)
    m_skin = make_mat(f"{cid}_skin", char_cfg["skin"], roughness=0.38 if is_bot else 0.48, metallic=0.15 if is_bot else 0.0)
    m_cap = make_mat(f"{cid}_cap", char_cfg["cap"], roughness=0.45)
    m_shoes = make_mat(f"{cid}_shoes", char_cfg["shoes"], roughness=0.40)
    m_accent = make_mat(f"{cid}_accent", char_cfg["accent"], roughness=0.36, emissive=(1.2 if is_bot else 0.0))
    m_pack = make_mat(f"{cid}_pack", char_cfg["pack"], roughness=0.46)
    m_white = make_mat(f"{cid}_white", "#f8fafc", roughness=0.42)
    m_dark = make_mat(f"{cid}_dark", "#18181b", roughness=0.48)
    m_metal = make_mat(f"{cid}_metal", "#cbd5e1", roughness=0.28, metallic=0.65)
    m_gold = make_mat(f"{cid}_gold", "#facc15", roughness=0.25, metallic=0.72)
    m_eye_w = make_mat(f"{cid}_eyew", "#ffffff", roughness=0.14)
    m_iris = make_mat(f"{cid}_iris", char_cfg["iris"], roughness=0.18)
    m_pupil = make_mat(f"{cid}_pupil", "#09090b", roughness=0.10)
    m_hair = make_mat(f"{cid}_hair", char_cfg["hair"], roughness=0.48)
    m_mouth = make_mat(f"{cid}_mouth", "#b91c1c", roughness=0.42)
    m_cheek = make_mat(f"{cid}_cheek", "#fda4af", roughness=0.55)
    m_glow = make_mat(f"{cid}_glow", char_cfg["accent"], roughness=0.18, emissive=1.6)

    arm_obj = build_armature(f"{cid}_armature")
    parts = []

    def add_rigid(obj, bone_name):
        set_bone_weights_rigid(obj, bone_name)
        parts.append(obj)

    def add_blended(obj, zones):
        set_bone_weights_z_blend(obj, zones)
        parts.append(obj)

    # =========================================================================
    # 1. SLIM ATHLETIC TORSO + CHARACTER-UNIQUE STREET OUTERWEAR & BACKPACK
    # =========================================================================
    # Pelvis & waist belt
    pelvis = create_box("Pelvis", (0.37, 0.25, 0.16), loc=(0, 0, 0.82), mat=m_pants, bevel=0.045)
    add_rigid(pelvis, "hips")

    belt = create_box("Belt", (0.39, 0.27, 0.055), loc=(0, 0, 0.90), mat=m_dark, bevel=0.016)
    add_rigid(belt, "hips")
    buckle = create_box("BeltBuckle", (0.085, 0.035, 0.062), loc=(0, -0.138, 0.90), mat=m_gold, bevel=0.01)
    add_rigid(buckle, "hips")

    # Inner sleek torso core (V-tapered athletic silhouette, NOT a bowling pin!)
    if is_female:
        torso_prof = [
            (0.02, 0.89), (0.165, 0.91), (0.155, 1.02),
            (0.195, 1.18), (0.210, 1.31), (0.135, 1.38), (0.02, 1.39),
        ]
    else:
        torso_prof = [
            (0.02, 0.89), (0.190, 0.91), (0.198, 1.04),
            (0.228, 1.22), (0.238, 1.33), (0.148, 1.39), (0.02, 1.40),
        ]
    torso_core = create_lathe_mesh(
        "TorsoCore",
        torso_prof,
        18,
        scale_xyz=(1.08, 0.78, 1.0),
        mat=(m_inner if cid in ("zoe", "rex") else m_jacket),
        subsurf=1,
    )
    add_blended(torso_core, [(0.90, "hips"), (1.03, "spine"), (1.18, "chest")])

    # Per-character signature outfit & back gear!
    if cid == "kai":
        # Authentic Subway Surfers Pullover Street Hoodie + Kangaroo Pocket + Ribbed Hem + Draped Hood + Spray-Can Pack!
        hoodie_hem = create_torus("HoodieHem", 0.205, 0.034, loc=(0, 0, 0.92), scale=(1.08, 0.80, 1.0), mat=m_white, maj_seg=18, min_seg=8)
        add_rigid(hoodie_hem, "spine")
        pocket = create_box("KangarooPkt", (0.28, 0.095, 0.14), loc=(0, -0.155, 1.02), mat=m_jacket, bevel=0.032)
        add_rigid(pocket, "spine")
        chest_stripe = create_box("ChestStripe", (0.36, 0.045, 0.075), loc=(0, -0.168, 1.22), mat=m_white, bevel=0.016)
        add_rigid(chest_stripe, "chest")
        chest_accent = create_box("ChestAccent", (0.14, 0.052, 0.055), loc=(0, -0.175, 1.22), mat=m_accent, bevel=0.012)
        add_rigid(chest_accent, "chest")
        for sx in (-1, 1):
            cord = create_cyl(f"Cord_{sx}", 0.012, 0.012, 0.16, loc=(sx * 0.055, -0.182, 1.28), mat=m_white, verts=8)
            add_rigid(cord, "chest")
        collar = create_torus("Collar", 0.135, 0.042, loc=(0, 0.0, 1.385), rot=(math.radians(-8), 0, 0), mat=m_jacket, maj_seg=18, min_seg=8)
        add_rigid(collar, "chest")
        hood = create_box("DrapedHood", (0.30, 0.18, 0.15), loc=(0, 0.185, 1.34), rot=(math.radians(18), 0, 0), mat=m_jacket, bevel=0.046)
        add_rigid(hood, "chest")

        # Crisp rectangular skater backpack + neon cyan spray-paint can peeking out side pocket!
        pack = create_box("SkatePack", (0.31, 0.16, 0.36), loc=(0, 0.24, 1.14), mat=m_pack, bevel=0.036)
        add_rigid(pack, "chest")
        pack_front = create_box("PackPocket", (0.24, 0.075, 0.16), loc=(0, 0.325, 1.05), mat=m_dark, bevel=0.022)
        add_rigid(pack_front, "chest")
        pack_patch = create_box("PackPatch", (0.14, 0.02, 0.055), loc=(0, 0.365, 1.07), mat=m_accent, bevel=0.006)
        add_rigid(pack_patch, "chest")
        pack_handle = create_torus("PackHandle", 0.048, 0.014, loc=(0, 0.24, 1.34), rot=(0, math.pi * 0.5, 0), mat=m_dark, maj_seg=12, min_seg=6)
        add_rigid(pack_handle, "chest")
        # Spray paint canister on right side of backpack
        can_body = create_cyl("SprayCan", 0.036, 0.036, 0.15, loc=(-0.175, 0.24, 1.15), mat=m_accent, verts=12)
        add_rigid(can_body, "chest")
        can_cap = create_cyl("SprayCap", 0.026, 0.022, 0.035, loc=(-0.175, 0.24, 1.24), mat=m_shoes, verts=10)
        add_rigid(can_cap, "chest")
        for sx in (-1, 1):
            strap = create_box(f"Strap_{sx}", (0.048, 0.28, 0.036), loc=(sx * 0.155, 0.04, 1.36), mat=m_dark, bevel=0.01)
            add_rigid(strap, "chest")

    elif cid == "mia":
        # Cropped Hot-Pink Bomber Jacket + Pleated Street Skirt + Cute Star Mini-Backpack
        bomber_hem = create_torus("BomberHem", 0.178, 0.028, loc=(0, 0, 1.02), scale=(1.06, 0.78, 1.0), mat=m_white, maj_seg=18, min_seg=8)
        add_rigid(bomber_hem, "spine")
        zipper = create_box("Zipper", (0.024, 0.022, 0.34), loc=(0, -0.155, 1.19), mat=m_accent, bevel=0.006)
        add_rigid(zipper, "chest")
        collar = create_torus("BomberCollar", 0.118, 0.030, loc=(0, 0, 1.375), mat=m_white, maj_seg=18, min_seg=8)
        add_rigid(collar, "chest")

        # Flared pleated street skirt around hips
        skirt = create_cyl("StreetSkirt", 0.285, 0.185, 0.25, loc=(0, 0, 0.78), scale=(1.02, 0.82, 1.0), mat=m_pants, verts=18, subsurf=0)
        add_rigid(skirt, "hips")
        skirt_trim = create_torus("SkirtTrim", 0.268, 0.016, loc=(0, 0, 0.67), scale=(1.02, 0.82, 1.0), mat=m_accent, maj_seg=20, min_seg=8)
        add_rigid(skirt_trim, "hips")

        # Cute compact neon-yellow street mini-pack with cyan star wing accents on back
        mini_pack = create_box("MiniPack", (0.24, 0.13, 0.27), loc=(0, 0.21, 1.15), mat=m_pack, bevel=0.038)
        add_rigid(mini_pack, "chest")
        star_badge = create_box("StarBadge", (0.11, 0.028, 0.11), loc=(0, 0.28, 1.16), rot=(0, math.radians(45), 0), mat=m_accent, bevel=0.01)
        add_rigid(star_badge, "chest")
        for sx in (-1, 1):
            wing = create_box(f"Wing_{sx}", (0.11, 0.024, 0.065), loc=(sx * 0.16, 0.24, 1.22), rot=(0, sx * -0.35, sx * 0.25), mat=m_white, bevel=0.01)
            add_rigid(wing, "chest")

    elif cid == "leo":
        # Oversized Emerald Varsity Letterman Jacket + Chunky Gold Chain + Retro Boombox Backpack!
        hem = create_torus("VarsityHem", 0.205, 0.032, loc=(0, 0, 0.91), scale=(1.06, 0.78, 1.0), mat=m_accent, maj_seg=18, min_seg=8)
        add_rigid(hem, "spine")
        collar = create_torus("VarsityCollar", 0.132, 0.036, loc=(0, 0, 1.385), mat=m_accent, maj_seg=18, min_seg=8)
        add_rigid(collar, "chest")
        # Button placket & gold chain necklace
        placket = create_box("Placket", (0.036, 0.024, 0.42), loc=(0, -0.17, 1.15), mat=m_inner, bevel=0.008)
        add_rigid(placket, "chest")
        chain = create_torus("GoldChain", 0.135, 0.018, loc=(0, -0.055, 1.32), rot=(math.radians(42), 0, 0), mat=m_gold, maj_seg=18, min_seg=8)
        add_rigid(chain, "chest")
        pendant = create_box("Pendant", (0.058, 0.02, 0.058), loc=(0, -0.175, 1.21), rot=(0, math.radians(45), 0), mat=m_gold, bevel=0.008)
        add_rigid(pendant, "chest")

        # Iconic Retro Boombox strapped horizontally across back!
        boom = create_box("Boombox", (0.44, 0.15, 0.23), loc=(0, 0.245, 1.16), rot=(0, math.radians(-10), 0), mat=m_pack, bevel=0.025)
        add_rigid(boom, "chest")
        for sx in (-1, 1):
            speaker = create_cyl(f"Speaker_{sx}", 0.075, 0.075, 0.03, loc=(sx * 0.13, 0.32, 1.16 - sx * 0.022), rot=(math.pi * 0.5, 0, 0), mat=m_dark, verts=16)
            add_rigid(speaker, "chest")
            ring = create_torus(f"SpkRing_{sx}", 0.075, 0.014, loc=(sx * 0.13, 0.33, 1.16 - sx * 0.022), rot=(math.pi * 0.5, 0, 0), mat=m_accent, maj_seg=16, min_seg=6)
            add_rigid(ring, "chest")
        eq_bar = create_box("BoomEQ", (0.11, 0.022, 0.048), loc=(0, 0.325, 1.19), rot=(0, math.radians(-10), 0), mat=m_glow, bevel=0.005)
        add_rigid(eq_bar, "chest")
        handle = create_box("BoomHandle", (0.24, 0.03, 0.028), loc=(0, 0.245, 1.31), rot=(0, math.radians(-10), 0), mat=m_metal, bevel=0.008)
        add_rigid(handle, "chest")

    elif cid == "hana":
        # Harajuku Street Haori Kimono-Jacket + Gold Obi Sash with Crisp Back Bow!
        obi = create_box("ObiSash", (0.37, 0.26, 0.115), loc=(0, 0, 0.96), mat=m_accent, bevel=0.024)
        add_rigid(obi, "spine")
        # Crisp sculpted Obi Bow on the back (+Y)
        bow_knot = create_box("ObiKnot", (0.09, 0.08, 0.095), loc=(0, 0.17, 0.98), mat=m_shoes, bevel=0.02)
        add_rigid(bow_knot, "spine")
        for sx in (-1, 1):
            loop = create_box(f"ObiLoop_{sx}", (0.16, 0.075, 0.11), loc=(sx * 0.11, 0.18, 0.99), rot=(0, sx * 0.18, sx * -0.22), mat=m_accent, bevel=0.026)
            add_rigid(loop, "spine")
            ribbon = create_box(f"ObiTail_{sx}", (0.075, 0.035, 0.22), loc=(sx * 0.075, 0.175, 0.84), rot=(math.radians(12), sx * -0.18, 0), mat=m_shoes, bevel=0.012)
            add_rigid(ribbon, "hips")
        # Haori lapel collar trim
        for sx in (-1, 1):
            lapel = create_box(f"Lapel_{sx}", (0.055, 0.04, 0.38), loc=(sx * 0.065, -0.148, 1.19), rot=(0, sx * 0.22, 0), mat=m_white, bevel=0.012)
            add_rigid(lapel, "chest")
        # Pleated dark tech skirt
        skirt = create_cyl("HanaSkirt", 0.26, 0.175, 0.22, loc=(0, 0, 0.78), scale=(1.02, 0.82, 1.0), mat=m_inner, verts=16)
        add_rigid(skirt, "hips")

    elif cid == "zoe":
        # Punk Black Leather Moto Jacket + Silver Studs + Crimson Scarf + Mini Skateboard on Back!
        for sx in (-1, 1):
            jpanel = create_box(f"MotoPanel_{sx}", (0.135, 0.20, 0.39), loc=(sx * 0.125, 0.015, 1.15), mat=m_jacket, bevel=0.028)
            add_blended(jpanel, [(0.95, "spine"), (1.16, "chest")])
            stud = create_cyl(f"Stud_{sx}", 0.022, 0.005, 0.032, loc=(sx * 0.24, 0.0, 1.38), rot=(0, sx * 0.3, 0), mat=m_metal, verts=8)
            add_rigid(stud, "chest")
        jback = create_box("MotoBack", (0.35, 0.11, 0.39), loc=(0, 0.11, 1.15), mat=m_jacket, bevel=0.028)
        add_blended(jback, [(0.95, "spine"), (1.16, "chest")])
        scarf_ring = create_torus("ScarfNeck", 0.132, 0.042, loc=(0, -0.01, 1.375), mat=m_inner, maj_seg=18, min_seg=8)
        add_rigid(scarf_ring, "chest")
        # Flowing graffiti scarf tail down left back
        scarf_tail = create_hair_strand(
            "ScarfTail",
            [(0.09, 0.14, 1.34, 0.048, 0.022), (0.14, 0.22, 1.18, 0.055, 0.020), (0.18, 0.27, 0.98, 0.060, 0.016)],
            mat=m_inner,
            segs=8,
        )
        add_rigid(scarf_tail, "chest")

        # Cruiser Skateboard strapped diagonally across her back!
        deck = create_box("BackDeck", (0.20, 0.036, 0.66), loc=(0, 0.21, 1.18), rot=(0, math.radians(-24), 0), mat=m_pack, bevel=0.016)
        add_rigid(deck, "chest")
        deck_stripe = create_box("DeckStripe", (0.07, 0.042, 0.56), loc=(0, 0.215, 1.18), rot=(0, math.radians(-24), 0), mat=m_accent, bevel=0.008)
        add_rigid(deck_stripe, "chest")
        for dz in (-0.20, 0.20):
            dx = -dz * math.sin(math.radians(-24))
            zz = 1.18 + dz * math.cos(math.radians(-24))
            for wx in (-0.075, 0.075):
                whl = create_cyl(f"SkWheel_{dz}_{wx}", 0.034, 0.034, 0.032, loc=(dx + wx, 0.255, zz), rot=(0, math.pi * 0.5, 0), mat=m_shoes, verts=12)
                add_rigid(whl, "chest")

    elif cid == "rex":
        # Streetwear Orange Puffer Vest over Dark Robot Torso + Twin Glowing Plasma Thruster Pack!
        for rz in (1.00, 1.12, 1.24, 1.34):
            puff = create_box(f"Puff_{rz}", (0.42, 0.28, 0.105), loc=(0, 0.005, rz), mat=m_jacket, bevel=0.034)
            add_blended(puff, [(0.94, "spine"), (1.16, "chest")])
        chest_core = create_cyl("BotCore", 0.068, 0.068, 0.04, loc=(0, -0.145, 1.20), rot=(math.pi * 0.5, 0, 0), mat=m_glow, verts=16)
        add_rigid(chest_core, "chest")
        collar = create_torus("PuffCollar", 0.145, 0.042, loc=(0, 0, 1.39), mat=m_dark, maj_seg=18, min_seg=8)
        add_rigid(collar, "chest")

        # Twin sleek plasma thruster backpack
        pack_frame = create_box("BotPack", (0.30, 0.13, 0.30), loc=(0, 0.22, 1.18), mat=m_dark, bevel=0.025)
        add_rigid(pack_frame, "chest")
        for sx in (-1, 1):
            pod = create_cyl(f"ThrPod_{sx}", 0.068, 0.056, 0.32, loc=(sx * 0.11, 0.265, 1.17), mat=m_pack, verts=14)
            add_rigid(pod, "chest")
            nozzle = create_cyl(f"ThrNoz_{sx}", 0.055, 0.042, 0.06, loc=(sx * 0.11, 0.265, 0.99), mat=m_glow, verts=12)
            add_rigid(nozzle, "chest")

    # =========================================================================
    # 2. NECK, HEAD, EXPRESSIVE FACE & ICONIC CHARACTER HAIR/HEADGEAR
    # =========================================================================
    neck_obj = create_cyl("Neck", 0.068, 0.064, 0.16, loc=(0, 0, 1.43), mat=(m_dark if is_bot else m_skin), verts=14)
    add_blended(neck_obj, [(1.38, "chest"), (1.44, "neck"), (1.50, "head")])

    if is_bot:
        # Rex: Sleek Glossy Rounded Visor-Bot Head with Glowing LED Happy Eyes (^ ^) & Antenna Ear-Pods!
        bot_head = create_box("BotHead", (0.44, 0.39, 0.39), loc=(0, 0.0, 1.72), mat=m_skin, bevel=0.105, subsurf=1)
        add_rigid(bot_head, "head")
        visor_screen = create_box("BotVisor", (0.37, 0.14, 0.24), loc=(0, -0.155, 1.725), mat=m_cap, bevel=0.048, subsurf=0)
        add_rigid(visor_screen, "head")
        # Glowing cyan cheerful LED optics (^ ^) + smile bar
        for sx in (-1, 1):
            led_l = create_box(f"LedEyeA_{sx}", (0.055, 0.02, 0.022), loc=(sx * 0.088 - 0.018, -0.226, 1.745), rot=(0, math.radians(32), 0), mat=m_glow, bevel=0.005)
            add_rigid(led_l, "head")
            led_r = create_box(f"LedEyeB_{sx}", (0.055, 0.02, 0.022), loc=(sx * 0.088 + 0.018, -0.226, 1.745), rot=(0, math.radians(-32), 0), mat=m_glow, bevel=0.005)
            add_rigid(led_r, "head")
            # Ear-pod & neon antenna
            pod = create_cyl(f"EarPod_{sx}", 0.082, 0.082, 0.07, loc=(sx * 0.235, 0.0, 1.72), rot=(0, math.pi * 0.5, 0), mat=m_jacket, verts=16)
            add_rigid(pod, "head")
            pod_ring = create_torus(f"EarRing_{sx}", 0.068, 0.014, loc=(sx * 0.27, 0.0, 1.72), rot=(0, math.pi * 0.5, 0), mat=m_glow, maj_seg=14, min_seg=6)
            add_rigid(pod_ring, "head")
            ant = create_cyl(f"Ant_{sx}", 0.014, 0.008, 0.16, loc=(sx * 0.235, 0.02, 1.86), rot=(math.radians(-12), sx * -0.18, 0), mat=m_metal, verts=8)
            add_rigid(ant, "head")
            tip = create_sphere(f"AntTip_{sx}", 0.026, loc=(sx * 0.26, 0.04, 1.94), mat=m_glow)
            add_rigid(tip, "head")
        led_smile = create_box("LedSmile", (0.095, 0.02, 0.022), loc=(0, -0.226, 1.662), mat=m_glow, bevel=0.006)
        add_rigid(led_smile, "head")
        crest = create_box("BotCrest", (0.10, 0.28, 0.055), loc=(0, 0.02, 1.93), mat=m_jacket, bevel=0.018)
        add_rigid(crest, "head")
    else:
        build_human_face(cid, m_skin, m_eye_w, m_iris, m_pupil, m_dark, m_hair, m_mouth, m_cheek, add_rigid, is_female=is_female)

        # Base sculpted hair cap covering the back & sides smoothly
        hair_cap = create_sphere("HairCap", 0.246, scale=(1.01, 1.03, 0.88), loc=(0, 0.032, 1.79), mat=m_hair, segs=18, rings=12, subsurf=1)
        add_rigid(hair_cap, "head")

        if cid == "kai":
            # Crisp Backward Red Snapback Cap + Curved Flat Brim + Sculpted Sweeping Skater Bangs
            dome = create_sphere("CapDome", 0.254, scale=(1.02, 1.04, 0.72), loc=(0, 0.015, 1.875), rot=(math.radians(6), math.radians(3), 0), mat=m_cap, subsurf=1)
            add_rigid(dome, "head")
            cap_band = create_torus("CapBand", 0.238, 0.022, loc=(0, 0.015, 1.835), rot=(math.radians(6), math.radians(3), 0), mat=m_white)
            add_rigid(cap_band, "head")
            cap_btn = create_sphere("CapBtn", 0.032, loc=(0, 0.015, 2.055), mat=m_white)
            add_rigid(cap_btn, "head")
            # True sculpted curved flat brim facing backward (+Y)!
            brim = create_curved_visor("CapBrim", 0.165, 0.365, math.radians(118), 0.022, loc=(0, 0.06, 1.835), rot=(math.radians(-6), 0, 0), mat=m_cap)
            add_rigid(brim, "head")
            # Stylish sweeping front skater hair bangs
            for pts in [
                [(0.02, -0.18, 1.87, 0.055, 0.035), (0.09, -0.24, 1.82, 0.045, 0.026), (0.14, -0.23, 1.75, 0.018, 0.014)],
                [(-0.04, -0.18, 1.87, 0.058, 0.036), (-0.11, -0.24, 1.81, 0.046, 0.026), (-0.15, -0.22, 1.74, 0.018, 0.014)],
                [(0.15, -0.11, 1.83, 0.045, 0.030), (0.21, -0.13, 1.76, 0.035, 0.022), (0.22, -0.10, 1.69, 0.014, 0.012)],
                [(-0.15, -0.11, 1.83, 0.045, 0.030), (-0.21, -0.13, 1.76, 0.035, 0.022), (-0.22, -0.10, 1.69, 0.014, 0.012)],
            ]:
                strand = create_hair_strand(f"KaiBang_{len(parts)}", pts, mat=m_hair)
                add_rigid(strand, "head")

        elif cid == "mia":
            # Glossy Violet Twin Curved Ponytails + Glowing Cyan Cat-Ear Headphones!
            for sx in (-1, 1):
                # Sweeping tapered ponytail flowing cleanly behind shoulders
                pony = create_hair_strand(
                    f"Ponytail_{sx}",
                    [
                        (sx * 0.21, 0.10, 1.84, 0.058, 0.058),
                        (sx * 0.30, 0.19, 1.76, 0.072, 0.068),
                        (sx * 0.33, 0.24, 1.58, 0.064, 0.058),
                        (sx * 0.31, 0.26, 1.40, 0.038, 0.036),
                        (sx * 0.28, 0.28, 1.28, 0.012, 0.012),
                    ],
                    mat=m_hair,
                    segs=12,
                )
                add_rigid(pony, "head")
                scrunchie = create_torus(f"Scrunchie_{sx}", 0.065, 0.024, loc=(sx * 0.22, 0.11, 1.83), rot=(0.4, sx * -0.6, 0), mat=m_accent, maj_seg=14, min_seg=8)
                add_rigid(scrunchie, "head")
                # Cute side-swept anime bangs
                bang = create_hair_strand(
                    f"MiaBang_{sx}",
                    [
                        (sx * 0.05, -0.16, 1.90, 0.062, 0.036),
                        (sx * 0.13, -0.23, 1.82, 0.052, 0.028),
                        (sx * 0.19, -0.19, 1.69, 0.032, 0.020),
                        (sx * 0.20, -0.15, 1.60, 0.012, 0.010),
                    ],
                    mat=m_hair,
                )
                add_rigid(bang, "head")

            # Glowing Cyan Cat-Ear Headphones — TOP-ONLY 180° arch over crown (never under chin!)
            arch_pts = []
            for i in range(9):
                ang = (i / 8.0) * math.pi  # 0 (right ear) -> pi/2 (crown) -> pi (left ear)
                ax = math.cos(ang) * 0.258
                az = 1.725 + math.sin(ang) * 0.275
                arch_pts.append((ax, 0.005, az, 0.022, 0.032))
            hp_arc = create_hair_strand("CatHpArc", arch_pts, mat=m_dark, segs=10)
            add_rigid(hp_arc, "head")
            for sx in (-1, 1):
                cup = create_cyl(f"CatHpCup_{sx}", 0.085, 0.075, 0.062, loc=(sx * 0.255, 0.0, 1.72), rot=(0, math.pi * 0.5, 0), mat=m_cap, verts=16)
                add_rigid(cup, "head")
                # Cute glowing cat ears perched on the headphone band
                ear_out = create_cyl(f"CatEar_{sx}", 0.058, 0.012, 0.125, loc=(sx * 0.165, -0.01, 2.02), rot=(0, sx * -0.26, 0), scale=(1.0, 0.55, 1.0), mat=m_dark, verts=4)
                add_rigid(ear_out, "head")
                ear_in = create_cyl(f"CatEarGlow_{sx}", 0.036, 0.008, 0.082, loc=(sx * 0.165, -0.028, 2.01), rot=(0, sx * -0.26, 0), scale=(1.0, 0.45, 1.0), mat=m_glow, verts=4)
                add_rigid(ear_in, "head")

        elif cid == "leo":
            # Vivid Orange Slouchy Knit Beanie + Cool Braided Locs peeking out + Sunglasses!
            cuff = create_torus("LeoCuff", 0.236, 0.046, loc=(0, 0.02, 1.865), rot=(math.radians(14), 0, 0), mat=m_cap, maj_seg=22, min_seg=10)
            add_rigid(cuff, "head")
            beanie = create_sphere("LeoBeanie", 0.242, scale=(1.0, 1.15, 0.80), loc=(0, 0.075, 1.94), rot=(math.radians(16), 0, 0), mat=m_cap, subsurf=1)
            add_rigid(beanie, "head")
            # Sculpted stylish braided locs framing back & sides
            for ang_deg in (-140, -115, -85, 85, 115, 140, 165, -165):
                rad = math.radians(ang_deg)
                lx = math.sin(rad) * 0.21
                ly = -math.cos(rad) * 0.21
                loc_strand = create_hair_strand(
                    f"Loc_{ang_deg}",
                    [
                        (lx * 0.95, ly * 0.95, 1.81, 0.036, 0.036),
                        (lx * 1.08, ly * 1.08, 1.66, 0.034, 0.034),
                        (lx * 1.12, ly * 1.12, 1.52, 0.026, 0.026),
                    ],
                    mat=m_hair,
                    segs=8,
                )
                add_rigid(loc_strand, "head")
            # Cool gold-rimmed hip-hop shades resting on forehead / eyes
            for sx in (-1, 1):
                lens = create_box(f"Shade_{sx}", (0.095, 0.024, 0.062), loc=(sx * 0.092, -0.232, 1.735), mat=m_dark, bevel=0.012)
                add_rigid(lens, "head")
            bridge = create_box("ShadeBridge", (0.24, 0.02, 0.016), loc=(0, -0.234, 1.752), mat=m_gold, bevel=0.004)
            add_rigid(bridge, "head")

        elif cid == "hana":
            # Midnight-Blue Twin Buns (丸子头) with Gold Hairpins + Tilted Kitsune Fox Mask!
            for sx in (-1, 1):
                bun = create_sphere(f"Bun_{sx}", 0.112, scale=(1.0, 0.96, 1.0), loc=(sx * 0.215, 0.07, 1.96), mat=m_hair, subsurf=1)
                add_rigid(bun, "head")
                bun_ring = create_torus(f"BunRing_{sx}", 0.092, 0.020, loc=(sx * 0.195, 0.06, 1.92), rot=(0.2, sx * -0.5, 0), mat=m_jacket, maj_seg=14, min_seg=6)
                add_rigid(bun_ring, "head")
                # Gold kanzashi hairpin skewering each bun
                pin = create_cyl(f"Hairpin_{sx}", 0.010, 0.008, 0.24, loc=(sx * 0.23, 0.07, 1.98), rot=(0.2, sx * 0.65, 0), mat=m_gold, verts=8)
                add_rigid(pin, "head")
                pin_orb = create_sphere(f"PinOrb_{sx}", 0.024, loc=(sx * 0.30, 0.05, 2.05), mat=m_shoes)
                add_rigid(pin_orb, "head")
                # Flowing anime hime-cut side locks
                sidelock = create_hair_strand(
                    f"HimeLock_{sx}",
                    [
                        (sx * 0.17, -0.12, 1.84, 0.044, 0.028),
                        (sx * 0.21, -0.12, 1.66, 0.038, 0.022),
                        (sx * 0.19, -0.10, 1.48, 0.018, 0.014),
                    ],
                    mat=m_hair,
                )
                add_rigid(sidelock, "head")
            # Cute front wispy bangs
            fringe = create_box("HanaFringe", (0.28, 0.06, 0.085), loc=(0, -0.20, 1.845), rot=(math.radians(-14), 0, 0), mat=m_hair, bevel=0.025)
            add_rigid(fringe, "head")
            # Tilted White Kitsune Fox Mask perched on right temple!
            fox_base = create_box("FoxMask", (0.17, 0.055, 0.17), loc=(-0.18, -0.04, 1.89), rot=(math.radians(-12), math.radians(16), math.radians(52)), mat=m_white, bevel=0.024)
            add_rigid(fox_base, "head")
            for ex in (-0.045, 0.045):
                fox_ear = create_cyl(f"FoxEar_{ex}", 0.032, 0.006, 0.075, loc=(-0.21 + ex * 0.6, -0.04 + ex * 0.5, 1.99), rot=(0, 0.25, 0), mat=m_shoes, verts=4)
                add_rigid(fox_ear, "head")

        elif cid == "zoe":
            # Tilted Purple Punk Street Beret + Ruby Asymmetrical Bob Hair!
            beret = create_sphere("Beret", 0.275, scale=(1.08, 1.06, 0.42), loc=(-0.03, 0.03, 1.93), rot=(math.radians(8), math.radians(-16), 0), mat=m_cap, subsurf=1)
            add_rigid(beret, "head")
            beret_stem = create_cyl("BeretStem", 0.016, 0.012, 0.05, loc=(-0.04, 0.04, 2.04), rot=(0, -0.2, 0), mat=m_cap, verts=8)
            add_rigid(beret_stem, "head")
            # Sweeping asymmetrical ruby bob locks
            for sx, length_z in [(1, 1.50), (-1, 1.58)]:
                bob = create_hair_strand(
                    f"ZoeBob_{sx}",
                    [
                        (sx * 0.16, -0.06, 1.84, 0.065, 0.055),
                        (sx * 0.23, -0.05, 1.69, 0.058, 0.048),
                        (sx * 0.20, -0.09, length_z, 0.028, 0.024),
                    ],
                    mat=m_hair,
                    segs=10,
                )
                add_rigid(bob, "head")
            # Long sweeping diagonal punk fringe
            punk_bang = create_hair_strand(
                "ZoeFringe",
                [(-0.08, -0.17, 1.88, 0.068, 0.038), (0.04, -0.23, 1.81, 0.058, 0.030), (0.16, -0.21, 1.72, 0.024, 0.016)],
                mat=m_hair,
            )
            add_rigid(punk_bang, "head")

    # =========================================================================
    # 3. ATHLETIC ARMS, LAYERED SLEEVES & STYLIZED SKATER HANDS
    # =========================================================================
    for side_label, sx in [("L", 1.0), ("R", -1.0)]:
        if is_bot:
            arm_mat = m_inner
        elif cid == "leo":
            arm_mat = m_inner  # Classic white letterman sleeves!
        elif cid in ("mia", "hana"):
            arm_mat = m_jacket
        else:
            arm_mat = m_jacket

        # Slightly puffed streetwear sleeve tapering to crisp ribbed cuff
        arm_prof = [
            (0.005, 0.835),
            (0.056, 0.845),
            (0.064, 0.92),
            (0.072, 1.04),
            (0.080, 1.18),
            (0.088, 1.31),
            (0.055, 1.35),
            (0.005, 1.36),
        ]
        arm_mesh = create_tapered_limb(f"Arm_{side_label}", arm_prof, sx * 0.275, mat=arm_mat, segs=14)
        add_blended(arm_mesh, [(0.86, f"foreArm.{side_label}"), (1.08, f"upperArm.{side_label}"), (1.33, f"upperArm.{side_label}")])

        sh_cap = create_sphere(f"Shoulder_{side_label}", 0.078, scale=(1.0, 0.92, 0.95), loc=(sx * 0.242, 0, 1.315), mat=(m_jacket if not is_bot else m_dark))
        add_blended(sh_cap, [(1.25, f"upperArm.{side_label}"), (1.37, "chest")])

        wrist = create_torus(f"Wrist_{side_label}", 0.060, 0.020, loc=(sx * 0.275, 0, 0.865), mat=m_accent, maj_seg=14, min_seg=6)
        add_rigid(wrist, f"foreArm.{side_label}")

        # Oversized chunky cartoon skater hand + thumb (iconic Subway Surfers proportions!)
        hand_mat = m_dark if is_bot else m_skin
        palm = create_box(f"Hand_{side_label}", (0.118, 0.105, 0.138), loc=(sx * 0.275, 0, 0.775), mat=hand_mat, bevel=0.034)
        add_rigid(palm, f"hand.{side_label}")
        thumb = create_box(f"Thumb_{side_label}", (0.052, 0.052, 0.068), loc=(sx * 0.218, -0.052, 0.795), mat=hand_mat, bevel=0.016)
        add_rigid(thumb, f"hand.{side_label}")

    # =========================================================================
    # 4. ICONIC BAGGY STREETWEAR LEGS / SOCKS + CHUNKY SCULPTED SKATE SNEAKERS
    # =========================================================================
    for side_label, sx in [("L", 1.0), ("R", -1.0)]:
        fx = sx * 0.145
        if cid in ("mia", "hana"):
            # Sleek athletic leggings + cute striped knee-high socks!
            leg_prof = [
                (0.005, 0.15), (0.068, 0.16), (0.072, 0.30),
                (0.082, 0.46), (0.098, 0.64), (0.108, 0.79), (0.005, 0.81),
            ]
            leg_mesh = create_tapered_limb(f"Leg_{side_label}", leg_prof, fx, mat=m_pants, segs=14)
            add_blended(leg_mesh, [(0.18, f"shin.{side_label}"), (0.40, f"shin.{side_label}"), (0.50, f"thigh.{side_label}"), (0.78, f"thigh.{side_label}")])
            # White athletic sock + double accent stripes
            sock = create_cyl(f"Sock_{side_label}", 0.074, 0.080, 0.22, loc=(fx, 0, 0.28), mat=m_white, verts=14)
            add_rigid(sock, f"shin.{side_label}")
            for sz in (0.34, 0.375):
                s_ring = create_torus(f"SockStripe_{side_label}_{sz}", 0.078, 0.011, loc=(fx, 0, sz), mat=m_accent, maj_seg=14, min_seg=6)
                add_rigid(s_ring, f"shin.{side_label}")
        else:
            # Signature Subway Surfers baggy cuffed cargo/denim street pants!
            # Wider around lower shin with crisp bunched cuff above the chunky sneakers!
            leg_prof = [
                (0.005, 0.15),
                (0.095, 0.17),   # Baggy cuff above sneaker!
                (0.118, 0.24),   # Flared lower pant bunching
                (0.106, 0.44),   # Knee
                (0.122, 0.66),   # Baggy thigh
                (0.126, 0.79),
                (0.005, 0.81),
            ]
            leg_mesh = create_tapered_limb(f"Leg_{side_label}", leg_prof, fx, mat=m_pants, segs=14)
            add_blended(leg_mesh, [(0.18, f"shin.{side_label}"), (0.40, f"shin.{side_label}"), (0.50, f"thigh.{side_label}"), (0.78, f"thigh.{side_label}")])

            # Rolled cuff & cargo pocket detail
            cuff = create_torus(f"PantCuff_{side_label}", 0.098, 0.026, loc=(fx, 0, 0.195), mat=(m_accent if is_bot else m_white), maj_seg=16, min_seg=8)
            add_rigid(cuff, f"shin.{side_label}")
            if cid in ("kai", "leo", "rex"):
                kp = create_box(f"CargoPkt_{side_label}", (0.045, 0.11, 0.13), loc=(fx + sx * 0.105, 0.0, 0.56), mat=(m_jacket if is_bot else m_dark), bevel=0.012)
                add_rigid(kp, f"thigh.{side_label}")

        # Chunky sculpted skate hi-top sneakers!
        create_chunky_sneaker(
            f"Shoe_{side_label}",
            fx,
            m_shoes,
            m_white,
            m_accent,
            m_dark,
            add_rigid,
            f"foot.{side_label}",
        )

    # =========================================================================
    # 5. JOIN ALL PARTS INTO ONE CLEAN SKINNED MESH & BAKE 9 NLA ANIMATIONS
    # =========================================================================
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body_mesh = bpy.context.active_object
    body_mesh.name = f"{cid}_mesh"

    body_mesh.parent = arm_obj
    arm_mod = body_mesh.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj

    create_character_animations(arm_obj)

    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    body_mesh.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_skins=True,
        export_def_bones=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported {out_path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    for cfg in CHARACTERS:
        build_character(cfg)
    print("All 6 stylized Subway-Surfers-grade characters built successfully.")
