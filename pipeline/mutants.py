"""Rebuild the toy weapons with blender -b -P pipeline/mutants.py."""
import sys
import bpy
import bmesh
from math import sin, cos, pi
from mathutils import Matrix, Vector
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'assets' / 'models'
ink, ivory, gold, red = '251932', 'fff3cc', 'ffbd20', 'ee3846'
cyan, pink, steel = '4efafa', 'ff418e', '555475'


def linear(c):
    return [((int(c[i:i+2],16)/255 + .055)/1.055)**2.4 for i in (0,2,4)] + [1]


# Model in Blender coordinates, looking down -Y. One color attribute per
# mesh keeps the many toy details in a single draw call per moving part.
def part(name, pivot=(0,0,0)):
    global bm, colors, obj
    bm = bmesh.new()
    colors = bm.verts.layers.float_color.new('Col')
    obj = bpy.data.objects.new(name, bpy.data.meshes.new(name))
    bpy.context.scene.collection.objects.link(obj)
    obj.location = pivot
    objects.append(obj)


def finish():
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def paint(result, color):
    rgba = linear(color)
    for v in result['verts']:
        v.co -= obj.location
        v[colors] = rgba
        for f in v.link_faces:
            f.smooth = True


def ball(c, pos, scale, tilt=0):
    if isinstance(scale, (float,int)):
        scale = (scale,)*3
    transform = Matrix.Translation(pos) @ Matrix.Rotation(tilt,4,'Y') @ Matrix.Diagonal((*scale,1))
    paint(bmesh.ops.create_uvsphere(bm,u_segments=12,v_segments=8,radius=1,matrix=transform), c)


def rod(c,a,b,r,end=None):
    v = Vector(b)-Vector(a)
    mat = Matrix.Translation(Vector(a)+v/2) @ v.to_track_quat('Z','Y').to_matrix().to_4x4()
    paint(bmesh.ops.create_cone(bm,cap_ends=True,segments=12,radius1=r,
          radius2=r if end is None else end,depth=v.length,matrix=mat), c)


def eye(x,y,z,r,tilt=0):
    for c,dy,dx,dz,w,h in [(ink,0,0,0,1.25,1.32),(gold,-.35,0,0,1,1),
                            (ink,-.75,0,0,.49,.79),(ivory,-1.09,-.18,.36,.19,.23)]:
        ball(c,(x+dx*r,y+dy*r,z+dz*r),(w*r,.39*w*r,h*r),tilt)


def jaw(y,z,w):
    ball(ink,(0,y,z),(w,.14,w*.49))
    ball(red,(0,y-.12,z-w*.17),(w*.48,.05,w*.22))
    for i in (-2,-1,0,1,2):
        x = i*w*.32
        h = z + w*(.39-.03*i*i)
        rod(ivory,(x,y-.128,h),(x*.95,y-.16,h-w*(.55 if abs(i)==2 else .3)),w*.15,0)


def skitter():
    part('Skitter')
    ball('bb2447',(0,.17,.48),(.47,.59,.4))
    ball('ff5b32',(0,-.22,.58),(.61,.5,.5))
    jaw(-.63,.43,.39)
    for s in (-1,1):
        eye(.26*s,-.65,.71,.166,.35*s)
        for k in range(3):
            y = k*.33-.41
            rod(ink,(s*.32,y,.43),(s*.68,y,.53),.11,.07)
            rod(red,(s*.68,y,.53),(s*.78,y-.14,0),.13,.018)
        rod(ivory,(s*.43,-.12,.8),(s*.81,.38,1.15),.14,0)
    for k in range(4):
        rod(gold,(0,k*.26-.29,.85-.05*k),(0,k*.26+.02,1.3-.08*k),.14,0)
    finish()


def spitter():
    part('Spitter')
    ball('882bc1',(0,0,0),(.57,.51,.56))
    eye(0,-.435,.11,.29)
    jaw(-.405,-.23,.25)
    for s in (-1,1):
        rod('c064ff',(.32*s,0,.32),(.57*s,.15,.8),.19,.015)
        for k in range(3):
            ball('a4ff42',(s*(.22+.12*k),-.22,-.32+.094*k),.1)
    finish()
    for s,name in [(-1,'WingL'),(1,'WingR')]:
        part(name,(.43*s,0,.08))
        for i in range(3):
            ball('551b86',((.67+i*.19)*s,.05,.05+i*.13),(.23,.095,.34-i*.034),.54*s)
        rod(ink,(.4*s,0,.04),(1.2*s,0,.55),.108,.04)
        rod('eb69ff',(1.2*s,0,.55),(1.33*s,0,.04),.08,0)
        finish()


