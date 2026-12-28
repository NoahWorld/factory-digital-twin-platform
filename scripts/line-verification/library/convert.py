"""Run only with Blender --background --offline-mode --factory-startup."""
import bpy, pathlib as p, json, base64, struct, os
root=p.Path(__file__).resolve().parent
os.chdir(root)
src=p.Path(os.environ['LINE_MODEL'])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(src))
def select(name):
    bpy.ops.object.select_all(action='DESELECT')
    top=bpy.data.objects[name]
    for item in [top,*top.children_recursive]: item.select_set(True)
    bpy.context.view_layer.objects.active=top
    top.location=(0,0,0)
    bpy.context.view_layer.update()
select('aoi')
bpy.ops.export_scene.fbx(filepath=str(root/'AOI.fbx'),use_selection=True,bake_anim=False,add_leaf_bones=False,embed_textures=True,path_mode='COPY')
select('transfer')
bpy.ops.wm.obj_export(filepath=str(root/'CV.obj'),export_selected_objects=True,export_materials=True)
stats={}
for srcfile,target in [('AOI.fbx','AOI-FBX.glb'),('CV.obj','CV-OBJ.glb')]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if srcfile.endswith('fbx'):
        bpy.ops.import_scene.fbx(filepath=str(root/srcfile),use_anim=False)
    else:
        bpy.ops.wm.obj_import(filepath=str(root/srcfile))
    count=sum(len(o.data.polygons) for o in bpy.data.objects if o.type=='MESH')
    assert count>100
    bpy.ops.export_scene.gltf(filepath=str(root/target),export_format='GLB',export_animations=False)
    b=(root/target).read_bytes()
    n,=struct.unpack_from('<I',b,12)
    a=json.loads(b[20:20+n])
    assert len(a['buffers'])==1 and len(a['meshes'])>2
    if srcfile.endswith('obj'):
        blob=b[28+n:28+n+a['buffers'][0]['byteLength']]
        a['buffers'][0]['uri']='data:application/octet-stream;base64,'+base64.b64encode(blob).decode()
        target=target[:-3]+'gltf'
        (root/target).write_text(json.dumps(a,ensure_ascii=False,separators=(',',':')))
    stats[srcfile]={'file':target,'polygons':count,'meshes':len(a['meshes']),'nodes':len(a['nodes']),'sourceBytes':(root/srcfile).stat().st_size,'convertedBytes':(root/target).stat().st_size}
(root/'conversion.json').write_text(json.dumps({'blender':bpy.app.version_string,'inputs':stats},indent=2))
