"""Rebuild the empty ONNX template with onnx==1.24.0 and numpy.
Pass original Decom and Relight data shards as arguments. Never publish weights.
"""
import base64, gzip, hashlib, json, sys
from pathlib import Path
import numpy as np
import onnx
from onnx import helper as h, numpy_helper as nh

parts=[Path(p).read_bytes() for p in sys.argv[1:]]
sha=lambda data:hashlib.sha256(data).hexdigest()
assert [sha(p) for p in parts]==['c12d0caa441bcb2c36f4d0cbba445909ebdd53306aa06fddc7668cf16b881cf3',
                               '2ad5e072852426b1176598c252b6edcbd159e79e9fd3eb05ef5d9d9d169b8d29']
nodes,constants,slots=[],[],[]
def op(kind,*args,output=None,**attrs):
    name=output or 'v'+str(len(nodes))
    nodes.append(h.make_node(kind,args,[name],**attrs))
    return name

def tensor(data):
    name='c'+str(len(constants))
    constants.append(nh.from_array(data,name))
    return name

def slot(part,start,k,i,o):
    value=np.full((o,i,k,k) if i else (o,),-1000-len(slots),dtype='<f4')
    slots.append((value.tobytes(),part,start,k,i or 1,o))
    return tensor(value)

# Offsets in the pinned checkpoint indexes. Ignore Adam slots and duplicate networks.
def conv(x,part,bias,k=3,i=64,o=64,stride=1,relu=True):
    w=slot(part,bias+12*o,k,i,o)
    b=slot(part,bias,1,0,o)
    r=k//2
    v=op('Conv',x,w,b,pads=[r if stride==1 else 0]*2+[r]*2,strides=[stride]*2)
    return op('Relu',v) if relu else v

def up(x,n=2):
    scales=tensor(np.array([1,1,n,n],dtype='<f4'))
    return op('Resize',x,'',scales,mode='nearest',coordinate_transformation_mode='asymmetric',nearest_mode='floor')

x=op('Concat',op('ReduceMax','input',axes=[1],keepdims=1),'input',axis=1)
x=conv(x,0,2243376,9,4,relu=False)
for j in range(5):
    x=conv(x,0,j*443136)
z=op('Sigmoid',conv(x,0,2215680,o=4,relu=False))
r=op('Gather',z,tensor(np.arange(3,dtype='<i8')),axis=1)
levels=[conv(z,1,1591068,i=4,relu=False)]
for j in range(3):
    levels.append(conv(levels[-1],1,1619484+j*443136,stride=2))
v=levels.pop()
features=[]
for j in range(3):
    v=op('Add',conv(up(v),1,2948892+j*443136),levels.pop())
    features.append(up(v,4>>j) if j<2 else v)
fusion=conv(op('Concat',*features,axis=1),1,4278300,1,192,relu=False)
op('Mul',r,conv(fusion,1,4426524,o=1,relu=False),output='output')
info=lambda name:h.make_tensor_value_info(name,1,[1,3,128,128])
graph=h.make_graph(nodes,'RetinexNet',[info('input')],[info('output')],constants)
model=h.make_model(graph,opset_imports=[h.make_opsetid('',17)],ir_version=9)
onnx.checker.check_model(model)
empty=bytearray(model.SerializeToString())
full=empty.copy()
mapping=[]
for raw,p,start,k,i,o in slots:
    pos=empty.index(raw)
    assert empty.count(raw)==1
    empty[pos:pos+len(raw)]=bytes(len(raw))
    src=np.frombuffer(parts[p],'<f4',k*k*i*o,start)
    full[pos:pos+len(raw)]=src.reshape(k,k,i,o).transpose(3,2,0,1).tobytes()
    mapping.append([pos,p,start,k,i,o])
print('export const hash='+json.dumps(sha(full)))
print('export const slots='+json.dumps(mapping))
print('export const template='+json.dumps(base64.b64encode(gzip.compress(empty,mtime=0)).decode()))
