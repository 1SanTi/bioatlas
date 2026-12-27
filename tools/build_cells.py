"""Run Blender 3.6 or newer in background mode with --python tools/build_cells.py.
References: 7th grade biology, volume 1, fig. 1-12 p.21 / fig. 1-13 p.26.
Coordinates below are Y up with the camera toward +Z. No source textures.
"""
from math import cos, sin, pi, sqrt
from pathlib import Path

from mathutils import Vector as V
import bpy
import bmesh

ROOT = Path(__file__).resolve().parents[1] / 'assets' / 'models'
TAU = 2*pi
palette = {
    'membrane':'ED956C', 'membraneCut':'FFC792', 'cytosol':'E9A158',
    'matrix':'E9B477', 'granules':'C47941',
    'reticulum':'829FBA', 'ribosomes':'414A75', 'golgi':'C67575', 'vesicles':'EA9491', 'nucleus':'774494',
    'nuclearCut':'B580C7', 'nucleolus':'54225E', 'pores':'D9ADDE',
    'mitochondria':'AC313B', 'cristae':'FFAA6E', 'mitoCut':'ED5858',
    'wall':'52854C', 'wallCut':'A5C960', 'plasma':'EDE49C',
    'stroma':'66A345', 'grana':'B4DC5A', 'plastid':'167349',
    'vacuole':'68B6DF', 'vacuoleRim':'B7E6F7'
}
def grid(name, n, m, point, close=True, smooth=True):
    vertices, faces = geometry.setdefault(name, ([], []))
    start = len(vertices)
    cols = n if close else n+1
    for j in range(m+1):
        for i in range(cols):
            x,y,z = point(i/n,j/m)
            vertices.append((x,-z,y))
            if j and i < n:
                a = start+(j-1)*cols+i
                b = start+(j-1)*cols+(i+1)%cols
                faces.append(((a,b,b+cols,a+cols),smooth))

def shell(name, p, scale, res=24, end=pi, warp=None):
    def point(u,v):
        a,t = u*TAU,v*end
        d = V((cos(a)*sin(t),cos(t),sin(a)*sin(t)))
        if warp: d = warp(d)
        return V(p)+V(tuple(a*b for a,b in zip(scale,d)))
    grid(name,res,max(4,int(res*end/TAU)),point)

def tube(name, points, r, loop=False, segments=6):
    path = list(map(V,points))
    rings = []
    for i,p in enumerate(path):
        tangent = (path[(i+1)%len(path)]-path[i-1]).normalized() if loop or 0<i<len(path)-1 else (path[-1]-path[-2] if i else path[1]-path[0]).normalized()
        a = tangent.cross(V((0,1,0))).normalized()*r
        b = tangent.cross(a)
        rings.append((p,a,b))
    def point(u,v):
        p,a,b = rings[round(v*(len(rings) if loop else len(rings)-1))%len(rings)]
        return p+a*cos(TAU*u)+b*sin(TAU*u)
    grid(name,segments,len(path) if loop else len(path)-1,point)

def nucleus(p,r,angle):
    def vec(a,t):
        return V((sin(a)*sin(t),cos(t),cos(a)*sin(t)))
    gap, base = 1.06,pi*.52
    l,h = angle-gap,angle+gap
    grid('nucleus',48,20,lambda u,v:p+vec(h+(TAU-2*gap)*u,pi*v)*r,False)
    grid('nucleus',24,10,lambda u,v:p+vec(l+2*gap*u,base+(pi-base)*v)*r,False)
    for a in [l,h]:
        grid('nuclearCut',13,4,lambda u,v:p+vec(a,base*u)*v*r,False,False)
    grid('nuclearCut',24,4,lambda u,v:p+vec(l+2*gap*u,base)*v*r,False)
    shell('nucleolus',p,(.44*r,)*3,24)
    for i in range(21):
        a = h+(TAU-gap*2)*((i*.618)%1)
        t = .5+(i%4)*.32
        shell('pores',p+vec(a,t)*r,(.019,)*3,8)

def organelle(x,z,angle,green=False):
    r = .34 if green else .226
    w = .155 if green else .104
    def local(s,t,y):
        t += .205*(1-s*s)
        return V((x+r*s*cos(angle)-w*t*sin(angle),y,z+r*s*sin(angle)+w*t*cos(angle)))
    grid('plastid' if green else 'mitochondria',24,10,lambda u,v:local(cos(TAU*u)*sin(pi*v*.5),sin(TAU*u)*sin(pi*v*.5),.10-w*cos(pi*v*.5)))
    grid('stroma' if green else 'mitoCut',24,4,lambda u,v:local(.89*v*cos(TAU*u),.89*v*sin(TAU*u),.098+v*.003))
    tube('plastid' if green else 'mitochondria',[local(.94*cos(i*TAU/36),.94*sin(i*TAU/36),.10) for i in range(36)],.013,True)
    if green:
        for i in range(-1,2):
            for j in range(4):
                shell('grana' if j%2 else 'plastid',local(.50*i,0,.105+.023*j),(.061,.019,.061),12)
    else:
        tube('cristae',[local(-.73+1.46*i/44,.62*sin(i*pi*9/44),.107) for i in range(45)],.010)

