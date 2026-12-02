import json
import math
import os
import sys

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector


OUT_DIR = r"C:\Users\evanh\.gemini\antigravity\scratch\mediawan-signal-wall"
BLEND_PATH = os.path.join(OUT_DIR, "apartment_scene.blend")
RENDER_PATH = os.path.join(OUT_DIR, "room-bg.jpg")


def get_argv_after_sep():
    if "--" in sys.argv:
        return sys.argv[sys.argv.index("--") + 1 :]
    return []


def enum_ids(rna_obj, prop_name):
    return [item.identifier for item in rna_obj.bl_rna.properties[prop_name].enum_items]


def set_enum_safe(obj, prop_name, candidates):
    valid = enum_ids(obj, prop_name)
    for c in candidates:
        if c in valid or "NONE" in valid or not valid:
            try:
                setattr(obj, prop_name, c)
                return c
            except TypeError:
                continue
    for c in valid:
        try:
            setattr(obj, prop_name, c)
            return c
        except TypeError:
            continue
    return None


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_make_collection(name):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_obj(obj, collection=None):
    target = collection or bpy.context.scene.collection
    if obj.name not in target.objects:
        target.objects.link(obj)
    return obj


def set_bsdf_input(bsdf, name, value):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = value


def srgb_to_linear_channel(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str, alpha=1.0):
    s = hex_str.lstrip("#")
    r, g, b = (int(s[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear_channel(r), srgb_to_linear_channel(g), srgb_to_linear_channel(b), alpha)


def make_plaster_material(name, hex_a="#e3d9cb", hex_b="#d6cbb9", rough_min=0.72, rough_max=0.84, bump_dist=0.0008):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")

    tex_coord = nodes.new("ShaderNodeTexCoord")
    noise_macro = nodes.new("ShaderNodeTexNoise")
    noise_macro.inputs["Scale"].default_value = 3.2
    noise_macro.inputs["Detail"].default_value = 4.0
    noise_macro.inputs["Roughness"].default_value = 0.55

    noise_trowel = nodes.new("ShaderNodeTexNoise")
    noise_trowel.inputs["Scale"].default_value = 24.0
    noise_trowel.inputs["Detail"].default_value = 6.0
    noise_trowel.inputs["Roughness"].default_value = 0.6

    noise_micro = nodes.new("ShaderNodeTexNoise")
    noise_micro.inputs["Scale"].default_value = 155.0
    noise_micro.inputs["Detail"].default_value = 8.0

    mix_col = nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = hex_rgba(hex_a)
    mix_col.inputs["B"].default_value = hex_rgba(hex_b)

    ramp_rough = nodes.new("ShaderNodeMapRange")
    ramp_rough.inputs["From Min"].default_value = 0.25
    ramp_rough.inputs["From Max"].default_value = 0.75
    ramp_rough.inputs["To Min"].default_value = rough_min
    ramp_rough.inputs["To Max"].default_value = rough_max

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = bump_dist

    links.new(tex_coord.outputs["Object"], noise_macro.inputs["Vector"])
    links.new(tex_coord.outputs["Object"], noise_trowel.inputs["Vector"])
    links.new(tex_coord.outputs["Object"], noise_micro.inputs["Vector"])
    links.new(noise_macro.outputs["Fac"], mix_col.inputs["Factor"])
    links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])
    links.new(noise_trowel.outputs["Fac"], ramp_rough.inputs["Value"])
    links.new(ramp_rough.outputs["Result"], bsdf.inputs["Roughness"])
    links.new(noise_micro.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_microcement_floor_material(name):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")

    tex_coord = nodes.new("ShaderNodeTexCoord")
    noise_a = nodes.new("ShaderNodeTexNoise")
    noise_a.inputs["Scale"].default_value = 2.6
    noise_a.inputs["Detail"].default_value = 5.0
    noise_a.inputs["Roughness"].default_value = 0.62

    noise_b = nodes.new("ShaderNodeTexNoise")
    noise_b.inputs["Scale"].default_value = 18.0
    noise_b.inputs["Detail"].default_value = 8.0

    mix_col = nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = hex_rgba("#c0b6a8")
    mix_col.inputs["B"].default_value = hex_rgba("#afa596")

    rough_map = nodes.new("ShaderNodeMapRange")
    rough_map.inputs["From Min"].default_value = 0.28
    rough_map.inputs["From Max"].default_value = 0.72
    rough_map.inputs["To Min"].default_value = 0.26
    rough_map.inputs["To Max"].default_value = 0.44

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.0005

    set_bsdf_input(bsdf, "Coat Weight", 0.08)
    set_bsdf_input(bsdf, "Coat Roughness", 0.25)

    links.new(tex_coord.outputs["Object"], noise_a.inputs["Vector"])
    links.new(tex_coord.outputs["Object"], noise_b.inputs["Vector"])
    links.new(noise_a.outputs["Fac"], mix_col.inputs["Factor"])
    links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])
    links.new(noise_a.outputs["Fac"], rough_map.inputs["Value"])
    links.new(rough_map.outputs["Result"], bsdf.inputs["Roughness"])
    links.new(noise_b.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_boucle_fabric_material(name):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")

    tex_coord = nodes.new("ShaderNodeTexCoord")

    wave_u = nodes.new("ShaderNodeTexWave")
    wave_u.wave_type = "BANDS"
    wave_u.bands_direction = "X"
    wave_u.inputs["Scale"].default_value = 110.0
    wave_u.inputs["Distortion"].default_value = 2.4

    wave_v = nodes.new("ShaderNodeTexWave")
    wave_v.wave_type = "BANDS"
    wave_v.bands_direction = "Y"
    wave_v.inputs["Scale"].default_value = 110.0
    wave_v.inputs["Distortion"].default_value = 2.4

    noise_yarn = nodes.new("ShaderNodeTexNoise")
    noise_yarn.inputs["Scale"].default_value = 55.0
    noise_yarn.inputs["Detail"].default_value = 8.0

    mix_weave = nodes.new("ShaderNodeMix")
    mix_weave.data_type = "FLOAT"
    mix_weave.inputs["Factor"].default_value = 0.5

    mix_fine = nodes.new("ShaderNodeMix")
    mix_fine.data_type = "FLOAT"
    mix_fine.inputs["Factor"].default_value = 0.42

    mix_col = nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = hex_rgba("#625c55")
    mix_col.inputs["B"].default_value = hex_rgba("#4b4640")

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.0012

    set_bsdf_input(bsdf, "Roughness", 0.89)
    set_bsdf_input(bsdf, "Sheen Weight", 0.85)
    set_bsdf_input(bsdf, "Sheen Roughness", 0.48)

    links.new(tex_coord.outputs["Object"], wave_u.inputs["Vector"])
    links.new(tex_coord.outputs["Object"], wave_v.inputs["Vector"])
    links.new(tex_coord.outputs["Object"], noise_yarn.inputs["Vector"])
    links.new(wave_u.outputs["Fac"], mix_weave.inputs["A"])
    links.new(wave_v.outputs["Fac"], mix_weave.inputs["B"])
    links.new(mix_weave.outputs["Result"], mix_fine.inputs["A"])
    links.new(noise_yarn.outputs["Fac"], mix_fine.inputs["B"])
    links.new(noise_yarn.outputs["Fac"], mix_col.inputs["Factor"])
    links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])
    links.new(mix_fine.outputs["Result"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_pbr_solid(name, hex_color, roughness=0.3, metallic=0.0, coat=0.0, coat_rough=0.12):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    set_bsdf_input(bsdf, "Base Color", hex_rgba(hex_color))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", metallic)
    set_bsdf_input(bsdf, "Coat Weight", coat)
    set_bsdf_input(bsdf, "Coat Roughness", coat_rough)
    return mat


def make_emission_material(name, color_rgba, strength):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    set_bsdf_input(bsdf, "Base Color", color_rgba)
    set_bsdf_input(bsdf, "Emission Color", color_rgba)
    set_bsdf_input(bsdf, "Emission Strength", strength)
    set_bsdf_input(bsdf, "Roughness", 0.15)
    return mat


def make_box(name, size_xyz, center_xyz, mat, col, bevel_width=0.0, bevel_segments=2):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size_xyz, verts=bm.verts)
    if bevel_width > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=bevel_segments,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center_xyz
    if mat:
        obj.data.materials.append(mat)
    # Keep flat architectural faces crisp (no pillow shading) while retaining bevel highlights
    for poly in obj.data.polygons:
        poly.use_smooth = False
    link_obj(obj, col)
    return obj


def build_architecture(col):
    mats = {
        "wall_warm": make_plaster_material("Mat_Wall_WarmPlaster", "#ebe2d5", "#dfd3c2", 0.72, 0.84, 0.0007),
        "ceil_warm": make_plaster_material("Mat_Ceiling_WarmPlaster", "#e6ddd0", "#dad0c1", 0.78, 0.88, 0.0005),
        "hall_dark": make_plaster_material("Mat_Hall_Dark", "#141518", "#0d0e11", 0.84, 0.92, 0.0008),
        "shadow_gap": make_pbr_solid("Mat_ShadowGap", "#5a5248", roughness=0.86),
        "floor": make_microcement_floor_material("Mat_Floor_Microcement"),
        "can_baffle": make_pbr_solid("Mat_Spot_Baffle", "#b8afa3", roughness=0.40, metallic=0.15),
        "spot_lens": make_emission_material("Mat_Spot_Lens", (1.0, 0.92, 0.80, 1.0), 22.0),
    }

    # Seamless microcement floor
    make_box("Arch_Floor", (12.0, 10.0, 0.10), (-0.4, -2.2, -0.05), mats["floor"], col)

    # Subtle 1cm dark architectural floor reveal (real room baseboard shadow)
    make_box("Arch_BackReveal_Floor", (4.55, 0.06, 0.014), (-0.30, 0.04, 0.007), mats["shadow_gap"], col)

    # Back accent wall with crisp left corner reveal (z = 0.012 .. 2.70)
    make_box(
        "Arch_Wall_Back",
        (4.52, 0.16, 2.688),
        (-0.30, 0.08, 0.012 + 2.688 / 2.0),
        mats["wall_warm"],
        col,
        bevel_width=0.004,
        bevel_segments=2,
    )

    # Right return wall (runs seamlessly from back wall toward foreground)
    make_box(
        "Arch_Wall_Right",
        (0.24, 7.6, 2.82),
        (1.94 + 0.12, -2.8, 1.41),
        mats["wall_warm"],
        col,
        bevel_width=0.003,
        bevel_segments=2,
    )

    # Left dark hallway walls & deep recessed corridor
    make_box("Arch_Hall_Back", (3.6, 0.2, 2.85), (-4.0, 1.55, 1.425), mats["hall_dark"], col)
    make_box("Arch_Hall_Left", (0.2, 7.6, 2.85), (-4.6, -2.0, 1.425), mats["hall_dark"], col)
    make_box("Arch_Hall_InnerReturn", (0.2, 1.4, 2.76), (-2.64, 0.85, 1.38), mats["hall_dark"], col)

    # Dropped main room ceiling & taller hallway ceiling
    make_box(
        "Arch_Ceiling_Main",
        (4.92, 7.2, 0.30),
        (-0.28, -2.8, 2.70 + 0.15),
        mats["ceil_warm"],
        col,
        bevel_width=0.004,
        bevel_segments=2,
    )
    make_box("Arch_Ceiling_Hall", (3.0, 7.2, 0.30), (-4.05, -2.8, 2.82 + 0.15), mats["hall_dark"], col)

    # 4 Recessed architectural downlights cleanly visible in ceiling + casting parabolic wall scallops
    spot_xs = [-1.84, -0.78, 0.28, 1.34]
    for i, sx in enumerate(spot_xs):
        bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.056, depth=0.012, location=(sx, -0.56, 2.697))
        trim = bpy.context.active_object
        trim.name = f"Spot_Trim_{i+1}"
        trim.data.materials.append(mats["can_baffle"])

        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.042, depth=0.006, location=(sx, -0.56, 2.694))
        lens = bpy.context.active_object
        lens.name = f"Spot_Lens_{i+1}"
        lens.data.materials.append(mats["spot_lens"])

        # Wall-washer spot close to back wall creating 4 crisp warm parabolic scallops
        ldata = bpy.data.lights.new(name=f"Light_CeilingSpot_{i+1}", type="SPOT")
        ldata.energy = 365.0
        ldata.color = (1.0, 0.85, 0.67)
        ldata.spot_size = math.radians(64.0)
        ldata.spot_blend = 0.78
        ldata.shadow_soft_size = 0.045
        lobj = bpy.data.objects.new(name=f"Light_CeilingSpot_{i+1}", object_data=ldata)
        lobj.location = (sx, -0.34, 2.68)
        lobj.rotation_euler = Euler((math.radians(-8.0), 0.0, 0.0), "XYZ")
        link_obj(lobj, col)

    # Hallway pinpoint recessed downlight (matches small bright dot on upper-left ceiling)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.032, depth=0.006, location=(-2.95, -0.86, 2.816))
    hall_lens = bpy.context.active_object
    hall_lens.name = "Hall_Spot_Lens"
    hall_lens.data.materials.append(mats["spot_lens"])

    hall_ldata = bpy.data.lights.new("Light_HallPin", type="SPOT")
    hall_ldata.energy = 16.0
    hall_ldata.color = (1.0, 0.86, 0.70)
    hall_ldata.spot_size = math.radians(46.0)
    hall_ldata.spot_blend = 0.75
    hall_lobj = bpy.data.objects.new("Light_HallPin", hall_ldata)
    hall_lobj.location = (-2.95, -0.86, 2.80)
    link_obj(hall_lobj, col)

    # Right return wall grazing spotlight (warm cone above monitor & books)
    rw_ldata = bpy.data.lights.new("Light_RightWallWash", type="SPOT")
    rw_ldata.energy = 245.0
    rw_ldata.color = (1.0, 0.88, 0.73)
    rw_ldata.spot_size = math.radians(66.0)
    rw_ldata.spot_blend = 0.80
    rw_ldata.shadow_soft_size = 0.055
    rw_lobj = bpy.data.objects.new("Light_RightWallWash", rw_ldata)
    rw_lobj.location = (1.68, -1.78, 2.68)
    rw_lobj.rotation_euler = Euler((0.0, math.radians(-10.0), 0.0), "XYZ")
    link_obj(rw_lobj, col)

    # Gentle natural room fill (kept low so the 4 wall scallops keep crisp shadows & contrast)
    fill_ldata = bpy.data.lights.new("Light_RoomFill", type="AREA")
    fill_ldata.shape = "RECTANGLE"
    fill_ldata.size = 5.4
    fill_ldata.size_y = 2.8
    fill_ldata.energy = 58.0
    fill_ldata.color = (1.0, 0.95, 0.89)
    fill_lobj = bpy.data.objects.new("Light_RoomFill", fill_ldata)
    fill_lobj.location = (-0.30, -5.6, 1.55)
    fill_lobj.rotation_euler = Euler((math.radians(84.0), 0.0, 0.0), "XYZ")
    link_obj(fill_lobj, col)


