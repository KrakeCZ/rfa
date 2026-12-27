import {accumulator} from './night.js?v=1'
let add
self.onmessage=({data:{w,h,total,pixels,preview}})=>{
  add??=accumulator(w,h,total)
  const result=add(pixels,preview)
  postMessage(result,result.rgba?[result.rgba.buffer]:[])
}
