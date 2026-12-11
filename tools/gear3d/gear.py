# Vitrium gear renders: a stompbox enclosure, a pedal knob and a footswitch, modelled here and rendered top-down
# (orthographic) so the page can lay them over its own colours. Vitrium's own design - no real product is copied.
# Run (Blender 5.2, headless):
#   "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b --factory-startup --python-exit-code 1 -P tools/gear3d/gear.py
# Then: python tools/gear3d/post.py  (turns the renders into the overlays in src/img/gear/)
# Units: 1 Blender unit = 1 mm. Z is up, the camera looks straight down. Light comes from the top left, as in the UI.
import bpy, bmesh, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
PX_PER_MM = 6  # render scale: about 3 CSS px per mm on a 2x screen


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 96
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '16'
    w = bpy.data.worlds.new('w'); sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.02, 0.02, 0.025, 1); bg.inputs[1].default_value = 1.0
    return sc


def material(name, color, rough=0.4, metal=0.0, coat=0.0, bump=0.0, bump_scale=0.6, aniso=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = 0.12
    if aniso:
        p.inputs['Anisotropic'].default_value = aniso
    if bump:  # orange peel of powder coat / cast texture
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bump_scale; n.inputs['Detail'].default_value = 6
        nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Object'], n.inputs['Vector'])
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = 0.05
        nt.links.new(n.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def finish(name):
    """The enclosure's paint finishes (all white: the page tints them). lacquer = glossy clear coat; hammer = hammertone
    (dimpled, like old lab gear); flake = metal-flake sparkle under a deep clear coat; matte = rough powder coat."""
    if name == 'lacquer':
        m = material('lacquer', (0.78, 0.78, 0.78), rough=0.42, coat=0.8, bump=0.12, bump_scale=1.6)
        m.node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value = 0.22
        return m
    if name == 'matte':
        return material('matte', (0.78, 0.78, 0.78), rough=0.85, bump=0.25, bump_scale=3.0)
    m = material(name, (0.78, 0.78, 0.78), rough=0.35 if name == 'hammer' else 0.3,
                 metal=0.12 if name == 'flake' else 0.0, coat=0.5 if name == 'hammer' else 1.0)
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Coat Roughness'].default_value = 0.18 if name == 'hammer' else 0.05
    if name == 'hammer':  # round dimples: the distance to the nearest Voronoi point
        t = nt.nodes.new('ShaderNodeTexVoronoi'); t.inputs['Scale'].default_value = 0.42; t.inputs['Randomness'].default_value = 0.9
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.55; b.inputs['Distance'].default_value = 0.4
        nt.links.new(t.outputs['Distance'], b.inputs['Height'])
    else:  # tiny flakes, each tilted its own way: a fine Voronoi cell colour as a bump
        t = nt.nodes.new('ShaderNodeTexVoronoi'); t.inputs['Scale'].default_value = 2.2
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.5; b.inputs['Distance'].default_value = 0.08
        nt.links.new(t.outputs['Color'], b.inputs['Height'])
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Object'], t.inputs['Vector'])
    nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


FINISHES = os.environ.get('GEAR_FINISHES', 'lacquer,hammer,matte').split(',')  # flake: post.py adds sparkle to lacquer


def holdout(name='hold'):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); h = nt.nodes.new('ShaderNodeHoldout')
    nt.links.new(h.outputs[0], o.inputs[0])
    return m


def smooth(ob, angle=40):
    for poly in ob.data.polygons: poly.use_smooth = True
    try: ob.data.set_sharp_from_angle(angle=math.radians(angle))
    except Exception: pass


def link(ob):
    bpy.context.collection.objects.link(ob); return ob


def rounded_slab(name, w, h, depth, r_corner, r_edge, seg=12):
    """A box w x h (XY) x depth (Z, top at z=0) with round vertical corners and rounded top edges."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * depth - depth / 2))
    vert_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1e-6]
    bmesh.ops.bevel(bm, geom=vert_edges, offset=r_corner, segments=seg, affect='EDGES', profile=0.5)
    bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new(name, me))
    bv = ob.modifiers.new('round', 'BEVEL'); bv.width = r_edge; bv.segments = 8; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(50)
    smooth(ob, 60)
    return ob


def cylinder(name, r, depth, z_top, r_top=None, verts=96, mat=None, loc=(0, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r, radius2=(r_top if r_top is not None else r), depth=depth)
    for v in bm.verts: v.co.z += z_top - depth / 2; v.co.x += loc[0]; v.co.y += loc[1]
    bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if mat: ob.data.materials.append(mat)
    smooth(ob, 35)
    return ob


def bevel(ob, width, seg=4, angle=40):
    b = ob.modifiers.new('bv', 'BEVEL'); b.width = width; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle)
    return b


def knurl(ob, r, ridges, depth):
    """Vertical ridges on a cylinder side: push every other ring of side verts in."""
    me = ob.data
    for v in me.vertices:
        d = math.hypot(v.co.x, v.co.y)
        if d > r * 0.6:
            a = math.atan2(v.co.y, v.co.x)
            k = 0.5 + 0.5 * math.cos(a * ridges)
            s = (d - depth * (1 - k)) / d
            v.co.x *= s; v.co.y *= s


TILT = math.radians(float(os.environ.get('GEAR_TILT', '22')))  # the view: from the player's side, this far from straight down


def camera(sc, w_mm, h_mm, px_per_mm=PX_PER_MM, target=(0, 0, 0), tilt=TILT, dist=300):
    """An orthographic camera tilted toward the back (+Y), as a player sees a pedal on the floor; target = image centre."""
    cd = bpy.data.cameras.new('cam'); cd.type = 'ORTHO'; cd.ortho_scale = max(w_mm, h_mm)
    cam = link(bpy.data.objects.new('cam', cd)); sc.camera = cam
    fwd = Vector((0, math.sin(tilt), -math.cos(tilt)))
    cam.location = Vector(target) - fwd * dist; cam.rotation_euler = (tilt, 0, 0)
    sc.render.resolution_x = round(w_mm * px_per_mm); sc.render.resolution_y = round(h_mm * px_per_mm)
    sc.render.resolution_percentage = 100
    cd.clip_end = 2000


def floor(z):
    """A shadow catcher: the image keeps only the shadow the object casts on the floor (as alpha)."""
    me = bpy.data.meshes.new('floor'); bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=200)
    for v in bm.verts: v.co.z = z
    bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new('floor', me)); ob.is_shadow_catcher = True
    return ob


def along_x(ob, side, loc):
    """Turn a part built along +Z (from z=0 outwards) so it points out of a side wall (side = +1 right, -1 left)."""
    ob.rotation_mode = 'ZYX'  # Z first (a spin about its own axis), then Y (lay it on its side)
    ob.rotation_euler = (0, math.radians(90 * side), 0); ob.location = loc
    return ob


LIGHT = float(os.environ.get('GEAR_LIGHT', '0.17'))  # overall light level (tuned so white paint sits near 0.75)


def sheen(w, h, z=120.0, strength=float(os.environ.get('GEAR_SHEEN', '7'))):
    """A softbox above the object that the camera does not see: its light runs from bright (top left) to dark
    (bottom right), so a glossy top face reflects a diagonal sheen like a lacquered pedal under a studio light."""
    me = bpy.data.meshes.new('sheen'); bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
    for v in bm.verts: v.co = Vector((v.co.x * w * 2.2, v.co.y * h * 2.2, z))
    bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new('sheen', me)); ob.visible_camera = False
    m = bpy.data.materials.new('sheen'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(-38))  # the gradient runs top left -> bottom right
    gr = nt.nodes.new('ShaderNodeTexGradient')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.18; ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
    ramp.color_ramp.elements[1].position = 0.78; ramp.color_ramp.elements[1].color = (0.06, 0.06, 0.06, 1)
    mp.inputs['Location'].default_value = (-0.5, 0, 0)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], gr.inputs['Vector'])
    nt.links.new(gr.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    # seen only in reflections (glossy rays): it adds the sheen without washing the diffuse paint out
    lp = nt.nodes.new('ShaderNodeLightPath'); mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = strength
    nt.links.new(lp.outputs['Is Glossy Ray'], mul.inputs[0]); nt.links.new(mul.outputs[0], em.inputs['Strength'])
    nt.links.new(em.outputs[0], out.inputs[0])
    ob.data.materials.append(m)
    # the object coordinates of the plane run -w..w; scale them so the gradient spans the pedal
    mp.inputs['Scale'].default_value = (1 / (w * 1.1), 1 / (h * 1.1), 1)
    return ob


def lights(size=1.0, top=True):
    """Key: a big soft box up and to the top left; fill from the right; a soft top light for the sheen."""
    def area(name, loc, energy, sz, rot):
        ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy * LIGHT; ld.size = sz
        ob = link(bpy.data.objects.new(name, ld)); ob.location = loc; ob.rotation_euler = rot
        return ob
    s = size
    k = area('key', (-140 * s, 140 * s, 220 * s), 2.2e6 * s * s, (160 if top else 90) * s, (math.radians(-30), math.radians(-30), 0))
    k.rotation_euler = (Vector((0, 0, 0)) - k.location).to_track_quat('-Z', 'Y').to_euler()
    f = area('fill', (180 * s, -60 * s, 160 * s), 0.55e6 * s * s, 220 * s, (0, 0, 0))
    f.rotation_euler = (Vector((0, 0, 0)) - f.location).to_track_quat('-Z', 'Y').to_euler()
    if top: area('top', (0, 0, 260 * s), 0.9e6 * s * s, 260 * s, (0, 0, 0))


def render(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered', path)


def hide(objs, flag):
    for o in objs: o.hide_render = flag


# ---------------- 1. the enclosure (a cast-aluminium box, white powder coat; the page tints it) ----------------
# Seen tilted: the lacquered top, its rounded edge, the front wall below it, and the input / output jacks on the
# sides near the back (a 9-slice in CSS keeps the jacks and screws in the corner slices, so they never stretch).
def enclosure():
    sc = reset()
    W, H, D = 70.0, 90.0, 22.0
    paint = finish('lacquer')
    body = rounded_slab('body', W, H, D, r_corner=5.4, r_edge=3.3)
    body.data.materials.append(paint)
    steel = material('steel', (0.82, 0.83, 0.85), rough=0.22, metal=1.0)
    nickel = material('nickel', (0.7, 0.71, 0.73), rough=0.28, metal=1.0)
    dark = material('slot', (0.02, 0.02, 0.02), rough=0.6)
    parts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * (W / 2 - 4.3), sy * (H / 2 - 4.3)
            # a countersunk Phillips head sitting in a small cast recess
            rec = cylinder('recess', 2.35, 0.5, 0.02, loc=(x, y), mat=material('rec', (0.55, 0.55, 0.55), rough=0.5))
            head = cylinder('screw', 1.75, 0.9, 0.55, r_top=1.55, loc=(x, y), mat=steel); bevel(head, 0.35, 4)
            s1 = link(bpy.data.objects.new('slot', bpy.data.meshes.new('slot')))
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
            for v in bm.verts: v.co = Vector((v.co.x * 2.4 + x, v.co.y * 0.42 + y, v.co.z * 0.5 + 0.45))
            bmesh.ops.create_cube(bm, size=1.0)
            for v in bm.verts[8:]: v.co = Vector((v.co.x * 0.42 + x, v.co.y * 2.4 + y, v.co.z * 0.5 + 0.45))
            bm.to_mesh(s1.data); bm.free(); s1.data.materials.append(dark)
            parts += [rec, head, s1]
    # 1/4" jacks: a washer and a hex nut on each side wall, 17 mm from the back
    for side in (-1, 1):
        at = (side * W / 2, H / 2 - 17, -D / 2)
        wa = along_x(cylinder('jwasher', 6.0, 0.5, 0.5, verts=96, mat=nickel), side, at); bevel(wa, 0.15, 2)
        nut = along_x(cylinder('jnut', 6.2, 2.0, 2.5, verts=6, mat=nickel), side, at); bevel(nut, 0.4, 3, 30)
        nut.rotation_euler.z = math.radians(30)
        barrel = along_x(cylinder('jbarrel', 4.4, 0.6, 3.0, verts=96, mat=nickel), side, at)
        hole = along_x(cylinder('jhole', 3.1, 0.1, 3.05, verts=64, mat=dark), side, at)
        parts += [wa, nut, barrel, hole]
    lights(top=False); sheen(W, H)
    # frame: the body plus the jacks, centred on the body's middle
    camera(sc, W + 12, H + 12, target=(0, 0, -D / 2))
    # pass A: the body alone - its light becomes the tint overlay, its outline the paint mask
    hide(parts, True)
    for f in FINISHES:
        body.data.materials[0] = finish(f); render(sc, os.path.join(OUT, f'enc_body_{f}.png'))
    body.data.materials[0] = paint
    # pass B: only the screws and jacks (the body holds out), drawn in their own colours
    hide(parts, False)
    body.data.materials[0] = holdout(); render(sc, os.path.join(OUT, 'enc_parts.png'))
    # a plain look at the whole thing, for checking
    body.data.materials[0] = paint; render(sc, os.path.join(OUT, 'enc_preview.png'))
    print('GEOM', W, H, D, math.degrees(TILT))


# ---------------- 2. a pedal knob (black, knurled skirt, flat top), from the same angle, with its floor shadow ------
KNOBS = {  # name: (colour, roughness, metallic, clear coat)
    'black': ((0.025, 0.025, 0.028), 0.38, 0.0, 0.25),
    'cream': ((0.62, 0.55, 0.42), 0.4, 0.0, 0.4),
    'chrome': ((0.85, 0.86, 0.88), 0.14, 1.0, 0.0),
    'red': ((0.32, 0.012, 0.012), 0.3, 0.0, 0.8),
    'gold': ((0.83, 0.6, 0.25), 0.22, 1.0, 0.0),
}


def knob(name='black'):
    sc = reset()
    col, rough, metal, coat = KNOBS[name]
    black = material('knob', col, rough=rough, metal=metal, coat=coat)
    top_m = material('top', tuple(c * 1.1 for c in col), rough=max(0.1, rough - 0.12), metal=metal, coat=coat and 0.6, bump=0.05, bump_scale=6)
    skirt = cylinder('skirt', 9.5, 2.0, 2.0, r_top=9.2, verts=180, mat=black); bevel(skirt, 0.5, 4)
    body = cylinder('body', 8.0, 9.0, 11.0, r_top=6.9, verts=240, mat=black)
    knurl(body, 6.9, 40, 0.38); bevel(body, 0.6, 5)
    cap = cylinder('cap', 6.2, 0.6, 11.4, r_top=6.0, verts=180, mat=top_m); bevel(cap, 0.3, 3)
    floor(0)
    lights(0.35)
    # the image centre is the middle of the top face: the page turns its pointer around that point
    camera(sc, 40.0, 40.0, px_per_mm=8, target=(0, 0, 11.4))
    render(sc, os.path.join(OUT, f'knob_{name}.png'))


def knobs():
    for k in KNOBS: knob(k)


# ---------------- 3. a footswitch (washer, hex nut, chrome button), same angle, floor shadow ----------------
def footswitch():
    sc = reset()
    chrome = material('chrome', (0.9, 0.9, 0.92), rough=0.12, metal=1.0)
    brushed = material('brushed', (0.5, 0.51, 0.53), rough=0.38, metal=1.0, aniso=0.6)
    nut = cylinder('nut', 9.2, 2.2, 2.2, verts=6, mat=brushed); nut.rotation_euler.z = math.radians(30); bevel(nut, 0.45, 3, 30)
    washer = cylinder('washer', 9.7, 0.6, 0.6, verts=120, mat=brushed); bevel(washer, 0.2, 2)
    stem = cylinder('stem', 6.1, 6.0, 7.5, verts=120, mat=chrome)
    btn = cylinder('button', 6.6, 3.0, 10.2, r_top=6.1, verts=160, mat=chrome); bevel(btn, 1.3, 8, 25)
    floor(0)
    lights(0.35)
    camera(sc, 34.0, 34.0, px_per_mm=8, target=(0, 0, 4.0))
    render(sc, os.path.join(OUT, 'footswitch.png'))


# ---------------- 4. the amp head: a tolex-covered frame around the front, metal corner caps, piping ----------------
# Seen straight from the front (the head stands on the floor, the camera faces it). The front opening is where the
# page puts its grille cloth and control panel; the frame throws a little shadow into it. The tolex here is smooth
# white: the page tints it and lays its own seamless grain (levant / tweed) under the light, so the long edges can
# stretch without smearing the grain. Corner caps and piping come in three trims (chrome, brass, black).
AMP_W, AMP_H, AMP_D, AMP_B = 240.0, 150.0, 26.0, 14.0  # mm: width, height, depth, width of the frame around the front
AMP_TRIMS = {  # caps, piping
    'chrome': (((0.8, 0.81, 0.83), 0.2, 1.0), ((0.78, 0.76, 0.7), 0.35, 0.0)),
    'brass': (((0.8, 0.58, 0.26), 0.2, 1.0), ((0.82, 0.62, 0.3), 0.25, 1.0)),
    'black': (((0.03, 0.03, 0.035), 0.45, 0.0), ((0.62, 0.63, 0.66), 0.3, 1.0)),
}


def boolean(ob, other, op):
    m = ob.modifiers.new('bool', 'BOOLEAN'); m.object = other; m.operation = op; m.solver = 'EXACT'
    other.hide_render = True
    return m


def amphead():
    sc = reset()
    W, H, D, B = AMP_W, AMP_H, AMP_D, AMP_B
    tolex = material('tolex', (0.78, 0.78, 0.78), rough=0.5, coat=0.15)
    frame = rounded_slab('frame', W, H, D, r_corner=7.0, r_edge=4.0)
    frame.modifiers.remove(frame.modifiers['round'])
    cut = rounded_slab('opening', W - 2 * B, H - 2 * B, D * 3, r_corner=3.0, r_edge=0.01); cut.location.z = D
    boolean(frame, cut, 'DIFFERENCE')
    bv = bevel(frame, 3.2, 8, 50)
    frame.data.materials.append(tolex)
    # the front baffle, 4 mm behind the frame: it only catches the frame's shadow
    baffle = floor(-4.0)
    # piping: a round bead along the inside of the opening, where the cloth meets the tolex
    cu = bpy.data.curves.new('piping', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1.15; cu.bevel_resolution = 6
    iw, ih, r = W / 2 - B + 0.4, H / 2 - B + 0.4, 3.0
    pts = []
    for cx, cy, a0 in ((iw - r, ih - r, 0), (-iw + r, ih - r, 90), (-iw + r, -ih + r, 180), (iw - r, -ih + r, 270)):
        for k in range(7):
            a = math.radians(a0 + k * 15); pts.append((cx + r * math.cos(a), cy + r * math.sin(a), -2.6))
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts): p.co = (*c, 1)
    sp.use_cyclic_u = True
    piping = link(bpy.data.objects.new('piping', cu))
    # corner caps: a slightly bigger shell of the head, cut to a quarter circle at each corner, one rivet each
    caps = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            shell = rounded_slab(f'shell{sx}{sy}', W + 2.4, H + 2.4, D + 1.2, r_corner=8.2, r_edge=5.0); shell.location.z = 1.2
            disc = cylinder(f'disc{sx}{sy}', 18.0, 80, 40, loc=(sx * W / 2, sy * H / 2))
            boolean(shell, disc, 'INTERSECT'); bevel(shell, 0.7, 4, 50)
            rv = cylinder(f'rivet{sx}{sy}', 1.7, 1.0, 1.9, r_top=1.2, loc=(sx * (W / 2 - 6.5), sy * (H / 2 - 6.5))); bevel(rv, 0.5, 4, 20)
            caps += [shell, rv]
    lights(1.3); sheen(W, H)
    camera(sc, W + 8, H + 8, px_per_mm=6, target=(0, 0, 0), tilt=0.0)
    trim = list(caps) + [piping]
    # pass A: the frame alone (its light, its outline)
    hide(trim, True); baffle.hide_render = True
    render(sc, os.path.join(OUT, 'amp_frame.png'))
    # pass S: only the shadow the frame throws on the baffle (the frame holds out)
    baffle.hide_render = False; frame.data.materials[0] = holdout()
    render(sc, os.path.join(OUT, 'amp_shadow.png'))
    # pass C: the trims (frame holds out, no baffle)
    baffle.hide_render = True; hide(trim, False)
    # polished metal mirrors the softbox: at the tolex's strength the caps would come out plain white
    for n in bpy.data.materials['sheen'].node_tree.nodes:
        if n.type == 'MATH': n.inputs[1].default_value = 0.55
    bpy.data.objects['top'].visible_glossy = False  # seen from the front, a flat cap mirrors the top light straight into the lens
    for name, (cap_m, pipe_m) in AMP_TRIMS.items():
        cm = material('cap_' + name, cap_m[0], rough=cap_m[1], metal=cap_m[2], coat=0.0 if cap_m[2] else 0.3)
        pm = material('pipe_' + name, pipe_m[0], rough=pipe_m[1], metal=pipe_m[2])
        for o in caps:
            o.data.materials.clear(); o.data.materials.append(cm)
        piping.data.materials.clear(); piping.data.materials.append(pm)
        render(sc, os.path.join(OUT, f'amp_trim_{name}.png'))
    frame.data.materials[0] = tolex; baffle.hide_render = False
    render(sc, os.path.join(OUT, 'amp_preview.png'))
    print('AMP', W, H, D, B)


# ---------------- 5. a guitar speaker, seen straight into the cone (the cab panel puts it behind the mic markers) ----
# Units here are the page's speaker units: cone edge r = 122 (the mic positions are in cone radii), frame r = 152.5
# (1.25 x the cone, as rs / rc of the cabs in cabsim.js). Vitrium's own design: a stamped steel frame, a gasket, a
# cloth surround with rolls, a dark paper cone with a few ribs and a felt dust cap.
# Rendered brighter than the pedals: GEAR_LIGHT=0.26 blender ... -P tools/gear3d/gear.py -- speaker
def revolve(name, prof, segs=256, mat=None):
    """A surface of revolution around Z from a profile [(r, z), ...] (inside to outside)."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    rings = []
    for k in range(segs):
        a = 2 * math.pi * k / segs; ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r * ca, r * sa, z)) for r, z in prof])
    for k in range(segs):
        r0, r1 = rings[k], rings[(k + 1) % segs]
        for j in range(len(prof) - 1): bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
    bm.normal_update(); bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if mat: ob.data.materials.append(mat)
    for f in ob.data.polygons: f.use_smooth = True
    return ob