def build_led_shelf(col):
    # Empty bare floating white LED shelf matching exact camera composition
    # Spans x = -1.74 .. +1.88 (butts cleanly into right sideboard & back wall at y=0)
    shelf_lacquer = make_pbr_solid("Mat_Shelf_Lacquer", "#ede8df", roughness=0.25, coat=0.14, coat_rough=0.18)
    led_cove_mat = make_emission_material("Mat_Shelf_LED_Cove", (1.0, 0.94, 0.83, 1.0), 7.5)
    led_under_mat = make_emission_material("Mat_Shelf_LED_Under", (1.0, 0.96, 0.88, 1.0), 14.0)

    x_min, x_max = -1.74, 1.88
    w = x_max - x_min
    cx = (x_min + x_max) / 2.0
    z_bot, z_top = 0.420, 0.500
    h = z_top - z_bot
    cz = (z_bot + z_top) / 2.0

    make_box("Shelf_MainLedge", (w, 0.36, h), (cx, -0.18, cz), shelf_lacquer, col, bevel_width=0.0025, bevel_segments=2)

    # Recessed LED cove light bars (delicate warm glow along back seam + crisp under-lip rim)
    make_box("Shelf_LED_TopCove", (w - 0.06, 0.012, 0.005), (cx, -0.008, z_top + 0.001), led_cove_mat, col)
    make_box("Shelf_LED_UnderLip", (w - 0.04, 0.016, 0.005), (cx, -0.33, z_bot - 0.002), led_under_mat, col)

    up_ldata = bpy.data.lights.new("Light_Shelf_UpGlow", type="AREA")
    up_ldata.shape = "RECTANGLE"
    up_ldata.size = w - 0.12
    up_ldata.size_y = 0.035
    up_ldata.energy = 15.0
    up_ldata.color = (1.0, 0.93, 0.80)
    up_lobj = bpy.data.objects.new("Light_Shelf_UpGlow", up_ldata)
    up_lobj.location = (cx, -0.025, z_top + 0.012)
    up_lobj.rotation_euler = Euler((math.radians(155.0), 0.0, 0.0), "XYZ")
    link_obj(up_lobj, col)

    dn_ldata = bpy.data.lights.new("Light_Shelf_UnderGlow", type="AREA")
    dn_ldata.shape = "RECTANGLE"
    dn_ldata.size = w - 0.08
    dn_ldata.size_y = 0.025
    dn_ldata.energy = 16.0
    dn_ldata.color = (1.0, 0.95, 0.85)
    dn_lobj = bpy.data.objects.new("Light_Shelf_UnderGlow", dn_ldata)
    dn_lobj.location = (cx, -0.26, z_bot - 0.010)
    dn_lobj.rotation_euler = Euler((math.radians(-6.0), 0.0, 0.0), "XYZ")
    link_obj(dn_lobj, col)

    return {"x_min": x_min, "x_max": x_max, "y_front": -0.36, "y_mid": -0.20, "z_top": z_top, "z_bot": z_bot}