def membranes():
    # Rough ER sheets along the nuclear envelope and ribosomes on their surface.
    for j in range(4):
        def arc(t):
            a = -.67+1.91*t
            r = .495+j*.078+.02*sin(11*t+j)
            return V((-.50+r*cos(a),.095+.022*sin(8*t+j),-.36+r*sin(a)))
        tube('reticulum',[arc(i/32) for i in range(33)],.033,segments=8)
        for i in range(9):
            shell('ribosomes',arc((i+.5)/9)+V((0,.034,0)),(.017,)*3,8)
    # Flattened cisternae with small detached transport vesicles.
    for j in range(5):
        def curve(v):
            return V((v.x,v.y,v.z+.52*v.x*v.x))
        shell('golgi',(.39,.08+j*.02,.29+j*.072),(.325-.021*j,.042,.048),24,warp=curve)
    for x,z,r in [(.08,.58,.054),(.18,.69,.032),(.69,.61,.046),(.74,.52,.032)]:
        shell('vesicles',(x,.10,z),(r,)*3,12)

def particles(plant):
    # Use deterministic spacing, keeping the cutaway and organelles readable.
    for i in range(160):
        r = 1.17*sqrt((i+.5)/160)
        a = i*2.39996
        x,z = r*cos(a),r*sin(a)
        if plant:
            if ((x+.3)/.85)**2+(z/.58)**2<1 or (x-.47)**2+(z+.5)**2<.22: continue
            y = .035-.065*r
        else:
            if (x+.5)**2+(z+.36)**2<.25: continue
            y = .034*(1-(r/1.3)**2)+.028*sin(5*a+.3)*r
        rr=.009+.006*(i%4)/3
        shell('granules',(x,y,z),(rr,)*3,8)

def animal():
    def rim(u):
        a = TAU*u
        r = 1.3+.029*sin(a*5)+.033*sin(a*3)
        return V((r*1.05*cos(a),.036*sin(5*a+.3),r*sin(a)))
    grid('membrane',72,18,lambda u,v:rim(u)*sin(v*pi*.5)-V((0,1.01*cos(v*pi*.5),0)))
    grid('matrix',72,15,lambda u,v:rim(u)*v+V((0,.03*(1-v*v),0)))
    tube('membraneCut',[rim(i/72) for i in range(72)],.026,True,8)
    nucleus(V((-.50,.16,-.36)),.47,.55)
    membranes()
    particles(False)
    for x,z,a in [(-.93,.42,1.1),(.05,.96,.1),(.94,.36,1.95),(.66,-.54,.97),(.10,-.93,-.23)]:
        organelle(x,z,a)

def plant():
    # Curved hexagonal perimeter and thicker cell junctions.
    def contour(u):
        a = TAU*u
        r = 1.31+.083*cos(6*a)+.022*cos(12*a)
        return V((1.10*cos(a)*r,0,sin(a)*r))
    def band(name, r0, r1, h0, h1):
        grid(name,96,2,lambda u,v:contour(u)*(r0+(r1-r0)*v)+V((0,h0+(h1-h0)*v,0)))
    band('wall',1.04,1.04,-.70,.02)
    band('wallCut',1.04,.962,.02,.02)
    band('wall',.962,.962,.02,-.05)
    band('plasma',.962,.932,-.05,-.05)
    band('matrix',.932,0,-.05,.035)
    band('wall',1.04,0,-.7,-.7)
    tube('plasma',[contour(i/96)*.95+V((0,-.015,0)) for i in range(96)],.027,True)
    for i in range(6):
        p = contour(i/6)
        shell('wall',p*1.013+V((0,-.34,0)),(.08,.36,.075),16)
    nucleus(V((.47,.14,-.50)),.415,-.33)
    particles(True)
    def kidney(v):
        return V((v.x,v.y*(1-.28*v.x),v.z-.46*v.x*v.x+.39*v.x))
    shell('vacuole',(-.30,.045,.035),(.75,.39,.52),48,warp=kidney)
    for x,z,a in [(-.96,.30,1.1),(-.12,.82,.05),(.86,.24,1.3),(-.57,-.82,-.65)]:
        organelle(x,z,a)
    organelle(.49,.72,-.38,True)
    organelle(-.99,-.39,1.28,True)
    organelle(-.63,.71,.75,True)

def export(id):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name,(verts,faces) in geometry.items():
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(verts,[],[f[0] for f in faces])
        for poly,(_,smooth) in zip(mesh.polygons,faces): poly.use_smooth=smooth
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-5)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(mesh); bm.free(); mesh.update()
        mat=bpy.data.materials.new(name)
        mat.diffuse_color = [pow(c/255,2.2) for c in bytes.fromhex(palette[name])]+[1]
        mat.roughness=.44 if name=='vacuole' else .61
        mesh.materials.append(mat)
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
    bpy.ops.export_scene.gltf(filepath=str(ROOT/(id+'.glb')),export_format='GLB',export_yup=True,export_texcoords=False)

for id,build in [('animal-cell',animal),('plant-cell',plant)]:
    geometry={}
    build()
    export(id)
