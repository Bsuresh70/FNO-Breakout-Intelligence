const $=id=>document.getElementById(id), state={symbols:[],cache:{},signals:[],trades:[],trainingTrades:[],testTrades:[],summary:[]};
const api=async p=>{let r=await fetch("/api/market?"+new URLSearchParams(p)),j=await r.json();if(!r.ok)throw Error(j.error||"Data request failed");return j};
const institutionalApi=async()=>{let r=await fetch("/api/institutional"),j=await r.json();if(!r.ok)throw Error(j.error||"Institutional data unavailable");return j};
function renderInstitutional(d){const el=$("instpanel");if(!el)return;if(!d?.available){el.innerHTML="<p class=\"muted\">Institutional reports are currently unavailable. Technical scan continues without this adjustment.</p>";return}const cash=d.cash?.latest||{},f=d.derivatives?.summary?.FII||{},di=d.derivatives?.summary?.DII||{},fmt=v=>v==null?"—":Number(v).toLocaleString("en-IN",{maximumFractionDigits:2}),row=(name,x)=>`<tr><td>${name}</td><td>${fmt(x?.buy)}</td><td>${fmt(x?.sell)}</td><td>${fmt(x?.net)}</td></tr>`,cashNet=(x,k="FII/FPI")=>x?.[k]?.net==null?"—":fmt(x[k].net);el.innerHTML=`<div class="tablewrap"><table><thead><tr><th>Cash segment · ₹ Cr</th><th>Buy</th><th>Sell</th><th>Net</th></tr></thead><tbody>${row("FII/FPI",cash["FII/FPI"]||cash.FII)}${row("DII",cash.DII)}</tbody></table></div><div class="tablewrap"><table><thead><tr><th>Participant F&O · latest EOD</th><th>Index futures long</th><th>Index futures short</th><th>Stock futures long</th><th>Stock futures short</th></tr></thead><tbody><tr><td>FII</td><td>${fmt(f.indexFuturesLong)}</td><td>${fmt(f.indexFuturesShort)}</td><td>${fmt(f.stockFuturesLong)}</td><td>${fmt(f.stockFuturesShort)}</td></tr><tr><td>DII</td><td>${fmt(di.indexFuturesLong)}</td><td>${fmt(di.indexFuturesShort)}</td><td>${fmt(di.stockFuturesLong)}</td><td>${fmt(di.stockFuturesShort)}</td></tr></tbody></table></div><p class="muted">Cash report: ${d.cash?.latest?.date||"unavailable"} · Derivatives report: ${d.derivatives?.summary?.latestDate||"unavailable"} · ${d.derivatives?.summary?.availableDays||0} sessions loaded. FII index-futures L/S: ${f.indexLongShortRatio??"—"}. FII cash net 5D/10D: ${cashNet(d.cash?.summary5D)}/${cashNet(d.cash?.summary10D)} ₹ Cr; DII cash net 5D/10D: ${cashNet(d.cash?.summary5D,"DII")}/${cashNet(d.cash?.summary10D,"DII")} ₹ Cr. This is delayed/EOD positioning, not live flow.</p>`;}
function institutionalAdjustment(x,d){if(!d?.available)return 0;let n=0,c=d.cash?.latest||{},fii=c["FII/FPI"]||c.FII||{},dii=c.DII||{};if(Number.isFinite(+fii.net))n+=(+fii.net>0?2:+fii.net<0?-2:0);if(Number.isFinite(+dii.net))n+=(+dii.net>0?1:+dii.net<0?-1:0);let f=d.derivatives?.summary?.FII;if(f&&Number.isFinite(+f.indexFuturesLong)&&Number.isFinite(+f.indexFuturesShort)){let ratio=+f.indexLongShortRatio;if(ratio>=1.15)n+=4;else if(ratio<=.85)n-=4;}let hist=d.derivatives?.history||[],window5=hist.slice(-5);if(window5.length>=2){let first=window5[0].FII||{},last=window5.at(-1).FII||{},firstNet=(first.stockFuturesLong||0)-(first.stockFuturesShort||0),lastNet=(last.stockFuturesLong||0)-(last.stockFuturesShort||0),change=lastNet-firstNet;n+=change>0?2:change<0?-2:0;}return Math.max(-8,Math.min(8,n));}
const esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const f=(x,n=2)=>Number.isFinite(+x)?(+x).toFixed(n):"—",pc=x=>(x>=0?"+":"")+f(x)+"%";
function page(p){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===p));document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x.dataset.page===p));$("heading").textContent={dash:"Market overview",scan:"Live F&O scanner",test:"Backtesting laboratory",rules:"Signal methodology"}[p]}
document.querySelectorAll("nav button").forEach(b=>b.onclick=()=>page(b.dataset.page));document.querySelectorAll("[data-jump]").forEach(b=>b.onclick=()=>page(b.dataset.jump));
async function universe(){let x=await api({type:"universe"});state.symbols=x.symbols;$("univ").textContent=x.count;$("status").textContent="● NSE UNIVERSE READY";$("status").style.color="#59dfb4";return x}
function ema(a,p){let k=2/(p+1),v=a[0];return a.map((x,i)=>(v=i?x*k+v*(1-k):x))}
function rsi(a,p=14){let o=Array(a.length).fill(null),g=0,l=0;for(let i=1;i<=p;i++){let d=a[i]-a[i-1];g+=Math.max(d,0);l+=Math.max(-d,0)}g/=p;l/=p;o[p]=g===0&&l===0?50:l===0?100:100-100/(1+g/l);for(let i=p+1;i<a.length;i++){let d=a[i]-a[i-1];g=(g*(p-1)+Math.max(d,0))/p;l=(l*(p-1)+Math.max(-d,0))/p;o[i]=g===0&&l===0?50:l===0?100:100-100/(1+g/l)}return o}
function atr(a,i){let z=[];for(let k=Math.max(1,i-13);k<=i;k++)z.push(Math.max(a[k].high-a[k].low,Math.abs(a[k].high-a[k-1].close),Math.abs(a[k].low-a[k-1].close)));return z.reduce((x,y)=>x+y,0)/Math.max(1,z.length)}
function directionalMovement(a,i,p=14){let tr=0,plus=0,minus=0;for(let k=Math.max(1,i-p+1);k<=i;k++){let up=a[k].high-a[k-1].high,dn=a[k-1].low-a[k].low;tr+=Math.max(a[k].high-a[k].low,Math.abs(a[k].high-a[k-1].close),Math.abs(a[k].low-a[k-1].close));if(up>dn&&up>0)plus+=up;if(dn>up&&dn>0)minus+=dn}return {plusDI:tr?100*plus/tr:0,minusDI:tr?100*minus/tr:0}}
function adx(a,i,p=14){if(i<p*2)return 0;let dx=[];for(let end=i-p+1;end<=i;end++){let tr=0,plus=0,minus=0;for(let k=end-p+1;k<=end;k++){let up=a[k].high-a[k-1].high,dn=a[k-1].low-a[k].low;tr+=Math.max(a[k].high-a[k].low,Math.abs(a[k].high-a[k-1].close),Math.abs(a[k].low-a[k-1].close));if(up>dn&&up>0)plus+=up;if(dn>up&&dn>0)minus+=dn}let pdi=tr?100*plus/tr:0,mdi=tr?100*minus/tr:0;dx.push(pdi+mdi?100*Math.abs(pdi-mdi)/(pdi+mdi):0)}return dx.reduce((x,y)=>x+y,0)/dx.length}
function makeBenchmarkMap(rows){let out={};if(!rows||rows.length<55)return out;let c=rows.map(x=>x.close),e50=ema(c,50);for(let i=50;i<rows.length;i++)out[rows[i].date]={ret20:(c[i]/c[i-20]-1)*100,ret10:(c[i]/c[i-9]-1)*100,up:c[i]>e50[i]};return out}
function macdCalc(c,i){const e12=ema(c.slice(0,i+1),12),e26=ema(c.slice(0,i+1),26),line=e12.map((v,k)=>v-e26[k]),signal=ema(line,9);return {line:line.at(-1),signal:signal.at(-1),hist:line.at(-1)-signal.at(-1),prevHist:line.at(-2)-signal.at(-2)}}
function flowIndicators(a,i){let start=Math.max(1,i-19),obv=0,cmfNum=0,cmfDen=0,plus=0,minus=0,typVol=0,rawVol=0,obvRecent=0;for(let k=start;k<=i;k++){let x=a[k],p=a[k-1],sgn=Math.sign(x.close-p.close);obv+=sgn*x.volume;if(k>=i-4)obvRecent+=sgn*x.volume;let span=Math.max(x.high-x.low,1e-9),mfm=((x.close-x.low)-(x.high-x.close))/span;cmfNum+=mfm*x.volume;cmfDen+=x.volume;let tp=(x.high+x.low+x.close)/3,flow=tp*x.volume;if(k>=Math.max(1,i-13)){typVol+=flow;if(tp>((p.high+p.low+p.close)/3))plus+=flow;else minus+=flow}rawVol+=x.volume}let mfi=plus===0&&minus===0?50:minus===0?100:100-(100/(1+(plus/minus)));let c=a.slice(Math.max(0,i-19),i+1).map(x=>x.close),mid=c.reduce((s,v)=>s+v,0)/c.length,sd=Math.sqrt(c.reduce((s,v)=>s+(v-mid)**2,0)/c.length),upper=mid+2*sd,lower=mid-2*sd;return {cmf:cmfDen?cmfNum/cmfDen:0,obvRising:obvRecent>0,mfi,bbPercent:upper>lower?(a[i].close-lower)/(upper-lower):.5,bbWidth:mid?(upper-lower)/mid:0}}
function supertrendState(a,i,p=10,m=3){if(i<p+2)return {bull:false,line:null};let tr=[],pc=[];for(let k=1;k<=i;k++)tr.push(Math.max(a[k].high-a[k].low,Math.abs(a[k].high-a[k-1].close),Math.abs(a[k].low-a[k-1].close)));let band=null,dir=1,finalU=0,finalL=0;for(let k=p;k<=i;k++){let av=tr.slice(k-p,k).reduce((s,x)=>s+x,0)/p,mid=(a[k].high+a[k].low)/2,u=mid+m*av,l=mid-m*av;if(k===p){finalU=u;finalL=l;dir=a[k].close>=mid?1:-1}else{finalU=u<finalU||a[k-1].close>finalU?u:finalU;finalL=l>finalL||a[k-1].close<finalL?l:finalL;if(dir===1&&a[k].close<finalL)dir=-1;else if(dir===-1&&a[k].close>finalU)dir=1}band=dir===1?finalL:finalU}return {bull:dir===1,line:band}}
function sig(a,i,opt={}){
let lb=opt.lb||20,vm=opt.vm||1.5;if(i<Math.max(lb,50)+2)return null;
let c=a.map(x=>x.close),e20=ema(c,20),e50=ema(c,50),rr=rsi(c),prior=a.slice(i-lb,i);
let res=Math.max(...prior.map(x=>x.high)),sup=Math.min(...prior.map(x=>x.low));
let base=a.slice(i-20,i).reduce((s,x)=>s+x.volume,0)/20,vr=base?a[i].volume/base:0;
let turn=a.slice(i-20,i).reduce((s,x)=>s+x.close*x.volume,0)/20/1e7,r=rr[i];
let ret20=(c[i]/c[i-20]-1)*100,ret10=(c[i]/c[i-9]-1)*100,distUp=(c[i]/res-1)*100,distDown=(c[i]/sup-1)*100;
if(turn<(opt.turn||0))return null;
let direction="",cat="",dist=0,ret=ret20,level=0;
let tr=atr(a,i),bar=a[i],span=Math.max(0.000001,bar.high-bar.low),closePos=(bar.close-bar.low)/span,extension=Math.abs(c[i]-e20[i])/Math.max(tr,0.000001),strength=adx(a,i),bm=opt.benchmarkMap?.[a[i].date],rs20=bm?ret20-bm.ret20:null,rs10=bm&&Number.isFinite(bm.ret10)?ret10-bm.ret10:null,marketUp=bm?bm.up:null;
let last10=a.slice(i-9,i+1),positiveDays10=last10.filter((x,k)=>k>0&&x.close>last10[k-1].close).length,avgVol10=last10.reduce((v,x)=>v+x.volume,0)/10,prev10=a.slice(i-19,i-9),avgVolPrev10=prev10.reduce((v,x)=>v+x.volume,0)/10,volTrend10=avgVolPrev10?avgVol10/avgVolPrev10:0,high10=Math.max(...last10.map(x=>x.high)),low10=Math.min(...last10.map(x=>x.low)),rangePos10=high10>low10?(c[i]-low10)/(high10-low10):0;
let longBreak=c[i]>res+0.10*tr,shortBreak=c[i]<sup-0.10*tr;
let mc=macdCalc(c,i),flow=flowIndicators(a,i),st=supertrendState(a,i),di=directionalMovement(a,i),atrPct=tr/c[i]*100,atrBase=a.slice(i-20,i).map((_,k)=>atr(a,i-20+k)).filter(Number.isFinite),atrExpansion=atrBase.length?tr>(atrBase.reduce((s,v)=>s+v,0)/atrBase.length):false;
let indicatorChecks={macd:mc.hist>0&&mc.hist>mc.prevHist,supertrend:st.bull,emaAlignment:c[i]>e20[i]&&e20[i]>e50[i],adxDirectional:strength>=20&&di.plusDI>di.minusDI,cmf:flow.cmf>0,mfi:flow.mfi>50,bollinger:flow.bbPercent>.8&&flow.bbPercent<1.15,obv:flow.obvRising,atrExpansion,closeStrength:closePos>=.70,relativeStrength:rs20===null?null:rs20>0};
let mandatoryPass=indicatorChecks.macd&&indicatorChecks.supertrend&&indicatorChecks.emaAlignment&&indicatorChecks.adxDirectional;
let optionalChecks=["cmf","mfi","bollinger","obv","atrExpansion","closeStrength","relativeStrength"].filter(k=>indicatorChecks[k]===true).length;
let indicatorCount=Object.values(indicatorChecks).filter(Boolean).length;
let technicalScore=Math.round((indicatorChecks.macd?15:0)+(indicatorChecks.supertrend?15:0)+(indicatorChecks.emaAlignment?15:0)+(indicatorChecks.adxDirectional?15:0)+(indicatorChecks.cmf?7:0)+(indicatorChecks.mfi?6:0)+(indicatorChecks.bollinger?6:0)+(indicatorChecks.obv?7:0)+(indicatorChecks.atrExpansion?5:0)+(indicatorChecks.closeStrength?5:0)+(indicatorChecks.relativeStrength===true?4:0));
if(longBreak&&mandatoryPass&&optionalChecks>=3&&vr>=vm&&c[i]>e20[i]&&e20[i]>e50[i]&&r>=54&&r<=72&&ret20>0&&ret10>0&&positiveDays10>=5&&closePos>=0.65&&extension<=2.5&&strength>=18&&(rs20===null||rs20>0)&&(rs10===null||rs10>0)&&(marketUp===null||marketUp)){direction="LONG";cat="CONFIRMED";dist=distUp;level=res}
else if(distUp>=-3&&distUp<=0&&c[i]>e20[i]&&r>=48&&ret20>0&&ret10>0){direction="LONG";cat="NEAR";dist=distUp;level=res}
else if(distUp>=-8&&distUp< -3&&c[i]>e20[i]&&r>=50&&ret20>0&&ret10>0){direction="LONG";cat="EARLY";dist=distUp;level=res}
if(!direction)return null;
let trendScore=(c[i]>e20[i]&&e20[i]>e50[i])?20:10;
let rsScore=rs20===null?8:(rs20>=3?15:rs20>0?10:0);
let breakoutScore=cat==="CONFIRMED"?(closePos>=.75?20:16):cat==="NEAR"?12:6;
let volScore=vr>=2.5?15:vr>=vm?12:vr>=1.1?6:0;
let momentumScore=(r>=55&&r<=68)?15:9;
let regimeScore=bm?(bm.up?10:0):5;
let strengthScore=strength>=25?5:strength>=20?4:2;
let score=Math.min(100,trendScore+rsScore+breakoutScore+volScore+momentumScore+regimeScore+strengthScore+Math.round(indicatorCount/11*8));
let recent=a.slice(i-10,i),entry=c[i],range=1.5*tr,stop,target,risk;
if(direction==="LONG"){let swing=Math.min(...recent.map(x=>x.low));stop=Math.min(entry*.995,Math.max(swing,entry-range));risk=Math.max(entry-stop,entry*.005);stop=entry-risk;target=entry+2*risk}


return {symbol:opt.symbol||"",date:a[i].date,cat,direction,score,technicalScore,ltp:c[i],res,sup,level,dist,vr,r,adx:strength,plusDI:di.plusDI,minusDI:di.minusDI,rs20,ret10,rs10,positiveDays10,volTrend10,rangePos10,high10,low10,entry,stop,target,turn,macdHist:mc.hist,supertrend:st.bull?"BULLISH":"BEARISH",cmf:flow.cmf,mfi:flow.mfi,bbPercent:flow.bbPercent,obvTrend:flow.obvRising?"RISING":"FALLING",atrPct,atrExpansion,indicatorCount,indicatorChecks,mandatoryPass,optionalChecks};
}
function indiaDateTime(){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {date:p.year+"-"+p.month+"-"+p.day,minutes:Number(p.hour)*60+Number(p.minute)}}
function latestCompletedIndex(rows){if(!rows?.length)return -1;const now=indiaDateTime(),last=rows.length-1;/* NSE cash-market daily candle is treated as complete only after a 15:35 IST safety buffer. */return rows[last].date===now.date&&now.minutes<15*60+35?last-1:last}
function auditLatest(a,opt={}){
let z={shortHistory:0,illiquid:0,lowVolume:0,noPriceBreak:0,trendMismatch:0,rsiMismatch:0,qualified:0};
let i=a.length-1;if(i<52){z.shortHistory++;return z}
let c=a.map(x=>x.close),e20=ema(c,20),e50=ema(c,50),rr=rsi(c),prior=a.slice(i-(opt.lb||20),i);
let hi=Math.max(...prior.map(x=>x.high)),lo=Math.min(...prior.map(x=>x.low));
let base=a.slice(i-20,i).reduce((v,x)=>v+x.volume,0)/20,vr=base?a[i].volume/base:0;
let turn=a.slice(i-20,i).reduce((v,x)=>v+x.close*x.volume,0)/20/1e7;
let up=c[i]>hi,down=c[i]<lo,trendUp=c[i]>e20[i]&&e20[i]>e50[i],trendDn=c[i]<e20[i]&&e20[i]<e50[i];
let r=rr[i],momUp=r>=50&&r<=75&&(c[i]/c[i-20]-1)>0,momDn=r>=25&&r<=50&&(c[i]/c[i-20]-1)<0;
if(turn<(opt.turn||0))z.illiquid++;
if(vr<(opt.vm||1.5))z.lowVolume++;
if(!up&&!down)z.noPriceBreak++;
if(!(trendUp||trendDn))z.trendMismatch++;
if(!(momUp||momDn))z.rsiMismatch++;
if(turn>=(opt.turn||0)&&vr>=(opt.vm||1.5)&&((up&&trendUp&&momUp)||(down&&trendDn&&momDn)))z.qualified++;
return z;
}
async function history(s,from,to){let key=s+"|"+from+"|"+to;if(state.cache[key])return state.cache[key];let x=await api({type:"history",symbol:s,from,to});state.cache[key]=x.rows;return x.rows}
async function enrichNews(rows){
 const targets=rows.filter(x=>x.cat==="CONFIRMED");
 for(let i=0;i<targets.length;i+=10){
  const batch=targets.slice(i,i+10);
  await Promise.all(batch.map(async x=>{
   try{
    const raw=await fetch("/api/news?"+new URLSearchParams({symbol:x.symbol}));
    if(!raw.ok)throw Error("News feed HTTP "+raw.status);
    const feed=await raw.json(),n=feed.results?.[x.symbol]||{articles:[]};
    x.newsArticles=n.articles||[];x.newsCheckedAt=n.checkedAt||feed.generatedAt;
    const ai=await fetch("/api/ai-news?"+new URLSearchParams({symbol:x.symbol,direction:x.direction,articles:JSON.stringify(x.newsArticles)}));
    const assessment=await ai.json();
    if(!ai.ok)throw Error(assessment.error||"AI news analysis failed");
    x.aiNews=assessment;x.newsSentiment=assessment.sentiment;x.newsReasons=[assessment.rationale||assessment.summary||""];
    const aligned=(x.direction==="LONG"&&assessment.sentiment==="POSITIVE")||(x.direction==="SHORT"&&assessment.sentiment==="NEGATIVE");
    const quality=["HIGH","MEDIUM"].includes(assessment.relevance)&&["CONFIRMED","LIKELY"].includes(assessment.company_match)&&["MATERIAL","MODERATE"].includes(assessment.impact)&&assessment.confidence>=70;
    x.newsDecision=aligned&&quality?"ALIGNED":assessment.sentiment==="MIXED"?"MIXED":assessment.sentiment==="POSITIVE"||assessment.sentiment==="NEGATIVE"?"CONFLICT":"UNCONFIRMED";
   }catch(e){x.newsSentiment="UNAVAILABLE";x.newsDecision="UNAVAILABLE";x.newsArticles=x.newsArticles||[];x.newsReasons=[e.message]}
  }));
 }
}