def build_lounge_chair(col):
    # Sculpted molded bouclé swivel armchair bottom-left
    fabric_mat = make_boucle_fabric_material("Mat_Chair_Boucle")
    chrome_mat = make_pbr_solid("Mat_Chair_Chrome", "#d9dad9", roughness=0.14, metallic=0.96)
    glide_mat = make_pbr_solid("Mat_Chair_Glide", "#1a1a1c", roughness=0.55)

    parent = bpy.data.objects.new("Chair_Pivot", None)
    parent.location = (-1.94, -2.02, 0.0)
    parent.rotation_euler = Euler((0.0, 0.0, math.radians(-26.0)), "XYZ")
    link_obj(parent, col)

    # Ergonomic sculpted bucket shell built via quad grid + SubD + Solidify
    bm = bmesh.new()
    # Profile from front lip of seat (i=0..5) curving smoothly up backrest (i=6..10)
    spine_pts = [
        # (y, z, half_w, side_curl_z, back_bow_y)
        (-0.34, 0.38, 0.34, 0.015, 0.00),
        (-0.22, 0.40, 0.35, 0.025, 0.00),
        (-0.08, 0.39, 0.36, 0.045, 0.01),
        (0.08, 0.395, 0.36, 0.068, 0.02),
        (0.20, 0.43, 0.35, 0.095, 0.045),
        (0.27, 0.52, 0.34, 0.090, 0.070),
        (0.32, 0.65, 0.345, 0.065, 0.065),
        (0.36, 0.77, 0.355, 0.042, 0.055),
        (0.39, 0.86, 0.34, 0.028, 0.040),
    ]
    cols_u = [-1.0, -0.66, -0.33, 0.0, 0.33, 0.66, 1.0]
    grid = []
    for y0, z0, hw, curl_z, bow_y in spine_pts:
        row = []
        for u in cols_u:
            au = abs(u)
            x = u * hw
            y = y0 - bow_y * (au ** 2) * 1.4
            z = z0 + curl_z * (au ** 2)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for r in range(len(grid) - 1):
        for c in range(len(cols_u) - 1):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shell_mesh = bpy.data.meshes.new("Chair_BucketShell")
    bm.to_mesh(shell_mesh)
    bm.free()

    shell = bpy.data.objects.new("Chair_BucketShell", shell_mesh)
    shell.parent = parent
    shell.data.materials.append(fabric_mat)
    for p in shell.data.polygons:
        p.use_smooth = True

    sol = shell.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.036
    sol.offset = -1.0
    sub = shell.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 3
    link_obj(shell, col)

    # Chrome central pedestal + under-plate + 4 tapered spider legs + glides resting on z=0
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.028, depth=0.35, location=(0.0, 0.0, 0.22))
    stem = bpy.context.active_object
    stem.name = "Chair_Stem"
    stem.parent = parent
    stem.data.materials.append(chrome_mat)
    for p in stem.data.polygons:
        p.use_smooth = True

    for i in range(4):
        ang = math.radians(45 + i * 90)
        leg_mesh = bpy.data.meshes.new(f"Chair_Leg_{i+1}")
        bm_l = bmesh.new()
        bmesh.ops.create_cube(bm_l, size=1.0)
        # Tapered extruded bar sloping from central hub down to floor pad
        for v in bm_l.verts:
            t = 0.0 if v.co.x < 0 else 1.0
            v.co.x = 0.02 if t == 0 else 0.34
            v.co.y *= (0.028 if t == 0 else 0.016)
            v.co.z = (0.095 if t == 0 else 0.014) + v.co.z * (0.028 if t == 0 else 0.014)
        bmesh.ops.bevel(bm_l, geom=list(bm_l.edges), offset=0.004, segments=2, affect="EDGES", clamp_overlap=True)
        bm_l.to_mesh(leg_mesh)
        bm_l.free()

        leg = bpy.data.objects.new(f"Chair_Leg_{i+1}", leg_mesh)
        leg.parent = parent
        leg.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")
        leg.data.materials.append(chrome_mat)
        for p in leg.data.polygons:
            p.use_smooth = True
        link_obj(leg, col)

        gx = math.cos(ang) * 0.325
        gy = math.sin(ang) * 0.325
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.016, depth=0.012, location=(gx, gy, 0.006))
        glide = bpy.context.active_object
        glide.name = f"Chair_Glide_{i+1}"
        glide.parent = parent
        glide.data.materials.append(glide_mat)


