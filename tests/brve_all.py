"""Opt-in BRVE whole-graph experiment. No model files are written or published."""

import argparse
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from brve_sign import ROOT, verified_model
from onnx import TensorProto, checker, helper
from playwright.sync_api import sync_playwright


def variant(model, mode):
    """Build only in memory. All edits refer to the pinned LLRVD topology."""
    graph = model.graph
    nodes = list(graph.node)
    weights = {p.name for p in graph.initializer}
    signs = [i for i, n in enumerate(nodes) if n.op_type == "Sign"]
    assert len(signs) == 240
    activations = signs[::2]
    taps = []
    for k, i in enumerate(activations):
        act, weight, conv = nodes[i], nodes[i + 5], nodes[i + 12]
        assert act.input[0].endswith("/move0/Add_output_0")
        assert signs[2 * k + 1] == i + 5 and weight.input[0] in weights
        assert conv.op_type == "Conv" and list(conv.input[:2]) == [
            act.output[0],
            nodes[i + 11].output[0],
        ]
        taps.append(act.input[0])
    if len(set(taps)) != 120:
        raise ValueError("Unexpected BRVE activation sharing")
    if mode == "original":
        return model.SerializeToString()
    if mode == "scaled":
        # Sum exact small integer products before applying the per-output scale.
        # This changes floating point rounding vs the original graph.
        for i in activations:
            weight, conv = nodes[i + 5], nodes[i + 12]
            assert (
                nodes[i + 6].op_type == "Mul" and nodes[i + 4].op_type == "ReduceMean"
            )
            assert list(nodes[i + 6].input) == [
                nodes[i + 4].output[0],
                weight.output[0],
            ]
            scale = nodes[i + 4].output[0]
            conv.input[1] = weight.output[0]
            result = conv.output[0]
            conv.output[0] = result + "_integer"
            output = result
            bias = list(conv.input[2:])
            if bias:
                del conv.input[2:]
                output = result + "_scaled"
            nodes[i + 12] = [
                conv,
                helper.make_node(
                    "Transpose", [scale], [result + "_scale"], perm=[1, 0, 2, 3]
                ),
                helper.make_node("Mul", [conv.output[0], result + "_scale"], [output]),
            ]
            if bias:
                axes = result + "_axes"
                graph.initializer.append(
                    helper.make_tensor(axes, TensorProto.INT64, [3], [0, 2, 3])
                )
                nodes[i + 12].extend(
                    [
                        helper.make_node(
                            "Unsqueeze", [bias[0], axes], [result + "_bias"]
                        ),
                        helper.make_node("Add", [output, result + "_bias"], [result]),
                    ]
                )
        nodes = [
            node
            for item in nodes
            for node in (item if isinstance(item, list) else [item])
        ]
    if mode in ("guard", "wide"):
        graph.initializer.append(
            helper.make_tensor(
                "margin", TensorProto.FLOAT, [], [1e-3 if mode == "wide" else 1e-6]
            )
        )
        for k, i in enumerate(activations):
            name = "ref_" + str(k)
            graph.input.append(
                helper.make_tensor_value_info(name, TensorProto.FLOAT, [None] * 4)
            )
            value = taps[k]
            nodes[i].input[0] = name + "_selected"
            if mode == "wide":
                taps[k] = name + "_selected"
            nodes[i] = [
                helper.make_node("Abs", [value], [name + "_abs"]),
                helper.make_node(
                    "LessOrEqual", [name + "_abs", "margin"], [name + "_near"]
                ),
                helper.make_node(
                    "Where", [name + "_near", name, value], [name + "_selected"]
                ),
                nodes[i],
            ]
        nodes = [
            node
            for item in nodes
            for node in (item if isinstance(item, list) else [item])
        ]
    del graph.node[:]
    graph.node.extend(nodes)
    for name in taps:
        graph.output.append(
            helper.make_tensor_value_info(name, TensorProto.FLOAT, [None] * 4)
        )
    checker.check_model(model)
    return model.SerializeToString()


