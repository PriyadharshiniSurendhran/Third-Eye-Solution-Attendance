// Code 39 patterns for the hexadecimal employee identifier and its start/stop character.
const patterns={
  '0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nnwwnnnnw','3':'wnwwnnnnn',
  '4':'nnnwwnnnw','5':'wnnwwnnnn','6':'nnwwwnnnn','7':'nnnwnnwnw',
  '8':'wnnwnnwnn','9':'nnwwnnwnn',A:'wnnnnwnnw',B:'nnwnnwnnw',
  C:'wnwnnwnnn',D:'nnnnwwnnw',E:'wnnnwwnnn',F:'nnwnwwnnn','*':'nwnnwnwnn'
};
export function barcode(value){
  let x=12,bars='';
  for(const char of '*'+value.toUpperCase()+'*'){
    [...patterns[char]].forEach((width,i)=>{
      const w=width==='w'?3:1;
      if(i%2===0)bars+='<rect x="'+x+'" width="'+w+'" height="48"/>';
      x+=w;
    });
    x++;
  }
  return '<svg class="barcode" role="img" aria-label="Employee barcode" viewBox="0 0 '+(x+12)+' 48">'+bars+'</svg>';
}

const characters = new Map(Object.entries(patterns).map(([character, pattern]) => [pattern, character]));

function readSymbol(runs, offset) {
  const widths = runs.slice(offset, offset + 9);
  if (widths.length !== 9) return null;
  const sorted = [...widths].sort((a, b) => a - b);
  if (sorted[6] < sorted[5] * 1.45 || sorted[8] > sorted[6] * 1.9) return null;
  return characters.get(widths.map(width => width >= sorted[6] ? 'w' : 'n').join(''));
}

function scanLine(pixels, count, start, stride) {
  const samples = new Uint8Array(count);
  let low = 255, high = 0;
  for (let i = 0; i < count; i++) {
    const index = (start + stride * i) * 4;
    const brightness = pixels[index + 3] < 128 ? 255 :
      (pixels[index] * 77 + pixels[index + 1] * 150 + pixels[index + 2] * 29) >> 8;
    samples[i] = brightness;
    low = Math.min(low, brightness);
    high = Math.max(high, brightness);
  }
  if (high - low < 70) return null;
  const threshold = (low + high) / 2;
  const runs = [0];
  let dark = false;
  for (const brightness of samples) {
    if ((brightness < threshold) !== dark) {
      runs.push(0);
      dark = !dark;
    }
    runs[runs.length - 1]++;
  }
  // A Staff Management card encodes exactly 24 hex characters between the start and stop symbols.
  for (let i = 1; i + 258 < runs.length; i += 2) {
    if (readSymbol(runs, i) !== '*' || runs[i - 1] < Math.min(...runs.slice(i, i + 9)) * 5) continue;
    let value = '';
    for (let j = 1; j <= 24; j++) {
      const symbol = readSymbol(runs, i + j * 10);
      if (!symbol || symbol === '*') break;
      value += symbol;
    }
    if (value.length === 24 && readSymbol(runs, i + 250) === '*') return value.toLowerCase();
  }
  return null;
}

export function readEmployeeBarcode({data, width, height}) {
  for (const fraction of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]) {
    const y = Math.floor(height * fraction);
    const x = Math.floor(width * fraction);
    const value = scanLine(data, width, y * width, 1) ||
      scanLine(data, width, y * width + width - 1, -1) ||
      scanLine(data, height, x, width) ||
      scanLine(data, height, (height - 1) * width + x, -width);
    if (value) return value;
  }
  return null;
}
