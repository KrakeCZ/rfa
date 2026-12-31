"""Rebuild local inference recipes from pinned, separately downloaded files.
See docs/STUDIO.md for source revisions. No Python runs in the web application.
"""
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys

import numpy as np
import onnx
import torch
from torch import nn

SOURCES = {
    'FastLLVE/models/IALUT/backbone.py':'5a45c204ee8f4c203596129777436024e02ff7ee5bd6d4498d181f6c7c13916a',
    'FastLLVE/models/IALUT/lut.py':'1f560c55cf74ecb9a524124ff8ba30d47a4a220934661d8851f404584ea8a8ac',
    'BRVE/mmedit/models/backbones/bnnvd.py':'bbe03bd8252db626d0c7bd536aa658fc90adf479b3d9c1f44d29922c396a058c',
    'BRVE/mmedit/models/backbones/DABC.py':'1708de010eb00beaf509d98cf94e65e41d29bbeefb5f874c3226e48b8ccafcd1',
}
WEIGHTS = {
    'indoor':'5e69ee8e27263d2ac6cf75100ddd4768762e67aeab8039f910941aa4fdf9555b',
    'outdoor':'fa5d565a740420266e05e6096cc5a17c3b99f162409680ee3e45005a85b9ef55',
    'smid':'41e91c8f3311c714f0997c6113ad42350e286e4d9eb4c7d03dd6c64cf26d2a8a',
    'brve':'0baf60eabaf0d267834f84498ffe6bad1bb6a132692d75b2a41c3f87b7312104',
}


def checked(path, digest):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest()!=digest:
        raise ValueError(f'Unexpected file {path}')
    return data


def source(root, name):
    key = next(k for k in SOURCES if k.endswith('/'+name+'.py'))
    return checked(root/key,SOURCES[key]).decode()


def make_layer(block, num_blocks, **kw):
    return nn.Sequential(*(block(**kw) for _ in range(num_blocks)))


def raw_model(root):
    # Omit MMCV training and registry imports. Use only the model classes.
    env = dict(torch=torch, nn=nn, F=nn.functional, make_layer=make_layer)
    exec(source(root,'DABC'),env)
    env['BinaryConv2d'] = env['DABCConv2d']
    body = source(root,'bnnvd').split('class DABCWithInputConv',1)[1]
    body = body.replace('torch.roll(y, slice_c, 1)','torch.roll(y, int(slice_c), 1)')
    exec('class DABCWithInputConv'+body.replace('@BACKBONES.register_module()',''),env)
    return env['BNNVD']()


