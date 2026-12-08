"""Open tubular monograms and stars woven into the original 12-spiral ornament.

Usage: python build_initial_ornaments.py OUTPUT [LETTERS]. Units are millimetres.
Requires numpy, scipy, shapely, scikit-image, trimesh and manifold3d.
"""
import argparse
from pathlib import Path

import manifold3d as mf
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.signal import find_peaks
from shapely.geometry import LineString,Point,Polygon
from shapely.ops import unary_union
from skimage.measure import marching_cubes
import trimesh


TAU=2*np.pi
LOW=.69*1.25
HIGH=37.5*1.25
R=24.
CIRC=TAU*R
MIDDLE=24.5
STEP=.20
ORIGIN=np.array([-27.037,-27.063,-1.039])


def radius(z):
    """Radius of the Openwork Collection spiral generated in December 2026, at 125%."""
    z=np.asarray(z)/1.25
    def blend(a,b):
        return np.minimum(a,b)-.30*(np.maximum(1.2-np.abs(a-b),0)/1.2)**2
    sphere=np.sqrt(np.maximum(0.,19**2-((z-18.85)*.96)**2))
    return 1.25*blend(blend(sphere,7+1.34*(z-.69)),4.5+1.47*(37.5-z))


def surface(uv):
    p=np.array(uv);a=p[:,0]/R;r=radius(p[:,1])
    return np.column_stack((r*np.sin(a),-r*np.cos(a),p[:,1]))


def ring(z):
    return surface(np.column_stack([np.linspace(0,CIRC,180),np.full(180,z)]))


def letter_outline(letter):
    strokes={
        "M":[[(-8,-8.5),(-8,8.7),(0,-1.0),(8,8.7),(8,-8.5)]],
        "K":[[(-7.1,-8.7),(-7.1,8.7)],[(7.5,8.7),(-6.4,-1.1),(7.7,-8.7)]],
        "L":[[(-5.8,8.7),(-5.8,-8.7),(-2.9,-8.1),(3.2,-5.65),(7.3,-3.8)]],
        "V":[[(-8.0,8.7),(0,-8.7),(8.0,8.7)]],
        "J":[[(-7.6,-5.5),(-6.7,-7.3),(-4.8,-8.7),(-1.9,-9.1),(.7,-8.6),(2.6,-7.2),
              (3.7,-4.8),(3.7,8.5)],[(-1.5,7.0),(3.7,8.5),(8,10.0)]],
    }[letter]
    glyph=unary_union([LineString(s).buffer(2.22,quad_segs=12,cap_style="round",join_style="round") for s in strokes])
    return np.array(glyph.exterior.coords)


def star_outline(r):
    p=np.array([(np.sin(j*np.pi/5)*(r if j%2==0 else .45*r),np.cos(j*np.pi/5)*(r if j%2==0 else .45*r)) for j in range(10)])
    rounded=[]
    for i,b in enumerate(p):
        a=p[i-1];c=p[(i+1)%len(p)]
        start=b+.16*(a-b);end=b+.16*(c-b)
        for t in np.linspace(0,1,6):
            rounded.append((1-t)**2*start+2*(1-t)*t*b+t*t*end)
    return np.array(rounded+[rounded[0]])


def wrap(u):
    return (u+CIRC/2)%CIRC-CIRC/2


def densify(poly,pitch=.32):
    pts=[]
    for a,b in zip(poly,poly[1:]):
        n=max(1,int(np.ceil(np.linalg.norm(b-a)/pitch)))
        pts.extend(np.linspace(a,b,n,endpoint=False))
    return np.array(pts+[poly[-1]])


def curved_join(a,b):
    # The original ribbon tangent remains visible as it curves into the motif.
    a,b=np.array(a),np.array(b)
    diff=b-a; bend=min(abs(diff[1])*.33,2.7)
    c1=a+[diff[0]*.08,np.sign(diff[1])*bend]
    c2=b-[diff[0]*.28,np.sign(diff[1])*bend]
    t=np.linspace(0.,1.,max(6,int(np.linalg.norm(diff)/.35)))[:,None]
    return (1-t)**3*a+3*(1-t)**2*t*c1+3*(1-t)*t*t*c2+t**3*b