def build_coffee_table(col):
    table_mat = make_pbr_solid("Mat_CoffeeTable_Plaster", "#b2a99c", roughness=0.38, coat=0.04)
    box_mat = make_pbr_solid("Mat_RemoteBox_Black", "#111214", roughness=0.46, metallic=0.06)

    # Low large minimalist round coffee table foreground bottom-center (cleanly framed)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.76, depth=0.046, location=(-0.18, -2.35, 0.302))
    top = bpy.context.active_object
    top.name = "CoffeeTable_Top"
    top.data.materials.append(table_mat)
    for p in top.data.polygons:
        p.use_smooth = True
    bev = top.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.006
    bev.segments = 3

    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.35, depth=0.28, location=(-0.18, -2.35, 0.14))
    base = bpy.context.active_object
    base.name = "CoffeeTable_Pedestal"
    base.data.materials.append(table_mat)
    for p in base.data.polygons:
        p.use_smooth = True

    # Matte black architectural box on the tabletop (matches foreground dark rectangle)
    rbox = make_box("CoffeeTable_BlackBox", (0.28, 0.21, 0.052), (-0.54, -1.96, 0.325 + 0.026), box_mat, col, bevel_width=0.003, bevel_segments=2)
    rbox.rotation_euler = Euler((0.0, 0.0, math.radians(6.0)), "XYZ")