RUN = """async ({mode,samples})=>{
  const {openGraph}=await import('/assets/rt/onnx.js')
  const files=document.querySelector('#graphs').files
  async function load(i,backend){
    return openGraph(new Uint8Array(await files[i].arrayBuffer()),backend,1)
  }
  async function run(r,data,ref){
    const feeds={frames:new r.ort.Tensor('float32',data,[1,3,128,128,4])}
    try{
      if(ref)for(const [i,t] of ref.entries())
        feeds['ref_'+i]=new r.ort.Tensor('float32',t.data,t.dims)
      return await r.session.run(feeds)
    }finally{for(const t of Object.values(feeds))t.dispose()}
  }
  function dispose(out){for(const t of Object.values(out||{}))t.dispose()}
  function compare(a,b){
    if(a.length!==65536||b.length!==a.length)throw Error('RAW length')
    let max=0,over=0,sum=0
    for(let i=0;i<a.length;i++){
      const d=Math.abs(a[i]-b[i])
      if(!Number.isFinite(d))throw Error('Invalid RAW')
      max=Math.max(max,d)
      sum+=d
      if(d>1/255)over++
    }
    return {max,over,mae:sum/a.length}
  }
  const original=await load(0,'wasm')
  let cpu,gpu
  try{
    cpu=await load(1,'wasm')
    gpu=await load(2,'webgpu')
    const names=cpu.session.outputNames.slice(1)
    if(names.length!==120||gpu.session.outputNames.length!==121||
      names.some((n,k)=>gpu.session.outputNames[k+1]!== (mode==='wide'?'ref_'+k+'_selected':n)))throw Error('Taps')
    const results=[]
    for(const sample of samples){
      let seed=3
      const data=Float32Array.from({length:196608},(_,i)=>sample==='sign'?(i%199)/1000:
        sample==='flat'?.01:((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*(sample==='dark'?.02:1))
      let a,b,base
      try{
        const start=performance.now()
        base=await run(original,data)
        const cpuMs=performance.now()-start
        a=await run(cpu,data)
        if(compare(a.result.data,base.result.data).max!==0)throw Error('Instrumented reference differs')
        const before=performance.now()
        b=await run(gpu,data,['guard','wide'].includes(mode)?names.map(n=>a[n]):null)
        gpu.verify(b.result)
        const raw=compare(await b.result.getData(),base.result.data)
        const gpuMs=performance.now()-before
        let positions=0,flips=0,near=0,missed=0
        const layers=[]
        for(const [k,n] of names.entries()){
          const tensor=b[gpu.session.outputNames[k+1]]
          gpu.verify(tensor)
          const x=a[n].data,y=await tensor.getData()
          if(!x.length||x.length!==y.length||a[n].dims.join()!==tensor.dims.join())throw Error(n)
          positions+=x.length
          let changes=0,uncovered=0
          for(let i=0;i<x.length;i++){
            if(!Number.isFinite(x[i])||!Number.isFinite(y[i]))throw Error(n)
            const selected=Math.abs(y[i])<=Math.fround(1e-6)
            if(selected)near++
            if(Math.sign(x[i])!==Math.sign(y[i])){
              changes++
              if(!selected)uncovered++
            }
          }
          if(changes)layers.push(mode==='wide'?[k+1,changes]:[k+1,changes,uncovered])
          flips+=changes
          missed+=uncovered
        }
        if(positions!==73506816)throw Error('Incomplete BRVE positions')
        const record={mode,sample,positions,flips,raw,cpuMs,gpuMs,layers,
          ...(mode==='wide'?{}:{near,missed})}
        console.log(JSON.stringify(record))
        results.push(record)
      }finally{dispose(a);dispose(b);dispose(base)}
    }
    return results
  }finally{await gpu?.session.release();await cpu?.session.release();await original.session.release()}
}"""


def measure(path, mode, samples):
    files = [
        {
            "name": kind + ".onnx",
            "mimeType": "application/octet-stream",
            "buffer": variant(verified_model(path), kind),
        }
        for kind in ("original", "tapped", mode)
    ]
    flags = [
        "--enable-unsafe-webgpu",
        "--enable-unsafe-swiftshader",
        "--use-angle=swiftshader",
        "--enable-features=Vulkan",
        "--use-vulkan=swiftshader",
        "--disable-vulkan-surface",
    ]
    with (
        ThreadingHTTPServer(
            ("127.0.0.1", 0),
            partial(SimpleHTTPRequestHandler, directory=ROOT / "_site"),
        ) as server,
        sync_playwright() as pw,
    ):
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM"),
            args=flags if os.getenv("SWIFTSHADER") == "1" else [],
        )
        try:
            page = browser.new_page()
            page.on(
                "console",
                lambda msg: (
                    print(msg.text, flush=True)
                    if msg.text.startswith('{"mode"')
                    else None
                ),
            )
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            page.evaluate(
                "document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',multiple:true,id:'graphs'}))"
            )
            for i, f in enumerate(files):
                page.evaluate(
                    "i=>{const e=document.createElement('input');e.type='file';e.id='f'+i;document.body.append(e)}",
                    i,
                )
                page.set_input_files("#f" + str(i), f)
            page.evaluate("""()=>{const t=new DataTransfer()
              for(let i=0;i<3;i++)t.items.add(document.querySelector('#f'+i).files[0])
              document.querySelector('#graphs').files=t.files}""")
            return page.evaluate(RUN, {"mode": mode, "samples": samples})
        finally:
            browser.close()


def validate(rows, mode, samples):
    if [r["sample"] for r in rows] != samples or any(
        r["mode"] != mode or r["positions"] != 73506816 for r in rows
    ):
        raise SystemExit("Rejected: incomplete test")
    if any(r["raw"]["over"] or not 0 <= r["raw"]["max"] <= 1 / 255 for r in rows):
        raise SystemExit("Rejected: RAW difference above 1/255 or invalid")
    if mode == "wide" and any(r["flips"] for r in rows):
        raise SystemExit("Rejected: inconsistent signs after correction")
    if mode == "guard" and any(r["missed"] for r in rows):
        raise SystemExit("Rejected: sign changes outside correction band")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("weights", type=Path)
    parser.add_argument("mode", choices=["tapped", "scaled", "guard", "wide"])
    parser.add_argument(
        "--samples",
        nargs="+",
        choices=["sign", "dark", "flat", "bright"],
        default=["sign", "dark", "flat", "bright"],
    )
    args = parser.parse_args()
    rows = measure(args.weights, args.mode, args.samples)
    validate(rows, args.mode, args.samples)