def artwork(letter):
    motifs=[]
    for x,z,shape in [(0.,MIDDLE,letter_outline(letter)),(-30.,25.5,star_outline(7.4)),(30.,24.,star_outline(7.4))]:
        edge=densify(shape+[x,z])
        # Cut only ribs in the motif's visual footprint. The back and crowns keep the original helix.
        xmin,zmin=edge.min(axis=0);xmax,zmax=edge.max(axis=0)
        motifs.append(dict(mid=(xmin+xmax)/2,zc=(zmin+zmax)/2,rx=(xmax-xmin)/2+2.05,
                           rz=(zmax-zmin)/2+2.0,edge=edge,star=x!=0))
    paths=[]; retained=[]
    for i,m in enumerate(motifs):
        paths.append((surface(m["edge"]),1.175 if i==0 else .93))
    z=np.linspace(LOW,HIGH,263)
    t=(z-LOW)/(HIGH-LOW)
    twist=1.26*(t-.26*np.sin(TAU*t)/TAU)
    for j in range(12):
        u=R*(j*TAU/12+twist-.21)
        uv=np.column_stack([u,z])
        ids=np.full(len(z),-1)
        for i,m in enumerate(motifs):
            mask=(abs(wrap(u-m["mid"]))/m["rx"])**5+(abs(z-m["zc"])/m["rz"])**5<1.
            ids[mask]=i
        starts=np.r_[0,np.flatnonzero(ids[1:]!=ids[:-1])+1]
        ends=np.r_[starts[1:],len(ids)]
        for a,b in zip(starts,ends):
            which=ids[a]
            if which<0:
                p=uv[a:b]
                if len(p)>1:
                    paths.append((surface(p),1.25))
                    retained.extend(p)
                continue
            m=motifs[which]; edge=m["edge"]
            for index,entry in [(a-1,True),(b,False)]:
                if not 0<=index<len(z):continue
                pt=uv[index].copy(); pt[0]=m["mid"]+wrap(pt[0]-m["mid"])
                score=np.linalg.norm((edge-pt)*[1.,.80],axis=1)
                dest=edge[np.argmin(score)]
                paths.append((surface(curved_join(pt,dest)),1.01))
    retained=np.array(retained)
    # Brace each downward outline tip from the nearest rib below it. A shallow arm
    # can then grow in both directions from the previous layer without a floating start.
    for m in motifs:
        edge=m["edge"][:-1]
        h=edge[:,1];n=len(h)
        peaks,_=find_peaks(-np.tile(h,3),prominence=.18,distance=7)
        minima=[p-n for p in peaks if n<=p<2*n]
        extra=[]
        for idx in minima:
            q=edge[idx]
            near=edge[(abs(edge[:,1]-q[1])<.10)&(abs(edge[:,0]-q[0])<6)]
            if len(near)>2 and np.ptp(near[:,0])>4.5:
                extra.extend([near[np.argmin(near[:,0])],near[np.argmax(near[:,0])]])
            else:extra.append(q)
        for q in extra:
            candidates=retained[(retained[:,1]<q[1]-3.0)&(retained[:,1]>q[1]-14)]
            u=q[0]+wrap(candidates[:,0]-q[0])
            dist=(u-q[0])**2+(candidates[:,1]-q[1]+5.1)**2*.65
            k=np.argmin(dist)
            p=np.array([u[k],candidates[k,1]])
            paths.append((surface(curved_join(p,q)),.91))
    paths.extend([(ring(LOW),1.26*1.25),(ring(HIGH),1.17*1.25)])
    arch=[(-4.5,37.5),(-4.05,40.35),(-3.55,42.),(-1.4,44.6),(0,45.30),(1.4,44.6),(3.55,42),(4.05,40.35),(4.5,37.5)]
    sill=[(-4.5,37.5),(-3.3,38.05),(0,40),(3.3,38.05),(4.5,37.5)]
    for line,rad in [(arch,1.19),(sill,1.04)]:
        paths.append((np.array([[x,0,z] for x,z in line])*1.25,rad*1.25))
    return paths