class Fast(nn.Module):
    def __init__(self,root):
        super().__init__()
        env = {}
        exec(source(root,'backbone').replace('import torchvision',''),env)
        exec(source(root,'lut'),env)
        self.backbone = env['LightBackbone3D']([128,128],[128,128],extra_pooling=True,n_base_feats=8)
        self.denoise = env['denoise']()
        self.LUTGenerator = env['LUT4DGenerator'](4,3,33,1024,3)

    def forward(self, frames):
        video = frames.permute(0,4,1,2,3)
        features = self.backbone.conv(video)
        codes = features.mean(dim=2).reshape(1,-1)
        intensity = self.backbone.deconv(features)[:,:,1:].mean(dim=2,keepdim=True)
        _,lut = self.LUTGenerator(codes)
        lut = lut.reshape(3,-1)
        # 33^4 lattice. The intensity coordinate may extrapolate at the edges.
        coords = [video[:,i]*32 for i in range(3)] + [intensity[:,0]*32]
        lower = [x.floor().clamp(0,31) for x in coords]
        frac = [x-a for x,a in zip(coords,lower)]
        base = sum(a.long()*33**i for i,a in enumerate(lower))
        out = 0
        for mask in [0,1,2,4,8,3,5,9,6,10,12,7,11,13,14,15]:
            weight,offset = 1,0
            for i,f in enumerate(frac):
                if mask & (1<<i):
                    offset += 33**i
                    weight = weight*f
                else:
                    weight = weight*(1-f)
            out = out + lut[:,base+offset]*weight
        clean = self.denoise(out.transpose(0,1).clamp(0,1))
        return clean[:,:,frames.shape[1]//2].permute(0,2,3,1)


class Raw(nn.Module):
    def __init__(self,root):
        super().__init__()
        self.generator = raw_model(root)

    def forward(self, frames):
        return self.generator(frames.permute(0,1,4,2,3).contiguous())[:,1].permute(0,2,3,1)


# IVRL/2-Shots-in-the-Dark ceffe1d. Use only its pinned network definition.
SHOTS = {
    'sid_eld_net_final':'2c5bfe17bbe59be55d450f44b8857a48313618deb54b328eed8bb9b340e891ec',
    'lrid_net_final':'1a5350692c6c460ff58c2716ba5de2f7082bdce3a86c4a60568692134856d263'
}

def shots_model(root):
    path = root/'shots/models/archs/SID_arch.py'
    source = checked(path,'b6abd04078d7892100f3839299b880187b76d8de8a3cda626199616460ef5bf8')
    ns = {}
    exec(compile(source.replace(b'import utils',b''),str(path),'exec'),ns)
    class Packed(ns['LSID']):
        def forward(self, frames):
            # Studio exposes R,G1,G2,B. Both networks use R,G1,B,G2.
            x = frames[:,0].permute(0,3,1,2)
            y = super().forward(x[:,[0,1,3,2]])
            return y[:,[0,1,3,2]].clamp(0,1).permute(0,2,3,1)
    return Packed(None)

def model_for(root,name):
    data = checked(root/(name+'.pth'),(SHOTS if name in SHOTS else WEIGHTS)[name])
    state = torch.load(io.BytesIO(data),weights_only=True,map_location='cpu')
    if name in SHOTS:
        model = shots_model(root)
    elif name=='brve':
        state = {k:v for k,v in state['state_dict'].items() if k.startswith('generator.')}
        model = Raw(root)
    else:
        model = Fast(root)
    model.load_state_dict(state,strict=True)
    return model.eval(),data


def build(root,name):
    raw = name=='brve' or name in SHOTS
    model,data = model_for(root,name)
    torch.manual_seed(4)
    sample = torch.rand(1,1 if name in SHOTS else 3,128,128,4 if raw else 3)*0.3
    with torch.no_grad():
        ref = model(sample)
    print(name,ref.shape,ref.min().item(),ref.max().item(),flush=True)
    if name=='brve':
        # For this exact three-frame checkpoint only the first three assignments
        # of spatial_shift have nonempty slices. Avoid exporting empty ScatterND.
        def shift(hw):
            parts = []
            for t,dy in enumerate((8,4,0)):
                src = hw[:,t:t+1,:-8,:hw.shape[3]-dy,:]
                parts.append(nn.functional.pad(src,(0,0,dy,0,8,0)))
            return torch.cat(parts,dim=1)
        for block in model.modules():
            if type(block).__name__=='ShiftBlock2':
                assert block.number==3
                block.spatial_shift = shift
        with torch.no_grad():
            torch.testing.assert_close(model(sample),ref,atol=0,rtol=0)
    buf = io.BytesIO()
    torch.onnx.export(model,sample,buf,input_names=['frames'],output_names=['result'],
                      opset_version=17,dynamo=False,do_constant_folding=False,
                      dynamic_axes=None if raw else {'frames':{1:'T'}})
    binary = buf.getvalue()
    graph = onnx.load_from_string(binary)
    if name == 'brve':
        if __package__:
            from .brve_constants import fold_brve_constants, hybrid_recipe
        else:
            from brve_constants import fold_brve_constants, hybrid_recipe
        fold_brve_constants(graph)
        if __package__:
            from .brve_stages import generate
        else:
            from brve_stages import generate
        generate(graph)
        binary = graph.SerializeToString()
        split = dict(base=hybrid_recipe(graph), decoder=hybrid_recipe(graph, extended=True),
                     deep=hybrid_recipe(graph, extended=True, deep=True),
                     fusion=hybrid_recipe(graph, centre_only=True))
        Path('assets/rt/brve-split.js').write_text(
            '// Generated by scripts/sequence_graphs.py. No trained parameters.\nexport default '
            + json.dumps(split,separators=(',',':'))+'\n')
    onnx.checker.check_model(graph)
    print('graph',len(binary),len(graph.graph.node),len(graph.graph.initializer),flush=True)
    from torch._subclasses.fake_tensor import FakeTensorMode
    with FakeTensorMode():
        weights = torch.load(io.BytesIO(data),weights_only=True,map_location='cpu')
        weights = weights.get('state_dict',weights)
    slots = []
    pos = 0
    template = bytearray(binary)
    for tensor in graph.graph.initializer:
        key = tensor.name
        src = weights[key].untyped_storage()._checkpoint_offset
        value = tensor.raw_data
        record = tensor.SerializeToString()
        dst = binary.index(record,pos)+record.rindex(value)
        if not value or data[src:src+len(value)]!=value:
            raise ValueError(key)
        template[dst:dst+len(value)]=bytes(len(value))
        slots.extend([dst,src,len(value)])
        pos = dst+len(value)
    print('slots',len(slots)//3,flush=True)
    import onnxruntime as ort
    options=ort.SessionOptions()
    options.intra_op_num_threads=2
    sess=ort.InferenceSession(binary,sess_options=options,providers=['CPUExecutionProvider'])
    diff = np.abs(sess.run(None,{'frames':sample.numpy()})[0]-ref.numpy())
    print('difference',diff.max(),diff.mean(),flush=True)


    if not np.isfinite(diff).all() or diff.mean()>0.002 or diff.max()>0.05:
        raise ValueError('Reference mismatch')
    return dict(name=name, size=len(data), digest=hashlib.sha256(binary).hexdigest(),
                slots=slots, template=base64.b64encode(gzip.compress(template,mtime=0)).decode())



def write_recipes(records):
    templates,weights = {},{}
    for name,item in records.items():
        key = 'two-shots' if name in SHOTS else 'brve' if name=='brve' else 'fastllve'
        graph = gzip.decompress(base64.b64decode(item['template']))
        slots = item['slots']
        parts = bytearray()
        pos = 0
        for dst,_,size in zip(slots[::3],slots[1::3],slots[2::3]):
            if dst<pos or any(graph[dst:dst+size]):
                raise ValueError('Expected empty parameter spans')
            parts.extend(graph[pos:dst])
            pos = dst+size
        parts.extend(graph[pos:])
        packed = base64.b64encode(gzip.compress(parts,mtime=0)).decode()
        if templates.setdefault(key,packed)!=packed:
            raise ValueError('Unexpected graph variation')
        weights[(SHOTS if name in SHOTS else WEIGHTS)[name]] = dict(family=key,name=name,size=item['size'],length=len(graph),
                                      slots=slots,digest=item['digest'])
    for family,template in templates.items():
        selected = {k:v for k,v in weights.items() if v['family']==family}
        text = '// Generated by scripts/sequence_graphs.py. Parameter bytes removed.\n'
        text += 'export const weights='+json.dumps(selected,separators=(',',':'))+'\n'
        text += 'export const graph='+json.dumps(template)+'\n'
        Path('assets/rt/'+family+'-recipe.js').write_text(text)


if __name__=='__main__':
    root = Path(sys.argv[1])
    write_recipes({name:build(root,name) for name in (SHOTS if '--shots' in sys.argv else WEIGHTS)})