def build_sideboard_and_props(col):
    cred_mat = make_pbr_solid("Mat_Sideboard_Lacquer", "#d9d3c8", roughness=0.36, coat=0.04, coat_rough=0.22)
    toe_mat = make_pbr_solid("Mat_Sideboard_ToeKick", "#9c9488", roughness=0.55)
    alu_mat = make_pbr_solid("Mat_Monitor_Alu", "#8e8b85", roughness=0.26, metallic=0.88)
    frame_mat = make_pbr_solid("Mat_Monitor_Frame", "#1e1e21", roughness=0.32, metallic=0.35)

    # Glossy obsidian screen catching subtle warm bounce
    scr_mat = bpy.data.materials.new("Mat_Monitor_Glass")
    scr_mat.use_nodes = True
    bsdf = next(n for n in scr_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    set_bsdf_input(bsdf, "Base Color", hex_rgba("#090a0c"))
    set_bsdf_input(bsdf, "Roughness", 0.035)
    set_bsdf_input(bsdf, "IOR", 1.52)
    set_bsdf_input(bsdf, "Coat Weight", 1.0)
    set_bsdf_input(bsdf, "Coat Roughness", 0.02)

    paper_mat = make_pbr_solid("Mat_Papers_White", "#ece6dc", roughness=0.82)

    # Credenza shell: flush at x = +1.94 (right wall), front face at x = +1.34, y = -0.82 .. -2.92
    x0, x1 = 1.34, 1.94
    y0, y1 = -2.92, -0.82
    z_plinth = 0.11
    z_top = 0.88
    cx = (x0 + x1) / 2.0
    cy = (y0 + y1) / 2.0
    cw = x1 - x0
    cl = y1 - y0

    # Recessed plinth
    make_box("Credenza_Plinth", (cw - 0.05, cl - 0.04, z_plinth), (cx + 0.025, cy, z_plinth / 2.0), toe_mat, col)
    # Main carcass box slightly inset behind 3 doors
    make_box(
        "Credenza_Body",
        (cw - 0.022, cl, z_top - z_plinth),
        (cx + 0.011, cy, z_plinth + (z_top - z_plinth) / 2.0),
        cred_mat,
        col,
        bevel_width=0.002,
    )

    # 3 crisp handleless cabinet doors on front facade (x = 1.34) with 4mm shadow gaps
    door_len = (cl - 0.012) / 3.0
    for i in range(3):
        dy = y1 - door_len / 2.0 - i * (door_len + 0.006)
        make_box(
            f"Credenza_Door_{i+1}",
            (0.022, door_len, z_top - z_plinth - 0.004),
            (x0 + 0.011, dy, z_plinth + (z_top - z_plinth) / 2.0),
            cred_mat,
            col,
            bevel_width=0.0025,
            bevel_segments=2,
        )

    # Minimalist Display Monitor on sideboard turned +22 deg so dark glass screen (-X) faces 3/4 toward viewer
    mon = bpy.data.objects.new("Monitor_Pivot", None)
    mon.location = (1.58, -1.16, z_top)
    mon.rotation_euler = Euler((0.0, 0.0, math.radians(22.0)), "XYZ")
    link_obj(mon, col)

    m_foot = make_box("Monitor_Foot", (0.14, 0.22, 0.010), (0.0, 0.0, 0.005), alu_mat, col, bevel_width=0.002)
    m_foot.parent = mon
    m_neck = make_box("Monitor_Neck", (0.018, 0.06, 0.20), (0.04, 0.0, 0.105), alu_mat, col, bevel_width=0.002)
    m_neck.parent = mon

    m_body = make_box("Monitor_Body", (0.022, 0.56, 0.36), (-0.01, 0.0, 0.305), frame_mat, col, bevel_width=0.006, bevel_segments=3)
    m_body.parent = mon
    m_glass = make_box("Monitor_Glass", (0.005, 0.534, 0.334), (-0.021, 0.0, 0.305), scr_mat, col, bevel_width=0.002)
    m_glass.parent = mon

    # Fanned stack of architectural papers next to monitor
    for i in range(14):
        ang = math.radians(-12.0 + ((i * 7) % 11 - 5) * 1.1)
        ox = 1.48 + ((i % 3) - 1) * 0.004
        oy = -1.52 + ((i % 4) - 1.5) * 0.005
        oz = z_top + 0.001 + i * 0.0018
        sheet = make_box(f"Sideboard_Paper_{i+1}", (0.23, 0.31, 0.0016), (ox, oy, oz), paper_mat, col)
        sheet.rotation_euler = Euler((0.0, 0.0, ang), "XYZ")

    # Upright Art / Architecture Monographs on foreground-right sideboard
    book_specs = [
        ("ArtBook_1", "#18181a", 0.32, 0.036, 0.24),
        ("ArtBook_2", "#3a3835", 0.31, 0.032, 0.235),
        ("ArtBook_3", "#1b1c1f", 0.33, 0.044, 0.245),
        ("ArtBook_4", "#ded8ce", 0.285, 0.028, 0.22),
        ("ArtBook_5", "#272523", 0.295, 0.034, 0.23),
        ("ArtBook_6", "#d8d1c7", 0.275, 0.026, 0.215),
    ]
    cur_y = -1.72
    for name, bhex, bh, bt, bd in book_specs:
        bmat = make_pbr_solid(f"Mat_{name}", bhex, roughness=0.58)
        book_y = cur_y - bt / 2.0
        # Cover + recessed crisp cream pages
        make_box(name, (bd, bt, bh), (1.58, book_y, z_top + bh / 2.0), bmat, col, bevel_width=0.002, bevel_segments=2)
        cur_y -= (bt + 0.004)


def setup_camera_and_render(col, preview=False):
    scene = bpy.context.scene

    # Architectural 1-point perspective camera giving full UI wall height (~560px) + visible spots, black box & art books
    cam_data = bpy.data.cameras.new("Camera_Salon")
    cam_data.lens = 25.0
    cam_data.sensor_width = 36.0
    cam_data.shift_y = -0.004
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = 4.55
    cam_data.dof.aperture_fstop = 8.0

    cam_obj = bpy.data.objects.new("Camera_Salon", cam_data)
    cam_obj.location = (-0.22, -4.55, 1.26)
    cam_obj.rotation_euler = Euler((math.radians(90.0), 0.0, 0.0), "XYZ")
    link_obj(cam_obj, col)
    scene.camera = cam_obj

    # Subtle warm dark world bounce
    world = bpy.data.worlds.new("World_Salon")
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = hex_rgba("#2b2621")
        bg.inputs["Strength"].default_value = 0.05
    scene.world = world

    # Assign Cycles cleanly
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        print("Render engine notice:", e)

    cycles = scene.cycles
    prefs = bpy.context.preferences.addons["cycles"].preferences
    active_backend = "CPU"
    for backend in ("OPTIX", "CUDA", "HIP"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            gpu_devs = [d for d in prefs.devices if d.type == backend]
            if gpu_devs:
                for d in prefs.devices:
                    d.use = (d.type == backend)
                cycles.device = "GPU"
                active_backend = f"{backend} ({', '.join(d.name for d in gpu_devs)})"
                break
        except Exception:
            continue
    if active_backend == "CPU":
        cycles.device = "CPU"

    cycles.samples = 64 if preview else 256
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = 0.012 if preview else 0.008
    cycles.max_bounces = 8
    cycles.diffuse_bounces = 4
    cycles.glossy_bounces = 4
    cycles.transmission_bounces = 4
    cycles.sample_clamp_indirect = 8.0

    cycles.use_denoising = True
    chosen_den = set_enum_safe(cycles, "denoiser", ["OPENIMAGEDENOISE", "OPTIX"])
    if chosen_den == "OPENIMAGEDENOISE" and hasattr(cycles, "denoising_input_passes"):
        set_enum_safe(cycles, "denoising_input_passes", ["RGB_ALBEDO_NORMAL", "RGB_ALBEDO", "RGB"])

    # Color management (AgX natural highlight roll-off)
    set_enum_safe(scene.view_settings, "view_transform", ["AgX", "Filmic", "Standard"])
    set_enum_safe(scene.view_settings, "look", ["AgX - Medium High Contrast", "AgX - Base Contrast", "None"])
    scene.view_settings.exposure = 0.42

    # Resolution & JPEG output
    scene.render.resolution_x = 1280 if preview else 2560
    scene.render.resolution_y = 714 if preview else 1429
    scene.render.resolution_percentage = 100
    scene.render.filepath = RENDER_PATH
    set_enum_safe(scene.render.image_settings, "file_format", ["JPEG"])
    scene.render.image_settings.quality = 94

    print(f"RENDER_CONFIG: backend={active_backend}, res={scene.render.resolution_x}x{scene.render.resolution_y}, samples={cycles.samples}, vt={scene.view_settings.view_transform}, look={scene.view_settings.look}")
    return cam_obj


def print_projected_coords(scene, cam_obj, shelf_meta):
    def proj(vec):
        ndc = world_to_camera_view(scene, cam_obj, Vector(vec))
        return {"x": round(ndc.x * 1600.0, 1), "y": round((1.0 - ndc.y) * 893.0, 1), "z": round(ndc.z, 3)}

    # Back wall visible interior span + shelf front top deck corners
    wall_tl = proj((-2.48, 0.0, 2.62))
    wall_tr = proj((1.88, 0.0, 2.62))
    wall_bl = proj((-2.48, 0.0, 0.56))
    shelf_l = proj((shelf_meta["x_min"], shelf_meta["y_front"], shelf_meta["z_top"]))
    shelf_r_edge = proj((1.34, shelf_meta["y_front"], shelf_meta["z_top"]))
    shelf_back_l = proj((shelf_meta["x_min"], -0.05, shelf_meta["z_top"]))

    payload = {
        "wall_tl": wall_tl,
        "wall_tr": wall_tr,
        "wall_bl": wall_bl,
        "shelf_top_left_front": shelf_l,
        "shelf_top_right_before_cred": shelf_r_edge,
        "shelf_top_left_back": shelf_back_l,
    }
    print("PROJECTED_1600x893=" + json.dumps(payload))


def main():
    preview = "--preview" in get_argv_after_sep()
    clear_scene()
    col_arch = get_or_make_collection("Architecture")
    col_shelf = get_or_make_collection("Shelf")
    col_furn = get_or_make_collection("Furniture")
    col_cam = get_or_make_collection("Camera")

    build_architecture(col_arch)
    shelf_meta = build_led_shelf(col_shelf)
    build_lounge_chair(col_furn)
    build_coffee_table(col_furn)
    build_sideboard_and_props(col_furn)
    cam_obj = setup_camera_and_render(col_cam, preview=preview)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print_projected_coords(bpy.context.scene, cam_obj, shelf_meta)

    bpy.ops.render.render(write_still=True)
    print(f"RENDER_DONE: {RENDER_PATH} ({os.path.getsize(RENDER_PATH)} bytes)")


if __name__ == "__main__":
    main()