def paper(name, col, rough, scale, strength, radial=False):
    """Paper / felt: a fine noise bump; radial adds the long fibres of a pressed cone."""
    m = material(name, col, rough=rough)
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 8
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    h = n.outputs['Fac']
    if radial:  # stretch the noise along the radius: fibres
        mp = nt.nodes.new('ShaderNodeMapping'); nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        ang = nt.nodes.new('ShaderNodeMath'); ang.operation = 'ARCTAN2'
        nt.links.new(sep.outputs['Y'], ang.inputs[0]); nt.links.new(sep.outputs['X'], ang.inputs[1])
        n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 1.0; n2.inputs['Detail'].default_value = 6
        cmb = nt.nodes.new('ShaderNodeCombineXYZ')
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 140
        nt.links.new(ang.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], cmb.inputs['X'])
        rlen = nt.nodes.new('ShaderNodeVectorMath'); rlen.operation = 'LENGTH'; nt.links.new(tc.outputs['Object'], rlen.inputs[0])
        sm = nt.nodes.new('ShaderNodeMath'); sm.operation = 'MULTIPLY'; sm.inputs[1].default_value = 0.02
        nt.links.new(rlen.outputs['Value'], sm.inputs[0]); nt.links.new(sm.outputs[0], cmb.inputs['Y'])
        nt.links.new(cmb.outputs['Vector'], n2.inputs['Vector'])
        mix = nt.nodes.new('ShaderNodeMath'); mix.operation = 'ADD'
        nt.links.new(n.outputs['Fac'], mix.inputs[0]); nt.links.new(n2.outputs['Fac'], mix.inputs[1])
        h = mix.outputs[0]
    b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = 0.4
    nt.links.new(h, b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def speaker():
    sc = reset()
    sc.cycles.samples = 160
    steel = material('frame', (0.05, 0.05, 0.055), rough=0.42, metal=0.7, bump=0.08, bump_scale=0.9)
    gasket = paper('gasket', (0.025, 0.025, 0.025), 0.92, 1.2, 0.25)
    cloth = paper('cloth', (0.05, 0.05, 0.052), 0.62, 2.5, 0.35)
    cone = paper('cone', (0.085, 0.08, 0.072), 0.78, 0.9, 0.7, radial=True)
    felt = paper('felt', (0.11, 0.11, 0.115), 0.98, 3.0, 0.9)
    bolt = material('bolt', (0.5, 0.5, 0.53), rough=0.5, metal=1.0)
    # the frame: a flat flange with a raised lip at its inner edge, 8 holes; a gasket ring on top
    revolve('flange', [(134, 1.0), (136, 4.5), (139, 5.0), (142, 3.2), (152.5, 3.0), (152.5, 0.0)], mat=steel)
    revolve('gasket', [(140.5, 5.2), (141, 6.4), (150, 6.4), (150.5, 5.2)], mat=gasket)
    for k in range(8):
        a = math.radians(22.5 + 45 * k); x, y = 146 * math.cos(a), 146 * math.sin(a)
        if k % 2 == 0:  # a bolt head with a washer in every other hole
            w = cylinder(f'washer{k}', 6.2, 0.8, 7.2, verts=48, mat=bolt, loc=(x, y)); bevel(w, 0.3, 2)
            h = cylinder(f'bolt{k}', 4.6, 2.6, 9.8, r_top=4.3, verts=6, mat=bolt, loc=(x, y)); bevel(h, 0.5, 3, 60)
        else:  # an empty hole: a dark disc into the gasket
            cylinder(f'hole{k}', 3.4, 0.6, 6.6, verts=32, mat=material(f'hole{k}', (0.004, 0.004, 0.004), rough=1.0), loc=(x, y))
    # the surround: cloth with a big roll and two small ones, from the cone edge to the frame lip
    prof = []
    for i in range(61):
        t = i / 60; r = 122 + t * 13
        z = 4.2 * math.sin(math.pi * min(1, t * 1.7)) if t < 0.59 else 1.4 * abs(math.sin(math.pi * (t - 0.59) / 0.205))
        prof.append((r, -1.2 + z))
    revolve('surround', prof, mat=cloth)
    # the cone: deeper toward the middle, three ribs near the edge
    prof = []
    for i in range(121):
        r = 36 + 86 * i / 120
        z = -34 * (1 - (r - 36) / 86) ** 1.15 - 1.2
        for rr in (100, 107, 114): z += 1.8 * math.exp(-((r - rr) / 1.8) ** 2)
        prof.append((r, z))
    revolve('cone', prof, mat=cone)
    # the dust cap: a felt dome
    prof = [(36 * math.sin(math.pi / 2 * i / 24), -35.2 + 11.5 * math.cos(math.pi / 2 * i / 24)) for i in range(25)]
    revolve('cap', prof, mat=felt)
    revolve('capedge', [(35.2, -35.6), (36.8, -34.4), (37.6, -35.4)], mat=felt)
    lights(1.0)
    camera(sc, 400.0, 400.0, px_per_mm=1.6, target=(0, 0, 0), tilt=0)
    render(sc, os.path.join(OUT, 'speaker.png'))


what = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['enclosure', 'knobs', 'footswitch']
for w in what: globals()[w]()