def brute(king=False):
    skin,armor,rim = ('b52854','46203c',gold) if king else ('228dbc','243d68',cyan)
    part('King' if king else 'Brute')
    ball(armor,(0,0,.93),(.8,.57,.72))
    ball(skin,(0,-.34,1.3),(.69,.58,.64))
    jaw(-.8,1.08,.44)
    for s in (-1,1):
        ball(armor,(s*.37,0,.33),(.33,.38,.35))
        ball(ink,(s*.37,-.13,.19),(.35,.47,.21))
        ball(armor,(s*.77,.02,1.12),(.45,.5,.5))
        ball(skin,(s*.94,-.24,.67),(.39,.43,.5))
        ball(rim,(s*.96,-.3,.52),(.42,.44,.17))
        ball(ink,(s*.99,-.43,.34),(.4,.42,.34))
        for k in range(3):
            ball(armor,(s*(.78+k*.2),-.74,.36),(.123,.14,.18))
            rod(rim,(s*(.6+k*.17),0,1.42),(s*(.66+k*.28),.04,1.87-.09*k),.12,0)
        eye(s*.26,-.86,1.42,.156,.32*s)
        ball(ink,(s*.26,-.89,1.57),(.27,.105,.08),-.32*s)
        rod(ivory,(s*.43,-.31,1.59),(s*.82,-.26,1.82),.21,.12)
        rod(ivory,(s*.82,-.26,1.82),(s*.98,-.38,2.19),.124,0)
    if king:
        rod(gold,(0,-.32,1.81),(0,-.32,2.06),.46,.51)
        for k in range(8):
            x,y = .4*sin(k*pi/4),.4*cos(k*pi/4)
            rod(gold,(x,y-.32,2),(1.35*x,1.35*y-.32,2.48),.17,0)
            ball(red,(x*1.24,y*1.24-.32,1.96),.09)
    finish()


def blaster(kind):
    part(kind)
    c = dict(scatter='ff711c',arc=cyan,nova=pink)[kind]
    ball(ink,(0,-.23,.06),(.17,.39,.18))
    ball(c,(0,-.22,.09),(.175,.28,.16))
    if kind=='scatter':
        for x,z in [(-.125,.04),(.125,.04),(0,.22)]:
            rod(steel,(x,-.3,z),(x,-.82,z),.107)
            rod(ink,(x,-.69,z),(x,-.87,z),.115)
            rod(gold,(x,-.86,z),(x,-.88,z),.08)
    if kind=='arc':
        rod(steel,(0,-.25,.1),(0,-.94,.1),.115)
        for k in range(4):
            y = -.4-k*.14
            rod(c,(0,y,.1),(0,y-.078,.1),.19-.015*k)
        ball(ivory,(0,-.94,.1),.115)
    if kind=='nova':
        ball(ink,(0,-.57,.1),.31)
        ball(c,(0,-.67,.1),.26)
        for s in (-1,1):
            rod(steel,(s*.21,-.37,.1),(s*.29,-.92,.1),.125,.065)
            ball(gold,(s*.29,-.92,.1),.07)
    finish()


def build():
    global objects
    active = bpy.context.view_layer.objects.active
    selected = list(bpy.context.selected_objects)
    for ob in selected:
        ob.select_set(False)
    try:
        # Keep the original prototypes available without overwriting Tripo assets.
        if '--prototypes' in sys.argv:
            folder = OUT.parent / 'prototypes'
            models = [('skitter',skitter),('spitter',spitter),('brute',brute),('king',lambda:brute(True))]
        else:
            folder = OUT
            models = [(n,lambda n=n:blaster(n)) for n in ('scatter','arc','nova')]
        folder.mkdir(parents=True, exist_ok=True)
        for name,make in models:
            objects = []
            try:
                make()
                for ob in objects:
                    ob.select_set(True)
                bpy.ops.export_scene.gltf(filepath=str(folder/(name+'.glb')),use_selection=True,
                                          export_all_vertex_colors=True)
            finally:
                for ob in objects:
                    mesh = ob.data
                    bpy.data.objects.remove(ob,do_unlink=True)
                    bpy.data.meshes.remove(mesh)
    finally:
        for ob in selected:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = active


build()