def floating(solid):
    prev=solid.slice(.10);result=[]
    for z in np.arange(.26,58.11,.16):
        section=solid.slice(z)
        for part in section.decompose():
            if part.area()>.02 and (part^prev).area()<.002:
                xy=np.mean(part.to_polygons()[0],axis=0)
                result.append(np.r_[xy,z])
        prev=section
    return result


def grow_into(solid,end):
    # An interior branch meets a downward stroke where it first appears. Choose
    # a stem already growing below it, then keep the brace slightly behind the lettering.
    goal=Point(end[:2]);choices=[]
    for drop in [3.8,5.,6.5,8.,10.]:
        for part in solid.slice(end[2]-drop).decompose():
            polygon=Polygon(part.to_polygons()[0])
            axis=polygon.representative_point()
            if goal.distance(axis)>16:continue
            xy=np.array(axis.coords[0]);span=np.linalg.norm(xy-end[:2])
            choices.append((span+drop*.35+max(0,span/drop-.95)*10,np.r_[xy,end[2]-drop]))
    start=min(choices,key=lambda c:c[0])[1]
    aim=end.copy();aim[2]+=.28
    inward=-aim[:2]/np.linalg.norm(aim[:2])
    t=np.linspace(0,1,7)
    mid=[(1-v)*start+v*aim+np.r_[inward*.6*np.sin(v*np.pi),0] for v in t]
    ball=mf.Manifold.sphere(.82,20)
    balls=[ball.translate(q) for q in mid]
    braces=[mf.Manifold.batch_hull([a,b]) for a,b in zip(balls,balls[1:])]
    return solid+mf.Manifold.batch_boolean(braces,mf.OpType.Add)


def make(letter,dest):
    shape=(272,272,309)
    field=np.full(shape,1.9,dtype=np.float32)
    for line,rad in artwork(letter):
        for a,b in zip(line,line[1:]):
            v=b-a;vv=np.dot(v,v)
            if vv<1.e-10:continue
            lo=np.maximum(0,np.floor((np.minimum(a,b)-rad-.9-ORIGIN)/STEP).astype(int))
            hi=np.minimum(shape,np.ceil((np.maximum(a,b)+rad+.9-ORIGIN)/STEP).astype(int)+1)
            section=tuple(slice(int(l),int(h)) for l,h in zip(lo,hi))
            xyz=[(q*STEP+ORIGIN[i]-a[i]).astype("f") for i,q in enumerate(np.ogrid[section])]
            t=np.clip(sum(q*v[i] for i,q in enumerate(xyz))/vv,0,1)
            d=np.sqrt(sum((q-t*v[i])**2 for i,q in enumerate(xyz)))-rad
            np.minimum(field[section],d,out=field[section])
    gaussian_filter(field,1.0,output=field)
    v,f,_,_=marching_cubes(field,0,spacing=[STEP]*3,allow_degenerate=False)
    raw=trimesh.Trimesh(v+ORIGIN,f,process=False)
    if raw.volume<0:raw.invert()
    solid=mf.Manifold(mf.Mesh(raw.vertices.astype("f"),raw.faces.astype("I"))).simplify(.025).trim_by_plane((0,0,1),0)
    x0,y0,z0,x1,y1,z1=solid.bounding_box()
    solid=solid.translate((-(x1+x0)/2,-(y1+y0)/2,0)).scale((50/(x1-x0),50/(y1-y0),58.10534/z1))
    for _ in range(4):
        tips=floating(solid)
        if not tips:break
        for tip in tips:solid=grow_into(solid,tip)
    assert solid.status()==mf.Error.NoError and len(solid.decompose())==1
    mesh=solid.to_mesh();path=dest/f"Initial {letter}.stl"
    final=trimesh.Trimesh(mesh.vert_properties[:,:3],mesh.tri_verts,process=True)
    final.export(path)
    reread=trimesh.load_mesh(path)
    assert reread.is_watertight and reread.is_volume
    islands=floating(solid)
    print(letter,"size",final.extents.round(2),"volume cm3",round(final.volume/1000,2),"contact",round(solid.slice(.1).area(),1),"floating",islands,flush=True)
    assert not islands


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("out",type=Path);p.add_argument("letters",nargs="?",default="MKLVJ")
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    for letter in a.letters:make(letter,a.out)
