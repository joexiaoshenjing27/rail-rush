"""
Build sculpted, Armature-rigged Patrol Security Bot (chaser.glb)
and twin-rotor Hovering Security Drone (drone.glb) for Rail Rush.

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


def make_mat(name: str, hex_str: str, roughness: float = 0.5, metallic: float = 0.0, emissive: float = 0.0, alpha: float = 1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    rgba = hex_to_linear_rgba(hex_str, alpha)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    if emissive > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emissive
    return mat


def apply_subsurf_and_smooth(obj, levels: int = 1):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if levels > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = levels
        mod.render_levels = levels
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)


def create_lathe_mesh(name: str, profile_rz, segments: int, scale_xyz=(1.0, 1.0, 1.0), loc=(0, 0, 0), mat=None, subsurf=1):
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        ring = []
        for i in range(segments):
            ang = (i / segments) * math.tau
            v = bm.verts.new((math.cos(ang) * r * scale_xyz[0], math.sin(ang) * r * scale_xyz[1], z * scale_xyz[2]))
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
    apply_subsurf_and_smooth(obj, subsurf)
    return obj


def create_sphere(name, radius, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None, segs=14, rings=9, subsurf=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_subsurf_and_smooth(obj, subsurf)
    return obj


def create_capsule(name, radius, height, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, segs=12, subsurf=0):
    half = max(0.001, (height - 2 * radius) * 0.5)
    profile = []
    for i in range(4):
        a = -math.pi * 0.5 + (i / 3.0) * (math.pi * 0.5)
        profile.append((max(0.002, math.cos(a) * radius), -half + math.sin(a) * radius))
    profile.append((radius, 0.0))
    for i in range(4):
        a = (i / 3.0) * (math.pi * 0.5)
        profile.append((max(0.002, math.cos(a) * radius), half + math.sin(a) * radius))
    obj = create_lathe_mesh(name, profile, segs, scale_xyz=scale, loc=loc, mat=mat, subsurf=subsurf)
    obj.rotation_euler = Euler(rot, "XYZ")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.select_set(False)
    return obj


def create_torus(name, major_r, minor_r, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, maj_seg=18, min_seg=10):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r, minor_radius=minor_r, major_segments=maj_seg, minor_segments=min_seg, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_subsurf_and_smooth(obj, 0)
    return obj


def create_box(name, size_xyz, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.015):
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
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.shade_smooth()
        obj.select_set(False)
    return obj


def create_tapered_limb(name, r_top, r_bot, length, z_top, x_pos, mat=None, segs=14, rings=8):
    profile = []
    z_bot = z_top - length
    for i in range(3):
        a = -math.pi * 0.5 + (i / 2.0) * (math.pi * 0.5)
        profile.append((max(0.003, math.cos(a) * r_bot), z_bot + math.sin(a) * r_bot * 0.85))
    for i in range(1, rings):
        t = i / float(rings)
        profile.append((r_bot + (r_top - r_bot) * t, z_bot + length * t))
    for i in range(3):
        a = (i / 2.0) * (math.pi * 0.5)
        profile.append((max(0.003, math.cos(a) * r_top), z_top + math.sin(a) * r_top * 0.85))
    return create_lathe_mesh(name, profile, segs, loc=(x_pos, 0.0, 0.0), mat=mat, subsurf=0)


def set_rigid(obj, bone_name):
    vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")


def set_z_blend(obj, zones):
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
                    t = (wz - z0) / max(1e-5, z1 - z0)
                    s = t * t * (3.0 - 2.0 * t)
                    obj.vertex_groups[b0].add([v.index], 1.0 - s, "REPLACE")
                    obj.vertex_groups[b1].add([v.index], s, "REPLACE")
                    break


def set_rot(arm_obj, bname, rx, ry=0.0, rz=0.0):
    arm_obj.pose.bones[bname].rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")


def pose_reset(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.location = Vector((0, 0, 0))
        pb.rotation_euler = Euler((0, 0, 0), "XYZ")


def key_all(arm_obj, frame):
    for pb in arm_obj.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        if pb.name == "hips":
            pb.keyframe_insert(data_path="location", frame=frame)


def bake_nla(arm_obj, name, start_f, end_f, fn):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data.action = act
    pose_reset(arm_obj)
    fn(arm_obj)
    tr = arm_obj.animation_data.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, start_f, act)
    st.action_frame_start = start_f
    st.action_frame_end = end_f
    arm_obj.animation_data.action = None


def build_chaser():
    clear_scene()
    print("Building Patrol Security Bot (chaser.glb)...")

    m_armor = make_mat("ch_armor", "#1e3a8a", roughness=0.42, metallic=0.25)
    m_dark = make_mat("ch_dark", "#0f172a", roughness=0.5, metallic=0.2)
    m_slate = make_mat("ch_slate", "#475569", roughness=0.48, metallic=0.3)
    m_gold = make_mat("ch_gold", "#facc15", roughness=0.35, metallic=0.5)
    m_red_glow = make_mat("ch_red_glow", "#ef4444", roughness=0.2, emissive=1.8)
    m_blue_glow = make_mat("ch_blue_glow", "#38bdf8", roughness=0.2, emissive=1.8)

    # Armature
    arm_data = bpy.data.armatures.new("chaser_armature")
    arm_obj = bpy.data.objects.new("chaser_armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(n, h, t, p=None):
        b = eb.new(n)
        b.head = Vector(h)
        b.tail = Vector(t)
        if p:
            b.parent = eb[p]

    add_b("hips", (0, 0, 0.74), (0, 0, 0.88))
    add_b("chest", (0, 0, 0.88), (0, 0, 1.46), "hips")
    add_b("head", (0, 0, 1.46), (0, 0, 1.98), "chest")
    for sl, sx in [("L", 1.0), ("R", -1.0)]:
        add_b(f"upperArm.{sl}", (sx * 0.43, 0, 1.35), (sx * 0.43, 0, 1.07), "chest")
        add_b(f"foreArm.{sl}", (sx * 0.43, 0, 1.07), (sx * 0.43, 0, 0.80), f"upperArm.{sl}")
        add_b(f"thigh.{sl}", (sx * 0.19, 0, 0.72), (sx * 0.19, 0, 0.39), "hips")
        add_b(f"shin.{sl}", (sx * 0.19, 0, 0.39), (sx * 0.19, 0, 0.08), f"thigh.{sl}")
    bpy.ops.object.mode_set(mode="OBJECT")

    parts = []
    def add_r(obj, b):
        set_rigid(obj, b)
        parts.append(obj)

    def add_b_z(obj, z):
        set_z_blend(obj, z)
        parts.append(obj)

    # Pelvis & Tactical Gold Belt
    add_r(create_sphere("ChPelvis", 0.28, scale=(1.04, 0.78, 0.56), loc=(0, 0, 0.74), mat=m_dark), "hips")
    add_r(create_torus("ChBelt", 0.28, 0.042, loc=(0, 0, 0.83), scale=(1.02, 0.78, 1.0), mat=m_gold), "hips")
    for sx in (-1, 1):
        add_r(create_box(f"ChPouch_{sx}", (0.12, 0.10, 0.13), loc=(sx * 0.27, -0.07, 0.81), mat=m_dark), "hips")

    # Heavy Sculpted Torso Armor
    chest_prof = [
        (0.02, 0.84),
        (0.27, 0.86),
        (0.35, 1.04),
        (0.41, 1.28),
        (0.34, 1.42),
        (0.17, 1.47),
        (0.02, 1.47),
    ]
    add_b_z(create_lathe_mesh("ChTorso", chest_prof, 20, scale_xyz=(1.04, 0.76, 1.0), mat=m_armor, subsurf=1), [(0.86, "hips"), (1.02, "chest")])
    add_r(create_sphere("ChChestPlate", 0.29, scale=(1.08, 0.42, 0.68), loc=(0, -0.22, 1.21), mat=m_slate), "chest")
    add_r(create_box("ChBadge", (0.14, 0.04, 0.14), loc=(-0.15, -0.33, 1.26), rot=(0, 0, math.pi * 0.25), mat=m_gold, bevel=0.01), "chest")
    add_r(create_box("ChStripe", (0.52, 0.04, 0.055), loc=(0, -0.32, 1.08), mat=m_gold, bevel=0.008), "chest")

    # Rounded Patrol Helmet + Peaked Security Cap + Glowing Red Visor (facing -Y!)
    add_r(create_sphere("ChHelmet", 0.255, scale=(1.02, 0.96, 0.96), loc=(0, 0, 1.69), mat=m_armor), "head")
    add_r(create_lathe_mesh("ChCapCrown", [(0.23, 1.85), (0.275, 1.98), (0.02, 2.00)], 18, loc=(0, 0.02, 0), mat=m_armor, subsurf=1), "head")
    add_r(create_sphere("ChCapBrim", 0.21, scale=(1.05, 0.75, 0.16), loc=(0, -0.22, 1.84), rot=(math.radians(-10), 0, 0), mat=m_dark), "head")
    add_r(create_box("ChCapBadge", (0.10, 0.04, 0.10), loc=(0, -0.255, 1.92), rot=(0, 0, math.pi * 0.25), mat=m_gold, bevel=0.008), "head")
    add_r(create_capsule("ChVisorFrame", 0.082, 0.34, loc=(0, -0.215, 1.70), rot=(0, math.pi * 0.5, 0), scale=(1.0, 0.62, 1.0), mat=m_dark), "head")
    add_r(create_capsule("ChVisor", 0.058, 0.30, loc=(0, -0.238, 1.70), rot=(0, math.pi * 0.5, 0), scale=(1.0, 0.58, 1.0), mat=m_red_glow), "head")
    add_r(create_box("ChGrille", (0.16, 0.04, 0.065), loc=(0, -0.225, 1.57), mat=m_slate, bevel=0.008), "head")

    # Police Light Bar on top of cap
    add_r(create_box("ChSirenBar", (0.42, 0.12, 0.05), loc=(0, 0.02, 2.01), mat=m_dark, bevel=0.01), "head")
    add_r(create_capsule("ChSirenBlue", 0.058, 0.15, loc=(0.125, 0.02, 2.06), rot=(0, math.pi * 0.5, 0), mat=m_blue_glow), "head")
    add_r(create_capsule("ChSirenRed", 0.058, 0.15, loc=(-0.125, 0.02, 2.06), rot=(0, math.pi * 0.5, 0), mat=m_red_glow), "head")

    # Articulated Arms + Electric Patrol Baton (in character's Right hand = -X in Blender!)
    for sl, sx in [("L", 1.0), ("R", -1.0)]:
        add_r(create_sphere(f"ChPauldron_{sl}", 0.145, loc=(sx * 0.42, 0, 1.35), mat=m_armor), f"upperArm.{sl}")
        arm_m = create_tapered_limb(f"ChArm_{sl}", 0.102, 0.076, 0.52, 1.34, sx * 0.43, mat=m_slate, segs=12, rings=10)
        add_b_z(arm_m, [(0.84, f"foreArm.{sl}"), (1.07, f"upperArm.{sl}"), (1.34, f"upperArm.{sl}")])
        add_r(create_sphere(f"ChGlove_{sl}", 0.095, loc=(sx * 0.43, 0, 0.80), mat=m_dark), f"foreArm.{sl}")
        if sl == "R":
            add_r(create_capsule("ChBatonHandle", 0.03, 0.20, loc=(sx * 0.43, -0.09, 0.80), rot=(math.pi * 0.5, 0, 0), mat=m_dark, subsurf=0), "foreArm.R")
            add_r(create_capsule("ChBatonRod", 0.036, 0.44, loc=(sx * 0.43, -0.38, 0.80), rot=(math.pi * 0.5, 0, 0), mat=m_blue_glow, subsurf=0), "foreArm.R")

    # Articulated Armored Legs + Chunky Boots
    for sl, sx in [("L", 1.0), ("R", -1.0)]:
        leg_m = create_tapered_limb(f"ChLeg_{sl}", 0.125, 0.092, 0.62, 0.72, sx * 0.19, mat=m_dark, segs=12, rings=10)
        add_b_z(leg_m, [(0.12, f"shin.{sl}"), (0.39, f"thigh.{sl}"), (0.72, f"thigh.{sl}")])
        add_r(create_sphere(f"ChKnee_{sl}", 0.105, loc=(sx * 0.19, -0.06, 0.40), mat=m_slate, subsurf=0), f"thigh.{sl}")
        add_r(create_capsule(f"ChBoot_{sl}", 0.13, 0.40, loc=(sx * 0.19, -0.07, 0.08), rot=(math.pi * 0.5, 0, 0), scale=(1.04, 0.62, 1.0), mat=m_armor), f"shin.{sl}")

    # Join & bind
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = "chaser_mesh"
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj

    # Bake Animations (Idle, Run, Caught)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    def anim_idle(arm):
        for step in range(5):
            f = 1 + step * 12
            t = (step / 4.0) * math.tau
            b = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, b * 0.02))
            set_rot(arm, "hips", 4, 0, 0)
            set_rot(arm, "head", 0, b * 14, 0)
            set_rot(arm, "upperArm.L", 8 + b * 4, 0, 12)
            set_rot(arm, "foreArm.L", -28, 0, 0)
            set_rot(arm, "upperArm.R", -16 - b * 4, 0, -12)
            set_rot(arm, "foreArm.R", -52, 0, 0)
            key_all(arm, f)

    def anim_run(arm):
        for step in range(5):
            f = 1 + step * 5
            ph = (step / 4.0) * math.tau
            s, c = math.sin(ph), math.cos(ph)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((s * 0.04, 0, abs(c) * 0.11 - 0.03))
            set_rot(arm, "hips", 14, s * 10, s * 5)
            set_rot(arm, "chest", 6, -s * 14, 0)
            set_rot(arm, "head", -12, s * 6, 0)
            set_rot(arm, "thigh.L", -s * 54, 0, 2)
            set_rot(arm, "shin.L", max(10, 52 + c * 46), 0, 0)
            set_rot(arm, "thigh.R", s * 54, 0, -2)
            set_rot(arm, "shin.R", max(10, 52 - c * 46), 0, 0)
            set_rot(arm, "upperArm.L", s * 54, 0, 12)
            set_rot(arm, "foreArm.L", -78 - max(0, -s) * 18, 0, 0)
            set_rot(arm, "upperArm.R", -s * 54 - 14, 0, -12)
            set_rot(arm, "foreArm.R", -82 - max(0, s) * 16, 0, 0)
            key_all(arm, f)

    def anim_caught(arm):
        for f, p in [(1, 0.0), (12, 1.0)]:
            pose_reset(arm)
            set_rot(arm, "hips", 12 * p, 0, 0)
            set_rot(arm, "upperArm.R", -85 * p, 0, -18)
            set_rot(arm, "foreArm.R", -35 * p, 0, 0)
            set_rot(arm, "upperArm.L", -40 * p, 0, 18)
            key_all(arm, f)

    bake_nla(arm_obj, "Idle", 1, 49, anim_idle)
    bake_nla(arm_obj, "Run", 1, 21, anim_run)
    bake_nla(arm_obj, "Caught", 1, 12, anim_caught)
    bpy.ops.object.mode_set(mode="OBJECT")

    out_path = os.path.join(OUT_DIR, "chaser.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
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
    print(f"Exported {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")


def build_drone():
    clear_scene()
    print("Building Twin-Rotor Security Drone (drone.glb)...")

    m_body = make_mat("dr_body", "#f1f5f9", roughness=0.35, metallic=0.2)
    m_armor = make_mat("dr_armor", "#1e3a8a", roughness=0.4, metallic=0.25)
    m_dark = make_mat("dr_dark", "#0f172a", roughness=0.45, metallic=0.3)
    m_slate = make_mat("dr_slate", "#475569", roughness=0.45, metallic=0.3)
    m_gold = make_mat("dr_gold", "#facc15", roughness=0.35, metallic=0.4)
    m_blue = make_mat("dr_blue", "#38bdf8", roughness=0.2, emissive=1.8)
    m_red = make_mat("dr_red", "#ef4444", roughness=0.2, emissive=1.8)

    body_parts = [
        create_sphere("DrFuselage", 0.28, scale=(1.0, 1.18, 0.48), loc=(0, 0, 0), mat=m_body, subsurf=1),
        create_sphere("DrCap", 0.21, scale=(1.0, 1.12, 0.42), loc=(0, 0, 0.08), mat=m_armor, subsurf=1),
        create_capsule("DrStrip", 0.024, 0.36, loc=(0, -0.30, 0.02), rot=(0, math.pi * 0.5, 0), mat=m_blue, subsurf=0),
        create_sphere("DrCam", 0.11, loc=(0, -0.12, -0.14), mat=m_dark, subsurf=1),
        create_capsule("DrLens", 0.065, 0.09, loc=(0, -0.22, -0.14), rot=(math.pi * 0.5, 0, 0), mat=m_red, subsurf=0),
    ]
    for sx in (-1, 1):
        body_parts.append(create_capsule(f"DrArm_{sx}", 0.036, 0.38, loc=(sx * 0.36, 0, 0.04), rot=(0, math.pi * 0.5, 0), mat=m_dark, subsurf=0))
        body_parts.append(create_torus(f"DrRing_{sx}", 0.22, 0.026, loc=(sx * 0.53, 0, 0.07), mat=m_slate))

    bpy.ops.object.select_all(action="DESELECT")
    for p in body_parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = body_parts[0]
    bpy.ops.object.join()
    drone_body = bpy.context.active_object
    drone_body.name = "DroneBody"

    # Separate spinning rotor blades
    rotor_l = create_box("RotorL", (0.38, 0.065, 0.018), loc=(0.53, 0, 0.09), mat=m_gold, bevel=0.005)
    rotor_r = create_box("RotorR", (0.38, 0.065, 0.018), loc=(-0.53, 0, 0.09), mat=m_gold, bevel=0.005)
    rotor_l.parent = drone_body
    rotor_r.parent = drone_body

    out_path = os.path.join(OUT_DIR, "drone.glb")
    bpy.ops.object.select_all(action="DESELECT")
    drone_body.select_set(True)
    rotor_l.select_set(True)
    rotor_r.select_set(True)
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
    build_chaser()
    build_drone()
    print("Chaser & Drone built successfully.")
