#!/usr/bin/env python3
"""Find when a punch or kick lands in an animation clip, without a browser.

Usage: python3 clip_hits.py path/to/anims.glb Kata_Punch Punch_Cross ...

Prints each clip's length and the time each hand is furthest from the hips
(the moment of impact). Put your effect burst and damage at that time.
Works on plain (not meshopt / quantized) glb files with float animation data.
Bone names default to the Quaternius UAL skeleton: pelvis, hand_r, hand_l.
"""
import json,struct,sys
import numpy as np
b=open(sys.argv[1],'rb').read()
l=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+l])
binoff=20+l+8
def acc(i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
    n={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    off=binoff+bv.get('byteOffset',0)+a.get('byteOffset',0)
    return np.frombuffer(b,dtype=np.float32,count=a['count']*n,offset=off).reshape(a['count'],n)
nodes=j['nodes']; parent={}
for i,n in enumerate(nodes):
    for c in n.get('children',[]): parent[c]=i
name={n.get('name'):i for i,n in enumerate(nodes)}
def qm(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def sample(times,vals,t,quat):
    if t<=times[0]: return vals[0]
    if t>=times[-1]: return vals[-1]
    k=np.searchsorted(times,t)-1; u=(t-times[k])/(times[k+1]-times[k])
    v=vals[k]*(1-u)+vals[k+1]*u
    if quat: v=v/np.linalg.norm(v)
    return v
def world(anim,t,ni):
    chans={}
    for c in anim['channels']:
        s=anim['samplers'][c['sampler']]
        chans[(c['target']['node'],c['target']['path'])]=(acc(s['input'])[:,0],acc(s['output']))
    chain=[]; i=ni
    while i is not None: chain.append(i); i=parent.get(i)
    M=np.eye(4)
    for i in reversed(chain):
        n=nodes[i]
        T=np.array(n.get('translation',[0,0,0]),float); R=np.array(n.get('rotation',[0,0,0,1]),float); S=np.array(n.get('scale',[1,1,1]),float)
        if (i,'translation') in chans: T=sample(*chans[(i,'translation')],t,False)
        if (i,'rotation') in chans: R=sample(*chans[(i,'rotation')],t,True)
        L=np.eye(4); L[:3,:3]=qm(R)*S; L[:3,3]=T
        M=M@L
    return M[:3,3]
anims={a['name']:a for a in j['animations']}
for clip in sys.argv[2:]:
    a=anims[clip]; dur=max(acc(c_['input'])[-1,0] for c_ in a['samplers'])
    rows=[]
    for k in range(int(dur*30)+1):
        t=k/30; pel=world(a,t,name['pelvis'])
        r=world(a,t,name['hand_r'])-pel; L=world(a,t,name['hand_l'])-pel
        rows.append((t,r,L))
    # forward axis: assume z; print reach along z and horizontal dist
    import math
    br=max(rows,key=lambda x:math.hypot(x[1][0],x[1][2])); bl=max(rows,key=lambda x:math.hypot(x[2][0],x[2][2]))
    print(clip,round(dur,2),'R peak t=%.2f'%br[0],np.round(br[1],2),'L peak t=%.2f'%bl[0],np.round(bl[2],2))
