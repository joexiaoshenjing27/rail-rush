"""
Build authentic Subway-Surfers-style Chunky Cartoon Station Inspector (chaser.glb)
and Stylized Cartoon Guard Dog (drone.glb) in Blender 5.x.

Run via:
  blender --background --python tools/blender/build_chaser.py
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


def make_mat(name: str, hex_str: str, roughness: float = 0.48, metallic: float = 0.0, emissive: float = 0.0):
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


def apply_smooth(obj, subsurf: int = 0, bevel: float = 0.0):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if bevel > 0.0:
        bm = obj.modifiers.new(name="Bevel", type="BEVEL")
        bm.width = bevel
        bm.segments = 2
        bpy.ops.object.modifier_apply(modifier=bm.name)
    if subsurf > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)


def create_box(name, size_xyz, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.02, subsurf=0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(size_xyz)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf=subsurf, bevel=bevel)
    return obj


def create_sphere(name, radius, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None, segs=16, rings=10, subsurf=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf=subsurf)
    return obj


def create_cyl(name, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, verts=16):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, 0)
    return obj


def create_lathe(name, profile_rz, segs=18, scale_xyz=(1, 1, 1), loc=(0, 0, 0), mat=None, subsurf=1):
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            ring.append(bm.verts.new((math.cos(a) * r * scale_xyz[0], math.sin(a) * r * scale_xyz[1], z * scale_xyz[2])))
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
    obj.location = Vector(loc)
    if mat:
        obj.data.materials.append(mat)
    apply_smooth(obj, subsurf=subsurf)
    return obj


def set_rigid(obj, bone):
    vg = obj.vertex_groups.new(name=bone)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")


def set_z_blend(obj, zones):
    for _, bname in zones:
        if bname not in obj.vertex_groups:
            obj.vertex_groups.new(name=bname)
    mw = obj.matrix_world
    for v in obj.data.vertices:
        wz = (mw @ v.co).z
        if wz <= zones[0][0]:
            obj.vertex_groups[zones[0][1]].add([v.index], 1.0, "REPLACE")
        elif wz >= zones[-1][0]:
            obj.vertex_groups[zones[-1][1]].add([v.index], 1.0, "REPLACE")
        else:
            for i in range(len(zones) - 1):
                z0, b0 = zones[i]
                z1, b1 = zones[i + 1]
                if z0 <= wz <= z1:
                    t = (wz - z0) / max(1e-5, z1 - z0)
                    t = t * t * (3.0 - 2.0 * t)
                    if b0 == b1:
                        obj.vertex_groups[b0].add([v.index], 1.0, "REPLACE")
                    else:
                        obj.vertex_groups[b0].add([v.index], 1.0 - t, "REPLACE")
                        obj.vertex_groups[b1].add([v.index], t, "REPLACE")
                    break


def build_inspector_armature():
    arm_data = bpy.data.armatures.new("InspectorArm")
    arm_obj = bpy.data.objects.new("InspectorArm", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
        return b

    add_bone("hips", (0, 0, 0.80), (0, 0, 1.04))
    add_bone("chest", (0, 0, 1.04), (0, 0, 1.48), "hips")
    add_bone("head", (0, 0, 1.48), (0, 0, 1.98), "chest")

    add_bone("upperArm.L", (0.36, 0, 1.38), (0.38, 0, 1.08), "chest")
    add_bone("foreArm.L", (0.38, 0, 1.08), (0.38, 0, 0.80), "upperArm.L")
    add_bone("upperArm.R", (-0.36, 0, 1.38), (-0.38, 0, 1.08), "chest")
    add_bone("foreArm.R", (-0.38, 0, 1.08), (-0.38, 0, 0.80), "upperArm.R")

    add_bone("thigh.L", (0.16, 0, 0.78), (0.16, 0, 0.44), "hips")
    add_bone("shin.L", (0.16, 0, 0.44), (0.16, 0, 0.14), "thigh.L")
    add_bone("thigh.R", (-0.16, 0, 0.78), (-0.16, 0, 0.44), "hips")
    add_bone("shin.R", (-0.16, 0, 0.44), (-0.16, 0, 0.14), "thigh.R")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def set_rot(arm, bone, rx, ry, rz):
    pb = arm.pose.bones[bone]
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")


def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        if pb.name == "hips":
            pb.keyframe_insert(data_path="location", frame=frame)


def bake_nla(arm, name, f_start, f_end, fn):
    act = bpy.data.actions.new(name=name)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    fn(arm)
    if hasattr(act, "fcurves") and act.fcurves:
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, f_start, act)
    strip.action_frame_start = f_start
    strip.action_frame_end = f_end
    arm.animation_data.action = None


def build_inspector():
    clear_scene()
    print("Building Chunky Cartoon Station Inspector (chaser.glb)...")

    m_navy = make_mat("ins_navy", "#1e3a8a", roughness=0.50)
    m_navy_dark = make_mat("ins_navydark", "#172554", roughness=0.52)
    m_shirt = make_mat("ins_shirt", "#e0f2fe", roughness=0.45)
    m_tie = make_mat("ins_tie", "#dc2626", roughness=0.42)
    m_skin = make_mat("ins_skin", "#f7c299", roughness=0.46)
    m_nose = make_mat("ins_nose", "#ee9e74", roughness=0.45)
    m_hair = make_mat("ins_hair", "#451a03", roughness=0.52)
    m_gold = make_mat("ins_gold", "#facc15", roughness=0.26, metallic=0.68)
    m_black = make_mat("ins_black", "#18181b", roughness=0.40)
    m_white = make_mat("ins_white", "#ffffff", roughness=0.18)
    m_glow = make_mat("ins_glow", "#fef08a", roughness=0.18, emissive=1.8)

    arm = build_inspector_armature()
    parts = []

    def add_r(obj, b):
        set_rigid(obj, b)
        parts.append(obj)

    def add_b(obj, zones):
        set_z_blend(obj, zones)
        parts.append(obj)

    # 1. Burly barrel-belly cartoon uniform torso (authentic chunky Inspector silhouette!)
    torso = create_lathe(
        "InsTorso",
        [
            (0.02, 0.72),
            (0.28, 0.76),
            (0.35, 0.90),  # chunky belly
            (0.34, 1.10),
            (0.32, 1.32),
            (0.27, 1.44),
            (0.14, 1.48),
            (0.02, 1.49),
        ],
        segs=20,
        scale_xyz=(1.04, 0.94, 1.0),
        mat=m_navy,
        subsurf=1,
    )
    add_b(torso, [(0.82, "hips"), (1.16, "chest")])

    # White shirt V-collar + red tie
    collar = create_box("InsCollar", (0.20, 0.14, 0.12), loc=(0, -0.24, 1.40), mat=m_shirt, bevel=0.02)
    add_r(collar, "chest")
    tie = create_box("InsTie", (0.065, 0.04, 0.30), loc=(0, -0.315, 1.24), mat=m_tie, bevel=0.014)
    add_r(tie, "chest")

    # Gold star badge & brass buttons on chest
    badge = create_cyl("InsBadge", 0.052, 0.046, 0.025, loc=(0.15, -0.305, 1.31), rot=(math.pi * 0.5, 0, 0), mat=m_gold, verts=6)
    add_r(badge, "chest")
    for bz in (1.28, 1.14, 1.00):
        btn = create_sphere(f"InsBtn_{bz}", 0.018, loc=(0.055, -0.33, bz), mat=m_gold, segs=8, rings=6)
        add_r(btn, "chest")

    # Wide black leather belt + gleaming gold buckle
    belt = create_cyl("InsBelt", 0.355, 0.358, 0.10, loc=(0, 0, 0.88), scale=(1.04, 0.95, 1.0), mat=m_black, verts=20)
    add_r(belt, "hips")
    buckle = create_box("InsBuckle", (0.12, 0.06, 0.105), loc=(0, -0.338, 0.88), mat=m_gold, bevel=0.014)
    add_r(buckle, "hips")

    # 2. Expressive chunky cartoon head + big bushy mustache + peaked officer cap!
    neck = create_cyl("InsNeck", 0.12, 0.11, 0.12, loc=(0, 0, 1.50), mat=m_skin, verts=14)
    add_r(neck, "head")
    head = create_sphere("InsHead", 0.255, scale=(1.02, 0.96, 1.06), loc=(0, 0, 1.71), mat=m_skin, segs=18, rings=12, subsurf=1)
    add_r(head, "head")
    for sx in (-1, 1):
        ear = create_sphere(f"InsEar_{sx}", 0.055, scale=(0.55, 0.72, 1.05), loc=(sx * 0.245, 0.01, 1.71), mat=m_skin)
        add_r(ear, "head")

    # Big bulbous cartoon nose + bushy mustache!
    nose = create_sphere("InsNose", 0.058, scale=(1.0, 1.15, 0.85), loc=(0, -0.252, 1.695), mat=m_nose)
    add_r(nose, "head")
    for sx in (-1, 1):
        stache = create_sphere(
            f"InsStache_{sx}",
            0.068,
            scale=(1.42, 0.65, 0.68),
            loc=(sx * 0.068, -0.242, 1.635),
            rot=(0, sx * -0.18, sx * -0.12),
            mat=m_hair,
        )
        add_r(stache, "head")

    # Stern eyes + thick furrowed eyebrows
    for sx in (-1, 1):
        ex = sx * 0.092
        eyew = create_sphere(f"InsEyeW_{sx}", 0.044, scale=(1.0, 0.45, 1.0), loc=(ex, -0.222, 1.755), mat=m_white)
        add_r(eyew, "head")
        pupil = create_sphere(f"InsPupil_{sx}", 0.022, scale=(1.0, 0.45, 1.0), loc=(ex, -0.238, 1.755), mat=m_black)
        add_r(pupil, "head")
        brow = create_box(
            f"InsBrow_{sx}",
            (0.11, 0.038, 0.034),
            loc=(ex, -0.232, 1.81),
            rot=(0, sx * -0.22, sx * -0.12),
            mat=m_hair,
            bevel=0.01,
        )
        add_r(brow, "head")

    # Peaked Officer Cap with glossy black visor & gold badge!
    cap_band = create_cyl("InsCapBand", 0.258, 0.268, 0.09, loc=(0, 0.005, 1.885), mat=m_black, verts=20)
    add_r(cap_band, "head")
    cap_crown = create_cyl("InsCapCrown", 0.262, 0.305, 0.145, loc=(0, 0.025, 1.98), rot=(math.radians(-6), 0, 0), mat=m_navy, verts=20)
    add_r(cap_crown, "head")
    cap_brim = create_box("InsCapBrim", (0.36, 0.22, 0.032), loc=(0, -0.225, 1.86), rot=(math.radians(14), 0, 0), mat=m_black, bevel=0.012)
    add_r(cap_brim, "head")
    cap_badge = create_sphere("InsCapBadge", 0.044, scale=(1.0, 0.4, 1.15), loc=(0, -0.262, 1.955), mat=m_gold)
    add_r(cap_badge, "head")

    # 3. Burly arms, big cartoon hands & glowing flashlight baton!
    for label, sx in [("L", 1.0), ("R", -1.0)]:
        arm_mesh = create_lathe(
            f"InsArm_{label}",
            [(0.01, 0.80), (0.075, 0.83), (0.092, 1.06), (0.105, 1.32), (0.08, 1.40), (0.01, 1.41)],
            segs=14,
            loc=(sx * 0.37, 0, 0),
            mat=m_navy,
            subsurf=0,
        )
        add_b(arm_mesh, [(0.86, f"foreArm.{label}"), (1.12, f"upperArm.{label}"), (1.36, f"upperArm.{label}")])
        sh = create_sphere(f"InsSh_{label}", 0.115, loc=(sx * 0.34, 0, 1.36), mat=m_navy)
        add_r(sh, f"upperArm.{label}")
        hand = create_sphere(f"InsHand_{label}", 0.088, scale=(1.0, 1.05, 0.95), loc=(sx * 0.38, -0.02, 0.77), mat=m_skin)
        add_r(hand, f"foreArm.{label}")

    # Flashlight held in right hand (-X)
    fl_body = create_cyl("InsFlashBody", 0.042, 0.048, 0.28, loc=(-0.38, -0.14, 0.77), rot=(math.pi * 0.5, 0, 0), mat=m_black, verts=12)
    add_r(fl_body, "foreArm.R")
    fl_lens = create_cyl("InsFlashLens", 0.056, 0.056, 0.04, loc=(-0.38, -0.29, 0.77), rot=(math.pi * 0.5, 0, 0), mat=m_glow, verts=12)
    add_r(fl_lens, "foreArm.R")

    # 4. Chunky uniform trousers & heavy black officer boots
    for label, sx in [("L", 1.0), ("R", -1.0)]:
        leg = create_lathe(
            f"InsLeg_{label}",
            [(0.01, 0.16), (0.095, 0.20), (0.11, 0.46), (0.135, 0.74), (0.09, 0.80), (0.01, 0.81)],
            segs=14,
            loc=(sx * 0.165, 0, 0),
            mat=m_navy_dark,
            subsurf=0,
        )
        add_b(leg, [(0.20, f"shin.{label}"), (0.50, f"thigh.{label}"), (0.76, f"thigh.{label}")])
        boot = create_box(f"InsBoot_{label}", (0.24, 0.42, 0.17), loc=(sx * 0.165, -0.06, 0.085), mat=m_black, bevel=0.036)
        add_r(boot, f"shin.{label}")

    # Join all meshes & bind to armature
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "InspectorMesh"
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm

    # Bake Idle, Run, Caught
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    def anim_idle(a):
        for idx, f in enumerate([1, 16, 31]):
            s = math.sin((idx / 2.0) * math.tau)
            for pb in a.pose.bones:
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = Euler((0, 0, 0), "XYZ")
                pb.location = Vector((0, 0, 0))
            a.pose.bones["hips"].location = Vector((0, 0, s * 0.02))
            set_rot(a, "chest", 4, s * 4, 0)
            set_rot(a, "head", -4, -s * 6, 0)
            set_rot(a, "upperArm.L", 8, 0, 18)
            set_rot(a, "foreArm.L", -32, 0, 0)
            set_rot(a, "upperArm.R", -28 + s * 10, 0, -16)
            set_rot(a, "foreArm.R", -42, 0, 0)
            key_all(a, f)

    def anim_run(a):
        for step in range(5):
            f = 1 + step * 5
            ph = (step / 4.0) * math.tau
            s = math.sin(ph)
            c = math.cos(ph)
            for pb in a.pose.bones:
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = Euler((0, 0, 0), "XYZ")
                pb.location = Vector((0, 0, 0))
            a.pose.bones["hips"].location = Vector((s * 0.03, 0, abs(c) * 0.06 - 0.04))
            set_rot(a, "hips", 12, s * 10, s * 4)
            set_rot(a, "chest", 8, -s * 12, 0)
            set_rot(a, "head", -12, s * 6, 0)
            set_rot(a, "thigh.L", -s * 48, 0, 0)
            set_rot(a, "shin.L", max(10, -c * 65 + 32), 0, 0)
            set_rot(a, "thigh.R", s * 48, 0, 0)
            set_rot(a, "shin.R", max(10, c * 65 + 32), 0, 0)
            set_rot(a, "upperArm.L", s * 52, 0, 14)
            set_rot(a, "foreArm.L", -68, 0, 0)
            set_rot(a, "upperArm.R", -s * 52, 0, -14)
            set_rot(a, "foreArm.R", -72, 0, 0)
            key_all(a, f)

    def anim_caught(a):
        for f, p in [(1, 0.0), (14, 1.0)]:
            for pb in a.pose.bones:
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = Euler((0, 0, 0), "XYZ")
                pb.location = Vector((0, 0, 0))
            set_rot(a, "hips", 16 * p, 0, 0)
            set_rot(a, "upperArm.L", -70 * p, 0, 12 * p)
            set_rot(a, "foreArm.L", -30 * p, 0, 0)
            set_rot(a, "upperArm.R", -70 * p, 0, -12 * p)
            set_rot(a, "foreArm.R", -30 * p, 0, 0)
            key_all(a, f)

    bake_nla(arm, "Idle", 1, 31, anim_idle)
    bake_nla(arm, "Run", 1, 21, anim_run)
    bake_nla(arm, "Caught", 1, 14, anim_caught)
    bpy.ops.object.mode_set(mode="OBJECT")

    out_path = os.path.join(OUT_DIR, "chaser.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_animations=True,
        export_nla_strips=True,
        export_apply=False,
    )
    print(f"  -> Exported {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def build_guard_dog():
    """Chunky Subway-Surfers-style cartoon guard dog exported to drone.glb."""
    clear_scene()
    print("Building Chunky Cartoon Guard Dog (drone.glb)...")

    m_coat = make_mat("dog_coat", "#d97706", roughness=0.52)
    m_cream = make_mat("dog_cream", "#fef3c7", roughness=0.50)
    m_brown = make_mat("dog_brown", "#78350f", roughness=0.54)
    m_collar = make_mat("dog_collar", "#dc2626", roughness=0.40)
    m_gold = make_mat("dog_gold", "#facc15", roughness=0.25, metallic=0.70)
    m_black = make_mat("dog_black", "#18181b", roughness=0.25)
    m_white = make_mat("dog_white", "#ffffff", roughness=0.18)

    # Chunky compact barrel body (facing -Y forward!)
    create_sphere("DogBody", 0.24, scale=(0.95, 1.48, 0.92), loc=(0, 0.04, 0.36), mat=m_coat, subsurf=1)
    create_sphere("DogChest", 0.20, scale=(0.92, 0.95, 0.92), loc=(0, -0.18, 0.35), mat=m_cream)

    # Big chunky cartoon dog head
    create_sphere("DogHead", 0.22, scale=(1.05, 1.02, 0.98), loc=(0, -0.34, 0.56), mat=m_coat, subsurf=1)
    create_sphere("DogMuzzle", 0.12, scale=(1.15, 1.10, 0.82), loc=(0, -0.52, 0.50), mat=m_cream)
    create_sphere("DogNose", 0.052, scale=(1.2, 0.9, 0.85), loc=(0, -0.63, 0.53), mat=m_black)

    # Expressive eyes & floppy dark brown ears
    for sx in (-1, 1):
        create_sphere(f"DogEyeW_{sx}", 0.042, scale=(1.0, 0.5, 1.05), loc=(sx * 0.088, -0.51, 0.60), mat=m_white)
        create_sphere(f"DogPupil_{sx}", 0.022, scale=(1.0, 0.5, 1.05), loc=(sx * 0.088, -0.53, 0.60), mat=m_black)
        create_box(
            f"DogEar_{sx}",
            (0.085, 0.15, 0.21),
            loc=(sx * 0.20, -0.30, 0.54),
            rot=(0.15, sx * 0.22, sx * -0.15),
            mat=m_brown,
            bevel=0.032,
        )

    # Red collar + gleaming gold dog tag
    create_cyl("DogCollar", 0.185, 0.185, 0.065, loc=(0, -0.24, 0.45), rot=(math.radians(34), 0, 0), mat=m_collar, verts=16)
    create_sphere("DogTag", 0.042, scale=(1.0, 0.4, 1.0), loc=(0, -0.39, 0.36), mat=m_gold)

    # 4 chunky paws + perky wagging tail
    for lx, ly in [(-0.14, -0.18), (0.14, -0.18), (-0.14, 0.22), (0.14, 0.22)]:
        create_cyl(f"DogLeg_{lx}_{ly}", 0.062, 0.072, 0.26, loc=(lx, ly, 0.15), mat=m_coat, verts=12)
        create_sphere(f"DogPaw_{lx}_{ly}", 0.072, scale=(1.0, 1.25, 0.65), loc=(lx, ly - 0.03, 0.045), mat=m_cream)

    create_cyl("DogTail", 0.048, 0.024, 0.24, loc=(0, 0.36, 0.48), rot=(math.radians(-42), 0, 0), mat=m_brown, verts=10)

    out_path = os.path.join(OUT_DIR, "drone.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_animations=False,
    )
    print(f"  -> Exported {out_path} ({os.path.getsize(out_path) // 1024} KB)")


if __name__ == "__main__":
    build_inspector()
    build_guard_dog()
    print("All inspector & guard dog models built!")
