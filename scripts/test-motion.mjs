import test from 'node:test'
import assert from 'node:assert/strict'
import {transition,reserved,travel} from '../src/motion.ts'
test('work owns the action for an entire task despite timer expiry',()=>{
 const r={link:'',releaseAt:0}
 for(let t=0;t<120000;t+=450){
  transition(r,'busy',t)
  assert.equal(reserved(r,t+449),'typing')
 }
 transition(r,'',120000)
 assert.equal(reserved(r,120200),'typing')
 transition(r,'approval',120450)
 assert.equal(reserved(r,120460),'thinking')
 transition(r,'busy',120900)
 assert.equal(reserved(r,120910),'typing')
 transition(r,'done',121350)
 assert.equal(reserved(r,122000),'celebration')
 transition(r,'',123900)
 assert.equal(reserved(r,123901),undefined)
})
test('new task interrupts previous completion; failure and abort are distinct',()=>{
 const r={link:'',releaseAt:0}
 for(const [i,[s,a]] of [['done','celebration'],['busy','typing'],['failed','sad'],['paused','sit']].entries()){
   transition(r,s,i*450);assert.equal(reserved(r,i*450),a)
 }
})
test('stride follows pixels, not callback count or monitor DPI',()=>{
 for (const w of [80,180,225,440])for(const run of [false,true]){
   const ms=run?560:880, phases=new Set()
   let pixels=0
   for(let t=0;t<ms;t+=20){
     const step=travel(run,20,w)
     phases.add(Math.floor(pixels/step.stride*8))
     pixels+=step.pixels
   }
   assert.equal(phases.size,8)
   assert.ok(Math.abs(pixels-travel(run,0,w).stride)<0.0001)
 }
})