const OWN_KEY="fno_ownership_v18";
function parseOwnershipCsv(text){const lines=text.replace(/^\\uFEFF/,"").trim().split(/\\r?\\n/);if(lines.length<3)throw Error("CSV must contain a header and at least two quarterly rows.");const parse=line=>{let a=[],v="",q=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(q&&line[i+1]==='"'){v+='"';i++}else q=!q}else if(ch===","&&!q){a.push(v.trim());v=""}else v+=ch}a.push(v.trim());return a};const h=parse(lines[0]).map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,""));const col=(...names)=>h.findIndex(x=>names.includes(x));const ix={symbol:col("symbol","nsecode","ticker"),period:col("period","quarter","periodend","asofdate"),fii:col("fiipct","fiipercent","fiiholdingpct","fpipct"),dii:col("diipct","diipercent","diiholdingpct"),shares:col("totalshares","sharesoutstanding","totalnumberofshares")};if(Object.values(ix).some(x=>x<0))throw Error("Required columns: symbol, period, fii_pct, dii_pct, total_shares.");const out=[];for(const line of lines.slice(1)){if(!line.trim())continue;const r=parse(line),n=k=>Number(String(r[ix[k]]||"").replace(/,/g,""));const row={symbol:String(r[ix.symbol]||"").trim().toUpperCase(),period:String(r[ix.period]||"").trim(),fii:n("fii"),dii:n("dii"),shares:n("shares")};if(!row.symbol||!row.period||![row.fii,row.dii,row.shares].every(Number.isFinite)||row.fii<0||row.dii<0||row.fii>100||row.dii>100||row.shares<=0)continue;out.push(row)}if(!out.length)throw Error("No valid rows found. Check the CSV column names and values.");return out}
function ownershipRows(data,signals){const by={};for(const r of data)(by[r.symbol]??=[]).push(r);const ltp=Object.fromEntries(signals.map(x=>[x.symbol,x.ltp]));return Object.entries(by).map(([symbol,a])=>{a.sort((x,y)=>x.period.localeCompare(y.period));const latest=a.at(-1),prev=a.at(-2);if(!prev)return {symbol,period:latest.period,warning:"Only one quarter uploaded"};const fiiSharesNow=latest.shares*latest.fii/100,fiiSharesPrev=prev.shares*prev.fii/100,diiSharesNow=latest.shares*latest.dii/100,diiSharesPrev=prev.shares*prev.dii/100,price=ltp[symbol]||null,fiiDelta=fiiSharesNow-fiiSharesPrev,diiDelta=diiSharesNow-diiSharesPrev;return {symbol,period:prev.period+" → "+latest.period,fiiPrev:prev.fii,fiiNow:latest.fii,fiiDelta:latest.fii-prev.fii,diiPrev:prev.dii,diiNow:latest.dii,diiDelta:latest.dii-prev.dii,fiiValue:price===null?null:fiiDelta*price/1e7,diiValue:price===null?null:diiDelta*price/1e7,fiiSharesDelta:fiiDelta,diiSharesDelta:diiDelta,price}}).sort((a,b)=>(b.fiiDelta||0)-(a.fiiDelta||0))}
function renderOwnership(){const panel=$("ownershippanel"),status=$("ownershipstatus");if(!panel)return;const data=state.ownership||[];if(!data.length){panel.innerHTML="No quarterly ownership file loaded.";return}const rows=ownershipRows(data,state.signals),fmt=x=>x==null?"—":Number(x).toLocaleString("en-IN",{maximumFractionDigits:2}),badge=x=>x>0?"ACCUMULATING":x<0?"REDUCING":"UNCHANGED";panel.innerHTML=`<table><thead><tr><th>Symbol</th><th>Quarter comparison</th><th>FII prev</th><th>FII latest</th><th>FII Δ pp</th><th>FII value Δ ₹ Cr*</th><th>DII Δ pp</th><th>DII value Δ ₹ Cr*</th><th>FII status</th><th>DII status</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.symbol)}</td><td>${esc(x.period)}</td><td>${fmt(x.fiiPrev)}</td><td>${fmt(x.fiiNow)}</td><td>${fmt(x.fiiDelta)}</td><td>${fmt(x.fiiValue)}</td><td>${fmt(x.diiDelta)}</td><td>${fmt(x.diiValue)}</td><td>${x.warning||badge(x.fiiDelta)}</td><td>${x.warning||badge(x.diiDelta)}</td></tr>`).join("")}</tbody></table><p class="muted">*Estimated current-price value of change in reported institutional share count, using latest uploaded shares outstanding and latest scanner LTP. Not actual FII/DII transaction value. Values are unavailable when the stock was not in the latest scan.</p>`;if(status)status.textContent="Loaded "+data.length+" quarterly rows across "+rows.length+" symbols. Latest comparison is shown per symbol."}
function ownershipTemplate(){const csvText="symbol,period,fii_pct,dii_pct,total_shares\\n";const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csvText],{type:"text/csv"}));a.download="FNO_Quarterly_Ownership_Template.csv";a.click();URL.revokeObjectURL(a.href)}
function table(rows){if(!rows.length)return '<div class="empty">No qualifying signals. The scanner does not force trades.</div>';return `<table><thead><tr><th>Symbol</th><th>Direction</th><th>Signal</th><th>Score</th><th>LTP</th><th>Breakout level</th><th>Distance</th><th>Volume</th><th>RSI</th><th>ADX</th><th>+DI</th><th>-DI</th><th>Tech score</th><th>MACD hist</th><th>Supertrend</th><th>CMF20</th><th>MFI14</th><th>BB %B</th><th>OBV trend</th><th>ATR %</th><th>Tech checks</th><th>RS vs NIFTYBEES</th><th>10D return</th><th>10D positive days</th><th>10D volume trend</th><th>GIFT Nifty gap</th><th>Institutional adj.</th><th>Entry</th><th>Stop</th><th>Target</th><th>News confirmation</th><th>News headline / source</th><th>Date</th></tr></thead><tbody>${rows.map(x=>`<tr><td class="sym">${x.symbol}</td><td>${x.direction}</td><td><span class="tag ${x.cat.toLowerCase()}">${x.cat}</span></td><td>${x.score}</td><td>${f(x.ltp)}</td><td>${f(x.level)}</td><td>${pc(x.dist)}</td><td>${f(x.vr)}×</td><td>${f(x.r,1)}</td><td>${f(x.adx,1)}</td><td>${f(x.plusDI,1)}</td><td>${f(x.minusDI,1)}</td><td>${x.technicalScore??"—"}/100</td><td>${f(x.macdHist,3)}</td><td>${x.supertrend||"—"}</td><td>${f(x.cmf,2)}</td><td>${f(x.mfi,1)}</td><td>${f(x.bbPercent,2)}</td><td>${x.obvTrend||"—"}</td><td>${f(x.atrPct,2)}%</td><td>${x.indicatorCount??"—"}/11 (${x.mandatoryPass?"4/4 core":"core fail"})</td><td>${x.rs20===null?"N/A":pc(x.rs20)}</td><td>${pc(x.ret10)}</td><td>${x.positiveDays10}/9</td><td>${f(x.volTrend10,2)}×</td><td>${x.giftGapPct==null?"N/A":pc(x.giftGapPct)}</td><td>${x.institutionalAdjustment==null?"—":(x.institutionalAdjustment>0?"+":"")+x.institutionalAdjustment}</td><td>${f(x.entry)}</td><td>${f(x.stop)}</td><td>${f(x.target)}</td><td><span class="tag ${(x.newsDecision||"unchecked").toLowerCase()}">${x.cat==="CONFIRMED"?(x.newsDecision||"PENDING"):"WATCHLIST"}</span></td><td>${x.newsArticles?.[0]?('<a class="news-link" href="'+esc(x.newsArticles[0].link)+'" target="_blank" rel="noopener noreferrer">'+esc(x.newsArticles[0].title)+'</a><small class="news-meta">'+esc(x.newsArticles[0].source||"Google News")+' · '+esc((x.newsArticles[0].publishedAt||"").slice(0,10))+'</small>'):(x.cat==="CONFIRMED"?"No matching recent headline":"Not checked")}</td><td>${x.date}</td></tr>`).join("")}</tbody></table>`}
function csv(rows,name){if(!rows.length)return;let keys=Object.keys(rows[0]),q=v=>'"'+String(v==null?"":(typeof v==="object"?JSON.stringify(v):v)).replace(/"/g,'""')+'"',s=[keys.join(","),...rows.map(x=>keys.map(k=>q(x[k])).join(","))].join("\r\n"),a=document.createElement("a");a.href=URL.createObjectURL(new Blob([s],{type:"text/csv"}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
let tab="CONFIRMED";function draw(){let rows=state.signals.filter(x=>tab==="ALL"||(tab==="CONFIRMED"?(x.cat==="CONFIRMED"&&x.newsDecision==="ALIGNED"):x.cat===tab));$("scantable").innerHTML=table(rows);$("tableheading").textContent=tab==="ALL"?"All qualified signals":tab+" signals"}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("selected",x===b));draw()});
$("runscan").onclick=async()=>{let gift={available:false},inst={available:false};try{gift=await api({type:"gift"})}catch(e){gift={available:false,reason:e.message}}try{inst=await institutionalApi()}catch(e){inst={available:false,error:e.message}}state.gift=gift;state.institutional=inst;renderInstitutional(inst);let errs=[],auditTotals={shortHistory:0,illiquid:0,lowVolume:0,noPriceBreak:0,trendMismatch:0,rsiMismatch:0,qualified:0};$("scanerr").classList.add("hidden");$("runscan").disabled=true;try{if(!state.symbols.length)await universe();let syms=state.symbols.slice(0,+$("limit").value),from=new Date(Date.now()-260*86400000).toISOString().slice(0,10),to=new Date().toISOString().slice(0,10),done=0;state.signals=[];let benchmarkMap={};try{benchmarkMap=makeBenchmarkMap(await history("NIFTYBEES",from,to))}catch(e){console.warn("NIFTYBEES benchmark unavailable; using stock-only confirmation",e.message)}$("scanprogress").classList.remove("hidden");for(let i=0;i<syms.length;i+=2){await Promise.all(syms.slice(i,i+2).map(async s=>{try{let a=await history(s,from,to),opts={symbol:s,vm:+$("vm").value,turn:+$("turn").value,benchmarkMap};let lastIdx=latestCompletedIndex(a);if(lastIdx<0)return;let completed=a.slice(0,lastIdx+1);let au=auditLatest(completed,opts);for(let k in auditTotals)auditTotals[k]+=au[k];let x=sig(completed,completed.length-1,opts);if(x)state.signals.push(x)}catch(e){errs.push(s+": "+e.message)}}));done=Math.min(i+2,syms.length);$("scanmsg").textContent=`Scanning ${done}/${syms.length}`;$("scanpct").textContent=Math.round(done/syms.length*100)+"%";$("scanbar").style.width=(done/syms.length*100)+"%";await new Promise(r=>setTimeout(r,450))}
if(gift.available){for(const x of state.signals){x.giftGapPct=gift.changePct;if(gift.changePct<=-0.50){x.score=Math.max(0,x.score-15);if(x.cat==="CONFIRMED")x.cat="NEAR";x.giftImpact="NEGATIVE_GAP";}else if(gift.changePct>=0.50){x.score=Math.min(100,x.score+5);x.giftImpact="POSITIVE_GAP";}else{x.giftImpact="NEUTRAL";}}}for(const x of state.signals){x.institutionalAdjustment=institutionalAdjustment(x,inst);x.score=Math.max(0,Math.min(100,x.score+x.institutionalAdjustment));}if($("inststatus")){let cs=inst.cash?.latest||{},fs=inst.derivatives?.summary?.FII||{};$("inststatus").textContent=inst.available?`NSE institutional data · Cash ${inst.cash?.available?"available":"unavailable"} · F&O ${inst.derivatives?.available?"available":"unavailable"} · Report ${inst.derivatives?.summary?.latestDate||"—"} · FII index futures L/S ${fs.indexLongShortRatio??"—"}`:"Institutional data unavailable · "+(inst.error||inst.cash?.error||"NSE report unavailable");}await enrichNews(state.signals);renderOwnership();state.signals.sort((a,b)=>b.score-a.score||(b.ret10||0)-(a.ret10||0));$("nc").textContent=state.signals.filter(x=>x.cat==="CONFIRMED"&&x.newsDecision==="ALIGNED").length;$("nn").textContent=state.signals.filter(x=>x.cat==="NEAR").length;$("ne").textContent=state.signals.filter(x=>x.cat==="EARLY").length;$("breaks").textContent=$("nc").textContent;$("loaded").textContent=Object.keys(state.cache).length;$("last").textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if($("giftstatus")){ $("giftstatus").textContent=gift.available?`GIFT NIFTY ${f(gift.ltp)} (${pc(gift.changePct)}) · ${gift.changePct<=-0.5?"NEGATIVE GAP":gift.changePct>=0.5?"POSITIVE GAP":"NEUTRAL"}`:"GIFT NIFTY unavailable · "+(gift.reason||"configure Upstox token");$("giftstatus").className=gift.available?(gift.changePct<=-0.5?"warning":gift.changePct>=0.5?"positive":"muted"):"warning";}$("csvscan").disabled=!state.signals.length;draw();if(errs.length||!state.signals.length){$("scanerr").classList.remove("hidden");let auditText=`Signal audit (latest available daily candle):\nNo qualifying signal: ${state.signals.length===0}\nInsufficient history: ${auditTotals.shortHistory}\nBelow turnover threshold: ${auditTotals.illiquid}\nBelow volume multiple: ${auditTotals.lowVolume}\nNo close beyond 20-day range: ${auditTotals.noPriceBreak}\nTrend not aligned: ${auditTotals.trendMismatch}\nRSI/momentum not aligned: ${auditTotals.rsiMismatch}\nPassed core confirmed filters: ${auditTotals.qualified}`;$("scanerr").textContent=auditText+(errs.length?`\n\n${errs.length} symbols failed; omitted:\n`+errs.slice(0,20).join("\n"):"")} }catch(e){$("scanerr").classList.remove("hidden");$("scanerr").textContent=e.message}finally{$("runscan").disabled=false}};
$("csvscan").onclick=()=>csv(state.signals,"FNO_Live_Signals.csv");
function simulate(a,s,opt,from,to){
 let out=[],busy=-1,lastAllowed=-1;
 for(let k=0;k<a.length;k++)if(a[k].date<=to)lastAllowed=k;
 if(lastAllowed<0)return out;
 for(let i=55;i<lastAllowed;i++){
  if(a[i].date<from||a[i].date>to||i<=busy)continue;
  let x=sig(a,i,{...opt,symbol:s});
  if(!x||x.cat!=="CONFIRMED")continue;
  let en=i+1;if(en>lastAllowed)continue;
  let entry=a[en].open,dir="LONG";
  let signalRisk=x.ltp-x.stop;
  signalRisk=Math.max(signalRisk,x.ltp*0.005);
  if(!(signalRisk>0)||!Number.isFinite(signalRisk)||!(entry>0))continue;
  let stop=entry-signalRisk;
  let risk=dir==="LONG"?entry-stop:stop-entry;
  if(!(risk>0)||!Number.isFinite(risk))continue;
  let target=entry+2*risk;
  let ex=Math.min(lastAllowed,en+opt.hold-1),price=a[ex].close,why="TIME";
  for(let k=en;k<=ex;k++){
   let sh=a[k].low<=stop;
   let th=a[k].high>=target;
   if(sh){ex=k;price=stop;why="STOP";break}
   if(th){ex=k;price=target;why="TARGET";break}
  }
  let gross=(price-entry)/entry*100;
  out.push({symbol:s,direction:dir,signal:a[i].date,entryDate:a[en].date,exitDate:a[ex].date,entry:+entry.toFixed(2),stop:+stop.toFixed(2),target:+target.toFixed(2),exit:+price.toFixed(2),reason:why,netPct:+(gross-opt.cost).toFixed(3),rMultiple:+((price-entry)/risk).toFixed(2),score:x.score});
  busy=ex;
 }
 return out;
}
function stats(candidates,capital,risk,maxPositions=5){
 let eq=capital,peak=capital,dd=0,w=0,gp=0,gl=0,accepted=[],active=[],closed=[],skipped=0;
 let ts=[...candidates].sort((a,b)=>a.entryDate.localeCompare(b.entryDate)||(b.score||0)-(a.score||0)||a.symbol.localeCompare(b.symbol));
 function realise(p){
  eq+=p.pnl;closed.push(p);
  if(p.pnl>0){w++;gp+=p.pnl}else gl+=Math.abs(p.pnl);
  peak=Math.max(peak,eq);dd=Math.min(dd,(eq/peak-1)*100);
 }
 for(let t of ts){
  let expired=active.filter(p=>p.exitDate<t.entryDate);
  active=active.filter(p=>p.exitDate>=t.entryDate);
  expired.sort((a,b)=>a.exitDate.localeCompare(b.exitDate)).forEach(realise);
  if(active.length>=maxPositions){skipped++;continue}
  let perShare=Math.max(.01,Math.abs(t.entry-t.stop)),riskBudget=eq*(risk/100);
  let qty=Math.min(riskBudget/perShare,(eq*.20)/Math.max(.01,t.entry));
  if(!(qty>0)||!Number.isFinite(qty))continue;
  let p={...t,qty,pnl:qty*t.entry*t.netPct/100};
  active.push(p);accepted.push(p);
 }
 active.sort((a,b)=>a.exitDate.localeCompare(b.exitDate)||a.entryDate.localeCompare(b.entryDate));
 for(let p of active)realise(p);
 return {n:closed.length,win:closed.length?w/closed.length*100:0,ret:(eq/capital-1)*100,dd,pf:gl?gp/gl:(gp>0?99:0),eq,skipped,accepted:closed};
}
function walkForward(all,dates,optBase,paramSets,capital,risk,maxPositions=5){
 // Expanding-window walk-forward: minimum 60 trading sessions for training,
 // then non-overlapping 20-session OOS windows. Each fold is tuned on its
 // own past-only training window; each OOS window is simulated independently.
 const minTrain=60,testSize=20,folds=[],oos=[];
 if(dates.length<minTrain+testSize)return {folds,oos,aggregate:stats([],capital,risk,maxPositions),reason:"Need at least 80 trading sessions for walk-forward validation."};
 for(let testStart=minTrain;testStart+testSize<=dates.length;testStart+=testSize){
  const trainFrom=dates[0],trainTo=dates[testStart-1],testFrom=dates[testStart],testTo=dates[Math.min(dates.length-1,testStart+testSize-1)];
  let best=null,bestScore=-Infinity,bestTrainStats=null;
  for(const p of paramSets){
   const tr=all.flatMap(x=>simulate(x.a,x.s,{...optBase,...p},trainFrom,trainTo));
   const m=stats(tr,capital,risk,maxPositions);
   const score=Math.log(Math.max(.05,m.pf))*10+m.ret-.7*Math.abs(m.dd)+Math.min(m.n,150)*.02;
   if(score>bestScore){bestScore=score;best=p;bestTrainStats=m;}
  }
  if(!best)continue;
  // Include only signals on/after the OOS start; exits are capped at OOS end
  // by simulate(), so no position or P&L crosses a fold boundary.
  const trades=all.flatMap(x=>simulate(x.a,x.s,{...optBase,...best},testFrom,testTo));
  const m=stats(trades,capital,risk,maxPositions);
  const foldNo=folds.length+1;
  folds.push({fold:foldNo,trainFrom,trainTo,testFrom,testTo,parameters:best,train:bestTrainStats,test:m});
  oos.push(...m.accepted.map(t=>({...t,period:"WF OOS F"+foldNo})));
 }
 const aggregate=stats(oos,capital,risk,maxPositions);
 return {folds,oos:aggregate.accepted,aggregate,reason:folds.length?"":"No complete walk-forward folds could be formed."};
}
function gateReport(m,minTrades,minPF){
 return {trades:m.n,tradeGate:m.n>=minTrades,pfGate:m.pf>minPF,returnGate:m.ret>0,drawdownGate:m.dd>-20,passed:m.n>=minTrades&&m.pf>minPF&&m.ret>0&&m.dd>-20};
}
$("runbt").onclick=async()=>{
 let errors=[];
 $("bterr").classList.add("hidden");$("btout").classList.add("hidden");$("runbt").disabled=true;state.trades=[];state.trainingTrades=[];state.testTrades=[];state.summary=[];
 try{
  if(!state.symbols.length)await universe();
  let from=$("from").value,to=$("to").value||new Date().toISOString().slice(0,10);
  if(!from||from>=to)throw Error("End date must be after start date.");
  let syms=state.symbols.slice(0,+$("limit").value);
  let warm=new Date(new Date(from).getTime()-130*86400000).toISOString().slice(0,10);
  let all=[],done=0;$("btprogress").classList.remove("hidden");
  for(let i=0;i<syms.length;i+=2){
   await Promise.all(syms.slice(i,i+2).map(async s=>{
    try{let a=await history(s,warm,to);if(a.length>60)all.push({s,a})}
    catch(e){errors.push(s+": "+e.message)}
   }));
   done=Math.min(i+2,syms.length);$("btmsg").textContent="Loading historical bars "+done+"/"+syms.length;
   $("btpct").textContent=Math.round(done/syms.length*55)+"%";$("btbar").style.width=(done/syms.length*55)+"%";
   await new Promise(r=>setTimeout(r,180));
  }
  if(!all.length)throw Error("No usable historical prices downloaded. Try fewer symbols or a shorter period.");
  let benchmarkMap={};
  try{benchmarkMap=makeBenchmarkMap(await history("NIFTYBEES",warm,to))}
  catch(e){errors.push("NIFTYBEES benchmark unavailable: "+e.message)}
  let split=new Date(new Date(from).getTime()+(new Date(to)-new Date(from))*.70).toISOString().slice(0,10);
  let testFrom=new Date(new Date(split).getTime()+86400000).toISOString().slice(0,10);
  let hold=Math.min(20,Math.max(1,+$("hold").value)),cost=+$("cost").value,cap=+$("capital").value,risk=+$("risk").value;
  if(!(cap>0&&risk>0&&risk<=5&&cost>=0))throw Error("Check capital, risk (0–5%) and transaction cost inputs.");
  let optimise=$("tune").checked;
  let candidates=optimise?[{lb:20,vm:1.3},{lb:20,vm:1.5},{lb:20,vm:1.8},{lb:30,vm:1.3},{lb:30,vm:1.5},{lb:30,vm:1.8}]:[{lb:+$("lb").value,vm:+$("btvol").value}];
  let selected=null,selectedTrain=null,selectedStats=null,selectedScore=-Infinity;
  let diagnosticCandidate=null,diagnosticTrain=null,diagnosticStats=null,diagnosticScore=-Infinity;
  for(let c of candidates){
   let tr=all.flatMap(x=>simulate(x.a,x.s,{...c,hold,cost,turn:+$("turn").value,benchmarkMap},from,split))
    .sort((a,b)=>a.entryDate.localeCompare(b.entryDate)||(b.score||0)-(a.score||0));
   let tm=stats(tr,cap,risk,5),g=gateReport(tm,30,1.05);
   let score=Math.log(Math.max(.05,tm.pf))*10+tm.ret-.7*Math.abs(tm.dd)+Math.min(tm.n,150)*.02;
   if(score>diagnosticScore){diagnosticScore=score;diagnosticCandidate=c;diagnosticTrain=tr;diagnosticStats=tm}
   if(!g.passed)continue;
   if(score>selectedScore){selectedScore=score;selected=c;selectedTrain=tr;selectedStats=tm}
  }
  let trainingGate=!!selected;
  // If no candidate passes, retain the best training-only diagnostic candidate for display.
  // This never authorises or triggers an out-of-sample test run.
  if(!selected&&optimise&&diagnosticCandidate){selected=diagnosticCandidate;selectedTrain=diagnosticTrain;selectedStats=diagnosticStats;}
  if(!optimise){
   let c=candidates[0];
   selectedTrain=all.flatMap(x=>simulate(x.a,x.s,{...c,hold,cost,turn:+$("turn").value,benchmarkMap},from,split))
    .sort((a,b)=>a.entryDate.localeCompare(b.entryDate)||(b.score||0)-(a.score||0));
   selectedStats=stats(selectedTrain,cap,risk,5);selected=c;
   trainingGate=gateReport(selectedStats,30,1.05).passed;
  }
  let testStats=stats([],cap,risk,5),testGate={passed:false,tradeGate:false,pfGate:false,returnGate:false,drawdownGate:false};
  if(trainingGate&&selected){
   let testTrades=all.flatMap(x=>simulate(x.a,x.s,{...selected,hold,cost,turn:+$("turn").value,benchmarkMap},testFrom,to))
    .sort((a,b)=>a.entryDate.localeCompare(b.entryDate)||(b.score||0)-(a.score||0));
   testStats=stats(testTrades,cap,risk,5);testGate=gateReport(testStats,20,1.0);state.testTrades=testStats.accepted.map(t=>({...t,period:"TEST"}));
  }
  $("trades").textContent=testStats.n;$("win").textContent=f(testStats.win,1)+"%";
  $("ret").textContent=pc(testStats.ret);$("dd").textContent=f(testStats.dd,1)+"%";
  $("diag").innerHTML=[
   ["Training period",from+" to "+split],["Training trades",selectedStats?selectedStats.n:0],
   ["Training profit factor",selectedStats?f(selectedStats.pf):"—"],["Training return",selectedStats?pc(selectedStats.ret):"—"],
   ["Training drawdown",selectedStats?f(selectedStats.dd,1)+"%":"—"],["Test period",testFrom+" to "+to],
   ["Test trades",testStats.n],["Positions skipped",testStats.skipped],["Maximum simultaneous positions",5]
  ].map(x=>"<div><small>"+x[0]+"</small><b>"+x[1]+"</b></div>").join("");
  let trainGate=selectedStats?gateReport(selectedStats,30,1.05):{passed:false};
  state.trainingTrades=(selectedStats?.accepted||[]).map(t=>({...t,period:"TRAINING"}));
  state.trades=[...state.trainingTrades,...state.testTrades].sort((a,b)=>a.entryDate.localeCompare(b.entryDate)||(a.period==="TRAINING"?-1:1));
  let strictPassed=trainingGate&&testGate.passed;
  const summaryRow=(period,m,begin,end,params,validation)=>({period,start_date:begin,end_date:end,trades:m.n,win_rate_pct:+m.win.toFixed(2),net_return_pct:+m.ret.toFixed(2),max_drawdown_pct:+m.dd.toFixed(2),profit_factor:+m.pf.toFixed(3),ending_equity:+m.eq.toFixed(2),positions_skipped:m.skipped,parameters:params,validation_status:validation});
  state.summary=[summaryRow("TRAINING",selectedStats||stats([],cap,risk,5),from,split,selected?(selected.lb+" day / "+selected.vm+"x"):"none",trainingGate?"PASS":"FAIL"),summaryRow("TEST",testStats,testFrom,to,selected?(selected.lb+" day / "+selected.vm+"x"):"none",strictPassed?"STRICT PASS":"NOT VALIDATED")];
  // Additional genuine expanding-window walk-forward validation. Parameters
  // are re-selected independently in every fold using only that fold's past.
  const tradingDates=[...new Set(all.flatMap(x=>x.a.filter(b=>b.date>=from&&b.date<=to).map(b=>b.date)))].sort();
  const wf=walkForward(all,tradingDates,{hold,cost,turn:+$("turn").value,benchmarkMap},candidates,cap,risk,5);
  state.walkForward=wf;
  if(wf.folds.length){
   state.summary.push(...wf.folds.map(z=>summaryRow("WF FOLD "+z.fold,z.test,z.testFrom,z.testTo,z.parameters.lb+" day / "+z.parameters.vm+"x","OOS FOLD")));
   state.summary.push(summaryRow("WF AGGREGATE OOS",wf.aggregate, wf.folds[0].testFrom,wf.folds[wf.folds.length-1].testTo,"Per-fold tuned","REPEATED OOS"));
   const existingKeys=new Set(state.trades.map(t=>t.symbol+"|"+t.signal+"|"+t.entryDate));
   const wfUnique=wf.oos.filter(t=>!existingKeys.has(t.symbol+"|"+t.signal+"|"+t.entryDate));
   state.trades.push(...wfUnique);
   $("trades").textContent=wf.aggregate.n;$("win").textContent=f(wf.aggregate.win,1)+"%";
   $("ret").textContent=pc(wf.aggregate.ret);$("dd").textContent=f(wf.aggregate.dd,1)+"%";
   $("diag").innerHTML+="<div><small>Walk-forward folds</small><b>"+wf.folds.length+"</b></div>"+
    "<div><small>Walk-forward OOS trades</small><b>"+wf.aggregate.n+"</b></div>"+
    "<div><small>Walk-forward OOS return</small><b>"+pc(wf.aggregate.ret)+"</b></div>"+
    "<div><small>Walk-forward OOS profit factor</small><b>"+f(wf.aggregate.pf)+"</b></div>"+
    "<div><small>Walk-forward OOS drawdown</small><b>"+f(wf.aggregate.dd,1)+"%</b></div>";
   $("tuneout").innerHTML+="<p><b>Repeated walk-forward:</b> "+wf.folds.length+" expanding training folds with non-overlapping 20-session out-of-sample windows. Parameters are re-selected using past data only in each fold. Aggregate OOS PF "+f(wf.aggregate.pf)+", return "+pc(wf.aggregate.ret)+", drawdown "+f(wf.aggregate.dd,1)+"%. This is historical research, not a guarantee.</p>";
  }else{
   $("tuneout").innerHTML+="<p class='warning'>Walk-forward validation unavailable: "+wf.reason+"</p>";
  }

  let status=!trainingGate?(optimise?"No candidate passed strict training gates. The best training-only candidate is shown for diagnostics; no test run was performed.":"Manual strategy failed strict training gates. Out-of-sample validation was withheld."):(strictPassed?"STRICT VALIDATION PASSED":"STRICT VALIDATION FAILED — do not treat as validated");
  let checks=[
   ["Training sample ≥ 30",!!trainGate.tradeGate],["Training profit factor > 1.05",!!trainGate.pfGate],
   ["Training return positive",!!trainGate.returnGate],["Training drawdown better than -20%",!!trainGate.drawdownGate],
   ["Test sample ≥ 20",!!testGate.tradeGate],["Test profit factor > 1.00",!!testGate.pfGate],
   ["Test return positive",!!testGate.returnGate],["Test drawdown better than -20%",!!testGate.drawdownGate]
  ];
  $("tuneout").innerHTML="<div><small>Optimisation mode</small><b>"+(optimise?"SEPARATE — training window only":"OFF — manual parameters")+"</b></div>"+
   "<div><small>Parameter set</small><b>"+(selected?selected.lb+" day / "+selected.vm+"×":"None selected")+"</b></div>"+
   "<div><small>Training eligibility</small><b>"+(trainingGate?"PASSED":"FAILED")+"</b></div>"+
   "<div><small>Strict out-of-sample status</small><b>"+(strictPassed?"PASSED":"NOT VALIDATED")+"</b></div>"+
   "<div class='gate-list'>"+checks.map(x=>"<div><small>"+x[0]+"</small><b>"+(x[1]?"PASS":"FAIL")+"</b></div>").join("")+"</div>"+
   "<p class='warning'>"+status+" Optimisation uses only the first 70% chronologically; the later 30% is evaluated once and never used to choose parameters. Strict gates are research filters, not a promise of future profitability.</p>";
  if(wf.folds.length){
   $("tuneout").innerHTML+="<p><b>Repeated walk-forward:</b> "+wf.folds.length+" complete expanding-window folds (60-session initial training; 20-session OOS windows). Each fold is tuned only on prior data. Aggregate OOS: "+wf.aggregate.n+" trades · PF "+f(wf.aggregate.pf)+" · return "+pc(wf.aggregate.ret)+" · drawdown "+f(wf.aggregate.dd,1)+"%.</p>";
  }else{
   $("tuneout").innerHTML+="<p class='warning'>Walk-forward validation unavailable: "+wf.reason+"</p>";
  }
  state.trades.sort((a,b)=>a.entryDate.localeCompare(b.entryDate)||(a.period||"").localeCompare(b.period||""));

  $("tradetable").innerHTML=state.trades.length?
   "<table><thead><tr><th>Period</th><th>Symbol</th><th>Direction</th><th>Signal</th><th>Entry</th><th>Exit</th><th>Entry ₹</th><th>Stop ₹</th><th>Exit ₹</th><th>Reason</th><th>Net %</th><th>R</th></tr></thead><tbody>"+
   state.trades.map(t=>"<tr><td>"+t.period+"</td><td>"+t.symbol+"</td><td>"+t.direction+"</td><td>"+t.signal+"</td><td>"+t.entryDate+"</td><td>"+t.exitDate+"</td><td>"+f(t.entry)+"</td><td>"+f(t.stop)+"</td><td>"+f(t.exit)+"</td><td>"+t.reason+"</td><td>"+pc(t.netPct)+"</td><td>"+f(t.rMultiple)+"</td></tr>").join("")+
   "</tbody></table>":"<div class='empty'>"+(trainingGate?"No accepted trades were generated in either period.":"No accepted training trades; strict validation withheld the test run.")+"</div>";
  $("csvtrades").disabled=!state.trades.length;$("csvsummary").disabled=!state.summary.length;$("btout").classList.remove("hidden");
  $("btpct").textContent="100%";$("btbar").style.width="100%";
  if(errors.length){$("bterr").classList.remove("hidden");$("bterr").textContent="Data-source issues (failed symbols omitted):\n"+errors.slice(0,20).join("\n")}
 }catch(e){$("bterr").classList.remove("hidden");$("bterr").textContent=e.message}
 finally{$("runbt").disabled=false}
};
$("csvtrades").onclick=()=>csv(state.trades,"FNO_Backtest_Training_and_Test_Trades.csv");$("csvsummary").onclick=()=>csv(state.summary,"FNO_Backtest_Performance_Summary.csv");$("reload").onclick=async()=>{state.cache={};try{await universe();alert("F&O universe refreshed")}catch(e){alert(e.message)}};
(async()=>{try{state.ownership=JSON.parse(localStorage.getItem(OWN_KEY)||"[]");renderOwnership()}catch{}let d=new Date(),localDate=x=>x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0"),sixMonths=new Date(d);sixMonths.setMonth(sixMonths.getMonth()-6);$("from").value=localDate(sixMonths);$("to").value=localDate(d);try{await universe()}catch(e){$("status").textContent="● DATA SOURCE ERROR";$("status").style.color="#ff788b";console.warn(e)}})();

$("ownershiptemplate")?.addEventListener("click",ownershipTemplate);
$("ownershipfile")?.addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;try{const rows=parseOwnershipCsv(await file.text());state.ownership=rows;localStorage.setItem(OWN_KEY,JSON.stringify(rows));renderOwnership();}catch(err){$("ownershipstatus").textContent="Import failed: "+err.message;}e.target.value="";});
