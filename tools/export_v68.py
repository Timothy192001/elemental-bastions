"""Export the Forge Actions from an already dressed and baked copy. No renders."""
import bpy, os, sys
out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
scene = bpy.context.scene
scene.render.fps = 30
scene.render.fps_base = 1
arms = [o for o in scene.objects if o.type == 'ARMATURE' and 'pelvis' in o.data.bones]
assert len(arms) == 1, 'Expected one V68 armature'
arm = arms[0]
actions = [a for a in bpy.data.actions if a.name.startswith('Bend_') and a.name.endswith('_v01')]
assert len(actions) >= 12, 'Bake the V68 library first'
# Work only in this temporary Blender process. No source .blend is saved.
for ob in scene.objects:
    if ob.animation_data:
        ob.animation_data_clear()
for a in list(bpy.data.actions):
    if a not in actions:
        bpy.data.actions.remove(a)
anim = arm.animation_data_create()
for action in actions:
    track = anim.nla_tracks.new()
    track.name = action.name
    track.strips.new(action.name, 1, action)
    track.mute = True
bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects:
    if o == arm or (o.type == 'MESH' and not o.hide_render and o.find_armature() == arm):
        o.hide_set(False)
        o.select_set(True)
bpy.context.view_layer.objects.active = arm
assert len(bpy.context.selected_objects) > 1, 'Missing skinned body'
print('Exporting', [o.name for o in bpy.context.selected_objects])
# Cap packed game textures without modifying the source file.
for image in bpy.data.images:
    if image.source == "FILE" and max(image.size) > 1024:
        ratio = 1024 / max(image.size)
        image.scale(*(max(1, round(x * ratio)) for x in image.size))
        image.pack()
result = bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True,
    export_animations=True, export_anim_single_armature=True, export_animation_mode='ACTIONS', export_frame_range=False,
    export_force_sampling=True, export_frame_step=1, export_anim_slide_to_zero=True,
    export_skins=True, export_yup=True)
assert 'FINISHED' in result
