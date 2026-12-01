import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barcode, readEmployeeBarcode } from '../public/barcode.js';

const value = '0123456789abcdef01234567';

function renderCard(reverse=false, rotate=false) {
  const svg=barcode(value);
  const width=Number(svg.match(/viewBox="0 0 (\d+) 48"/)[1])*3;
  const height=144;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  for(const [,position,thickness] of svg.matchAll(/<rect x="(\d+)" width="(\d+)"/g)){
    for(let y=0;y<height;y++)for(let x=Number(position)*3;x<(Number(position)+Number(thickness))*3;x++){
      const column=reverse?width-1-x:x;
      const pixel=rotate?column*height+y:y*width+column;
      data.fill(0,pixel*4,pixel*4+3);
    }
  }
  return {data,width:rotate?height:width,height:rotate?width:height};
}
test('rasterized employee cards decode upright, reversed and rotated',()=>{
  for(const [reverse,rotate] of [[false,false],[true,false],[false,true]]){
    assert.equal(readEmployeeBarcode(renderCard(reverse,rotate)),value);
  }
});
test('blank image does not decode as an employee barcode',()=>{
  assert.equal(readEmployeeBarcode({width:128,height:64,data:new Uint8ClampedArray(128*64*4).fill(255)}),null);
});
