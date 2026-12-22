const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const source=fs.readFileSync('dist/sky-providers.js','utf8');
const demo=vm.runInNewContext(source+'; locationCourse');
const pos=(latitude=35,longitude=128,h=null,s=null,accuracy=5,timestamp=2000)=>
  ({timestamp,coords:{latitude,longitude,heading:h,speed:s,accuracy}});
assert.equal(demo(pos(35,128,0,1)),0); // North is a valid heading.
assert.equal(demo(pos(35,128,270,1)),270);
assert.equal(demo(pos(35,128,90,0)),null);
assert.equal(demo(pos(35,128,90,1,75)),null);
const anchor=pos(35,128,null,null,5,1000);
assert.equal(demo(pos(35.00001,128),anchor),null);
assert.equal(demo(pos(35.0002,128),anchor),0);
assert.ok(Math.abs(demo(pos(35,128.0002),anchor)-90)<0.01);
assert.ok(Math.abs(demo(pos(35,127.9998),anchor)-270)<0.01);
assert.equal(demo(pos(35.0002,128,null,null,5,32000),anchor),null);
assert.equal(demo(pos(35.0002,128,null,null,5,999),anchor),null);
assert.equal(demo(pos()),null);
console.log('PASS GPS course vs. stationary, expired, noisy and missing readings');
