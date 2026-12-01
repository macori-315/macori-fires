// End-to-end benchmark of the business-card reader (production mode) with Playwright.
// Serve the app (python3 -m http.server 8765), generate cards with gen_cards.py in this folder, then:
//   node run_bench.js http://localhost:8765/ photo results.json 3     (or `flat`)
const { chromium } = require('playwright');
const fs=require('fs');
const [,, base, prefix, outFile, conc='3'] = process.argv;
const S=__dirname; const meta=JSON.parse(fs.readFileSync(S+'/meta.json'));
const sq=s=>(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9@.]/g,'');
const lev=(a,b)=>{const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length]};
const digits=s=>(s||'').replace(/\D/g,'');
const stripHon=s=>{let x=s||'',y;do{y=x;x=x.replace(/^\s*(dr|prof|ing|mr|mrs|ms|dipl|mag|eng)\.?[\s-]*/i,'')}while(x!==y);return x};
function judge(field,out,m){
  if(!out) return 'empty';
  if(field==='phone'){const o=digits(out);return m.phones.some(p=>{const e=digits(p);return o.slice(-8)===e.slice(-8)&&o.length>=e.length-3&&o.length<=e.length+3})?'exact':(m.phones.some(p=>digits(p).slice(-6)===o.slice(-6))?'close':'wrong')}
  const exp=field==='name'?stripHon(m.name):m[field]; const a=sq(field==='name'?stripHon(out):out), e=sq(exp);
  const d=lev(a,e); if(d===0) return 'exact'; if(d<=Math.max(2,Math.round(e.length*.12))) return 'close';
  return 'wrong';
}
(async()=>{
 const b=await chromium.launch(); const jobs=[]; for(const m of meta) jobs.push(m);
 const results=[]; let idx=0;
 async function worker(){
  const c=await b.newContext({viewport:{width:1024,height:900},serviceWorkers:'block'}); const p=await c.newPage();
  while(true){ const k=idx++; if(k>=jobs.length) break; const m=jobs[k];
   await p.goto(base+'?k='+k+'&t='+Date.now()+'#lead'); await p.waitForTimeout(400);
   await p.evaluate(()=>{['name','company','title','email','phone'].forEach(f=>document.getElementById(f).value='')});
   const t0=Date.now();
   await (await p.$('input[type=file]')).setInputFiles(`${S}/${prefix}${m.i}.jpg`);
   try{ await p.waitForFunction(()=>/Done|Could not|failed/.test(document.querySelector('#scanMsg')?.textContent||''),null,{timeout:180000}); }catch(e){}
   const v=await p.evaluate(()=>Object.fromEntries(['name','company','title','email','phone'].map(f=>[f,document.getElementById(f).value])));
   const r={i:m.i,layout:m.layout,ms:Date.now()-t0,out:v,res:{}};
   for(const f of ['name','company','title','email','phone']){ let j=judge(f,v[f],m);
     if(j==='wrong'){ // misrouted?
       for(const g of ['name','company','title','email']) if(g!==f && v[f] && judge(g,v[f],m)!=='wrong'){ j='misrouted->'+g; break; } }
     r.res[f]=j; }
   results.push(r);
  }
  await c.close();
 }
 await Promise.all(Array.from({length:+conc},worker));
 results.sort((a,b)=>a.i-b.i); fs.writeFileSync(outFile,JSON.stringify(results,null,1));
 const tally={}; for(const f of ['name','company','title','email','phone']){tally[f]={};}
 for(const r of results) for(const f in r.res){const k=r.res[f].startsWith('misrouted')?'misrouted':r.res[f]; tally[f][k]=(tally[f][k]||0)+1;}
 console.log(prefix,'n=',results.length,'avg s/card',(results.reduce((s,r)=>s+r.ms,0)/results.length/1000).toFixed(1));
 for(const f in tally) console.log(f.padEnd(8),JSON.stringify(tally[f]));
 const perfect=results.filter(r=>Object.values(r.res).every(x=>x==='exact'||x==='close')).length;
 console.log('cards with ALL 5 fields ok (exact/close):',perfect,'/',results.length);
 await b.close();
})();
