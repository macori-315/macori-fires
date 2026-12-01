const fs=require('fs'); const path=process.argv[2]||'/home/user/macori-fires/scanner.js';
require(path); const S=globalThis.CardScanner; const gt=JSON.parse(fs.readFileSync(__dirname+'/gt.json'));
const W=320,H=240;
const inside=(poly,x,y)=>{let s=0;for(let i=0;i<4;i++){const a=poly[i],b=poly[(i+1)%4];const c=(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);if(c>=0)s++;else s--;}return Math.abs(s)===4};
const shrinkPoly=(q,f)=>{const cx=q.reduce((s,p)=>s+p[0],0)/4,cy=q.reduce((s,p)=>s+p[1],0)/4;return q.map(([x,y])=>[cx+(x-cx)*f,cy+(y-cy)*f]);};
function rasterStats(pred,truth){ // coverage = |truth ∩ pred|/|truth| ; iou ; extra = |pred \ truth|/|truth|
  const P=pred.map(p=>[p[0]*W,p[1]*H]),T=truth.map(p=>[p[0]*W,p[1]*H]); let t=0,p=0,both=0,safe=0,safeIn=0; const SF=shrinkPoly(T,0.92);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const it=inside(T,x+.5,y+.5),ip=inside(P,x+.5,y+.5);const isf=inside(SF,x+.5,y+.5);if(it)t++;if(ip)p++;if(it&&ip)both++;if(isf){safe++;if(ip)safeIn++;}}
  return {cov:both/t,iou:both/(t+p-both),extra:(p-both)/t,safe:safeIn/safe};}
let n=0,det=0,good=0; const by={}; const rows=[];
for(const g of gt){ const res=S.detectQuad(new Uint8ClampedArray(fs.readFileSync(`${__dirname}/frame${g.i}.rgba`)),W,H); n++;
  const st=res.quad?rasterStats(res.quad,g.gt):{cov:0,iou:0,extra:0};
  const okq=res.ok&&st.safe>=0.995&&st.extra<=0.15; if(res.ok)det++; if(okq)good++;
  const k=g.card; by[k]=by[k]||{n:0,g:0}; by[k].n++; if(okq)by[k].g++;
  if(!okq) rows.push(`${g.i} ${g.card}/${g.table} ${res.ok?'':'REJECT:'+res.why} safe=${st.safe.toFixed(3)} cov=${st.cov.toFixed(3)} iou=${st.iou.toFixed(3)} extra=${st.extra.toFixed(3)}`);}
console.log(`detected ${det}/${n} | good (content fully inside, <=15% extra background): ${good}/${n}`);
console.log(Object.entries(by).map(([k,v])=>`${k}: ${v.g}/${v.n}`).join('  '));
if(process.argv[3]) console.log(rows.join('\n'));
