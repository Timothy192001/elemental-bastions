"""Append named, already weighted Fit garments from a matching V68 rig, without importing a second skeleton."""
import bpy, os, sys
from mathutils import Matrix

source, dest, *names = sys.argv[sys.argv.index('--') + 1:]
assert names and os.path.realpath(dest) not in (os.path.realpath(source), os.path.realpath(bpy.data.filepath))
assert not os.path.exists(dest), 'Choose a fresh output file'
scene = bpy.context.scene
arm, = [o for o in scene.objects if o.type == 'ARMATURE' and 'pelvis' in o.data.bones]
assert not any(name in scene.objects for name in names), 'Remove old garments in a working copy first'
with bpy.data.libraries.load(source, link=False) as (src, dst):
    missing = set(names) - set(src.objects)
    assert not missing, ('Missing Fit objects', missing, 'Available', src.objects)
    dst.objects = names
for obj in dst.objects:
    assert obj.type == 'MESH' and not obj.name.startswith('PROXY_')
    mod, = [m for m in obj.modifiers if m.type == 'ARMATURE']
    old = mod.object
    assert old and obj.parent in (None, old) and obj.parent_type == 'OBJECT'
    assert not obj.constraints and not obj.animation_data, 'Use a baked skinned garment'
    assert not any(m.type in {'SURFACE_DEFORM', 'MESH_DEFORM', 'CLOTH', 'SHRINKWRAP'} for m in obj.modifiers)
    groups = {g.index:g.name for g in obj.vertex_groups if g.name in old.data.bones}
    assert all(any(w.group in groups and w.weight > 0 for w in v.groups) for v in obj.data.vertices), 'Unweighted vertices'
    for name in groups.values():
        assert name in arm.data.bones, name
        delta = old.data.bones[name].matrix_local - arm.data.bones[name].matrix_local
        assert max(abs(x) for row in delta for x in row) < 1e-4, ('Bind mismatch', name)
    local = (obj.matrix_parent_inverse @ obj.matrix_basis if obj.parent else
             old.matrix_world.inverted() @ obj.matrix_world)
    scene.collection.objects.link(obj)
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.matrix_basis = local
    mod.object = arm
    obj.hide_viewport = obj.hide_render = False
    obj.hide_set(False)
    print('Attached', obj.name, 'to', arm.name)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(dest), copy=True)
