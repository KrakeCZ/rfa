"""Generate a weight-free GLOW-FM-S graph from an upstream checkout and two local files."""
import os
os.environ["K_DIFFUSION_USE_COMPILE"]="0"
import base64, gzip, hashlib, io, json, subprocess, sys
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import onnx
import onnxruntime as ort
import torch
from diffusers import AutoencoderTiny
from safetensors.torch import load

SHA = ['33095251f9bea7a027c0605414f1ecd7fd2b29cee9946acabc8c1e670639a092',
       '6f79c1397cb9ce1dac363722dbe70147aee0ccca75e28338f8482fe515891399']

def model_for(root, files):
    if [hashlib.sha256(data).hexdigest() for data in files]!=SHA:
        raise ValueError('Unexpected GLOW or TAESD3 weights')
    if subprocess.check_output(['git','-C',root,'rev-parse','HEAD']).strip()!=b'9fd6341e5139bd0e0fe409e03c07de64965372e1':
        raise ValueError('Check AAIR-GLOW-FM revision')
    sys.path.insert(0,str(root))
    from models.HDiT.hourglass import hdit_jvp as h
    from models.HDiT.hourglass import image_transformer_v2 as base
    # Use the upstream SDPA CPU fallback without loading CUDA/NATTEN.
    def attention(q,k,v,size,scale):
        assert scale==1
        return h.na2d_sdpa(q,k,v,size)
    h.natten=SimpleNamespace(functional=SimpleNamespace(na2d=attention))
    class Glow(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.net=h.create_jvp_arch('hdit-jvp_S2lat16')
            state=torch.load(io.BytesIO(files[0]),map_location='cpu',weights_only=True)['state_dict']
            self.net.load_state_dict({k.removeprefix('model.model.'):v for k,v in state.items()})
            self.vae=AutoencoderTiny(latent_channels=16)
            self.vae.load_state_dict(load(files[1]))
        def forward(self,frames):
            x=frames[:,0].permute(0,3,1,2)
            z=self.vae.encoder(x*2-1)
            zero=frames[0,0,0,0,:1]*0
            v=self.net(z,zero+1,zero)
            pred=self.vae.decoder(z-v)
            return (pred*0.5+0.5).clamp(0,1).permute(0,2,3,1)
    return Glow().eval().requires_grad_(False),h,base

def build(root,files):
    def transpose(g,x):
        axes=list(range(x.type().dim()))
        axes[-2:]=axes[-2:][::-1]
        return g.op('Transpose',x,perm_i=axes)
    torch.onnx.register_custom_op_symbolic('aten::mT',transpose,17)
    def movedim(g,x,source,target):
        rank=x.type().dim()
        axes=list(range(rank))
        axes.insert(target%rank,axes.pop(source%rank))
        return g.op('Transpose',x,perm_i=axes)
    from torch.onnx.symbolic_helper import parse_args
    torch.onnx.register_custom_op_symbolic('aten::movedim',parse_args('v','i','i')(movedim),17)
    model,h,base=model_for(root,files)
    torch.manual_seed(42)
    sample=torch.rand(1,1,256,256,3)*0.25
    with torch.inference_mode():
        ref=model(sample)
        h.apply_rotary_emb_=base.apply_rotary_emb_=h.apply_rotary_emb
        torch.testing.assert_close(model(sample),ref)
        buf=io.BytesIO()
        torch.onnx.export(model,sample,buf,input_names=['frames'],output_names=['result'],
                          opset_version=17,dynamo=False,do_constant_folding=False)
    binary=buf.getvalue()
    graph=onnx.load_from_string(binary)
    # Remove identity precision casts before ORT fusion of the RMSNorm layers.
    inferred=onnx.shape_inference.infer_shapes(graph).graph
    types={v.name:v.type.tensor_type.elem_type for v in [*inferred.input,*inferred.value_info]}
    aliases={}
    for node in list(graph.graph.node):
        for i,k in enumerate(node.input):
            node.input[i]=aliases.get(k,k)
        if node.op_type=='Cast' and node.attribute[0].i==types.get(node.input[0]):
            aliases[node.output[0]]=node.input[0]
            graph.graph.node.remove(node)
    onnx.checker.check_model(graph)
    binary=graph.SerializeToString()
    print(len(binary),len(graph.graph.initializer),flush=True)
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=2
    opt.graph_optimization_level=ort.GraphOptimizationLevel.ORT_DISABLE_ALL
    session=ort.InferenceSession(binary,sess_options=opt,providers=['CPUExecutionProvider'])
    diff=np.abs(session.run(None,{'frames':sample.numpy()})[0]-ref.numpy())
    print('max',diff.max(),'mean',diff.mean(),flush=True)
    if not (diff.max()<0.001 and diff.mean()<0.00005): raise ValueError('Mismatch')
    pos=0
    slots=[]
    parts=bytearray()
    for tensor in graph.graph.initializer:
        idx=1 if tensor.name.startswith('vae.') else 0
        value=tensor.raw_data
        src=files[idx].find(value)
        if not value or src<0: raise ValueError(tensor.name)
        record=tensor.SerializeToString()
        dst=binary.index(record,pos)+record.rindex(value)
        parts.extend(binary[pos:dst])
        slots.extend([dst,src+idx*len(files[0]),len(value)])
        pos=dst+len(value)
    parts.extend(binary[pos:])
    print('template',len(parts))
    if len(parts)>2000000:raise ValueError('Unexpected constants')
    record=dict(name='glow-fm-s',family='glow-fm',size=sum(map(len,files)),
                length=len(binary),slots=slots,digest=hashlib.sha256(binary).hexdigest())
    text='// Generated by scripts/glow_graph.py. Parameter bytes removed.\n'
    text+='export const weights='+json.dumps({hashlib.sha256(b''.join(files)).hexdigest():record},separators=(',',':'))+'\n'
    text+='export const graph='+json.dumps(base64.b64encode(gzip.compress(parts,mtime=0)).decode())+'\n'
    Path('assets/rt/glow-fm-recipe.js').write_text(text)

if __name__=='__main__':
    build(Path(sys.argv[1]),[Path(p).read_bytes() for p in sys.argv[2:]])
