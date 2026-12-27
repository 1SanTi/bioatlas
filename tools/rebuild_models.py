"""Blender --background --python tools/rebuild_models.py -- <model_meshes output>.
Rebuild the non-cell illustrations into smooth, welded static material batches.
"""
from pathlib import Path
import json
import sys
import bpy
import bmesh

root = Path(__file__).resolve().parents[1] / 'assets' / 'models'
for source in sorted(Path(sys.argv[-1]).glob('*.json')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for i, group in enumerate(json.loads(source.read_text())):
        name = f'{source.stem}-{i:02d}'
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(group['verts'], [], group['faces'])
        mesh.validate()
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for edge in bm.edges:
            if edge.is_manifold and edge.calc_face_angle() > 1.1:
                edge.smooth = False
        bm.to_mesh(mesh)
        bm.free()
        for poly in mesh.polygons:
            poly.use_smooth = True
        mesh.update()
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = group['color']
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = group['color']
        shader.inputs['Alpha'].default_value = group['color'][3]
        shader.inputs['Roughness'].default_value = .55
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        if len(mesh.polygons)>4500:
            # Dense repetitions such as palisade cells need less geometry on screen.
            mod = obj.modifiers.new('Simplify repeated parts', 'DECIMATE')
            mod.ratio = max(.38, 4200/len(mesh.polygons))
    bpy.ops.export_scene.gltf(filepath=str(root/(source.stem+'.glb')), export_format='GLB',
                              export_yup=True, export_apply=True, export_texcoords=False)
