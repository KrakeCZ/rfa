"""Build the weight-free 3-frame centre graph for the pinned RealBasicVSR x4 EMA.
Usage: python scripts/realbasicvsr.py RealBasicVSR_x4.pth
Architecture: MMEditing v0.16.0 RealBasicVSRNet and BasicVSRNet (Apache 2.0).
One cleaning pass, six SPyNet levels, bidirectional propagation, pixel shuffle.
"""
import base64, collections, gzip, hashlib, io, json, pickle, struct, sys, zipfile
from pathlib import Path
import numpy as np
import onnx
from onnx import helper as h, numpy_helper as nh

sha = lambda b: hashlib.sha256(b).hexdigest()
source = Path(sys.argv[1]).read_bytes()
if sha(source) != 'f2d73c0fe3e33869c812f608be77cbdbfc356443b718b78c9a6cb97027ce5de7':
    raise ValueError('Unexpected checkpoint')
archive = zipfile.ZipFile(io.BytesIO(source))

class Metadata(pickle.Unpickler):
    def find_class(self, module, name):
        return {('torch','FloatStorage'): 'float',
                ('collections','OrderedDict'): collections.OrderedDict,
                ('torch._utils','_rebuild_tensor_v2'): lambda key,start,shape,*_: (key,start,shape)}[module,name]

    def persistent_load(self, token):
        return token[2]

weights = Metadata(io.BytesIO(archive.read('archive/data.pkl'))).load()['state_dict']
nodes, tensors, trained = [], {}, {}
def param(name):
    if name not in trained:
        key,start,shape = weights['generator_ema.'+name]
        entry = archive.getinfo('archive/data/'+key)
        pos = entry.header_offset
        offset = pos+30+sum(struct.unpack_from('<HH',source,pos+26))+4*start
        length = int(np.prod(shape))*4
        assert entry.compress_type == 0 and length == entry.file_size
        trained[name] = offset,length
        tensors[name] = h.make_tensor(name,1,shape,source[offset:offset+length],raw=True)
    return name

def const(data,dtype=np.float32):
    name = 'k'+str(len(tensors))
    tensors[name] = nh.from_array(np.asarray(data,dtype=dtype),name)
    return name

def op(kind,*args,**kw):
    name = 'v'+str(len(nodes))
    nodes.append(h.make_node(kind,args,[name],**kw))
    return name

def conv(x,name,p=1):
    return op('Conv',x,param(name+'.weight'),param(name+'.bias'),pads=[p]*4)

def act(x):
    return op('LeakyRelu',x,alpha=0.1)

def blocks(x,name):
    x = act(conv(x,name+'.main.0'))
    for i in range(20):
        prefix = name+'.main.2.'+str(i)
        x = op('Add',x,conv(op('Relu',conv(x,prefix+'.conv1')),prefix+'.conv2'))
    return x

def up(x,factor,mode='half_pixel'):
    return op('Resize',x,'',const([1,1,factor,factor]),mode='linear',coordinate_transformation_mode=mode)

def gather(x,*idx):
    return op('Gather',x,const(idx,np.int64),axis=0)

def warp(x,flow,n,pad):
    grid = const(np.indices((n,n))[::-1][None])
    coords = op('Sub',op('Mul',op('Add',flow,grid),const(2/(n-1))),const(1))
    return op('GridSample',x,op('Transpose',coords,perm=[0,2,3,1]),align_corners=1,padding_mode=pad,mode='bilinear')

frames = op('Transpose','frames',perm=[0,3,1,2])
clean = op('Add',frames,conv(blocks(frames,'image_cleaning.0'),'image_cleaning.1'))
center = gather(clean,1)
prefix = 'basicvsr.spynet.'
norm = op('Div',op('Sub',clean,param(prefix+'mean')),param(prefix+'std'))
pyramid = [norm]
for _ in range(5):
    pyramid.append(op('AveragePool',pyramid[-1],kernel_shape=[2,2],strides=[2,2]))
flow = const(np.zeros((2,2,2,2)))
for level,features in enumerate(reversed(pyramid)):
    if level:
        flow = op('Mul',up(flow,2,'align_corners'),const(2))
    support = warp(gather(features,2,0),flow,2<<level,'border')
    x = op('Concat',gather(features,1,1),support,flow,axis=1)
    for layer in range(5):
        x = conv(x,prefix+f'basic_module.{level}.basic_module.{layer}.conv',3)
        if layer<4:
            x = op('Relu',x)
    flow = op('Add',flow,x)
features = []
zeros = op('ConstantOfShape',const([1,64,64,64],np.int64))
for i,direction in enumerate(['backward','forward']):
    name = 'basicvsr.'+direction+'_resblocks'
    first = blocks(op('Concat',gather(clean,2-2*i),zeros,axis=1),name)
    aligned = warp(first,gather(flow,i),64,'zeros')
    features.append(blocks(op('Concat',center,aligned,axis=1),name))
x = act(conv(op('Concat',*features,axis=1),'basicvsr.fusion',0))
for i in [1,2]:
    x = act(op('DepthToSpace',conv(x,f'basicvsr.upsample{i}.upsample_conv'),blocksize=2,mode='CRD'))
x = conv(act(conv(x,'basicvsr.conv_hr')),'basicvsr.conv_last')
nodes.append(h.make_node('Transpose',[op('Add',x,up(center,4))],['result'],perm=[0,2,3,1]))
graph = h.make_graph(nodes,'RealBasicVSR-x4',[h.make_tensor_value_info('frames',1,[3,64,64,3])],
                     [h.make_tensor_value_info('result',1,[1,256,256,3])],list(tensors.values()))
model = h.make_model(graph,opset_imports=[h.make_opsetid('',17)],ir_version=8)
onnx.checker.check_model(model)
binary = model.SerializeToString()
slots, template, cursor = [], bytearray(), 0
for name,(offset,length) in trained.items():
    record = tensors[name].SerializeToString()
    pos = binary.index(record,cursor)+len(record)-length
    assert binary[pos:pos+length] == source[offset:offset+length]
    slots.extend([pos,offset,length])
    template.extend(binary[cursor:pos])
    cursor = pos+length
template.extend(binary[cursor:])
item = dict(name='RealBasicVSR x4',family='realbasicvsr',size=len(source),length=len(binary),slots=slots,digest=sha(binary))
text = '// Generated by scripts/realbasicvsr.py, no trained weights.\nexport const weights='+json.dumps({sha(source):item},separators=(',',':'))
text += '\nexport const graph="'+base64.b64encode(gzip.compress(template,mtime=0)).decode()+'"\n'
Path('assets/rt/realbasicvsr-recipe.js').write_text(text)
