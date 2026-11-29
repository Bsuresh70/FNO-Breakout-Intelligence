const H={"User-Agent":"Mozilla/5.0 Chrome/131.0 Safari/537.36","Accept":"*/*","Referer":"https://www.nseindia.com/"};
const reply=(statusCode,obj)=>({statusCode,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(obj)});
function csv(line){let a=[],v="",q=false;for(let i=0;i<line.length;i++){let c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){v+='"';i++}else q=!q}else if(c===","&&!q){a.push(v);v=""}else v+=c}a.push(v);return a}
async function getUniverse(){let err="NSE list unavailable";for(let url of ["https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv","https://archives.nseindia.com/content/fo/fo_mktlots.csv"]){try{let r=await fetch(url,{headers:H});if(!r.ok)throw Error("NSE HTTP "+r.status);let lines=(await r.text()).replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim());let hi=-1,ci=-1,head=[];for(let i=0;i<Math.min(10,lines.length);i++){let a=csv(lines[i]),n=a.map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,""));let k=n.findIndex(x=>["symbol","tradingsymbol","nsetradingsymbol","underlyingsymbol"].includes(x));if(k>=0){hi=i;ci=k;head=a;break}}if(ci<0)throw Error("Exact SYMBOL column missing; company-name fallback prohibited");let s=new Set();for(let line of lines.slice(hi+1)){let a=csv(line),v=(a[ci]||"").trim().toUpperCase().replace(/[^A-Z0-9&-]/g,"");if(v&&v.length<=25&&!/(LIMITED|LTD|PRIVATE|COMPANY)$/.test(v)&&!["NAN","NONE","SYMBOL"].includes(v))s.add(v)}let symbols=[...s].sort();if(symbols.length<100)throw Error("Only "+symbols.length+" symbols parsed");return {symbols,count:symbols.length,column:head[ci],source:url}}catch(e){err=e.message}}throw Error(err)}
async function getHistory(symbol,from,to){
 if(!/^[A-Z0-9&-]{1,25}$/.test(symbol))throw Error("Invalid symbol");
 let p1=Math.floor(new Date(from).getTime()/1000),p2=Math.floor(new Date(to).getTime()/1000)+86400;
 if(!Number.isFinite(p1)||!Number.isFinite(p2)||p1>=p2)throw Error("Invalid date range");
 const hosts=["query2.finance.yahoo.com","query1.finance.yahoo.com"];
 const failures=[];
 for(const host of hosts){
  for(let attempt=0;attempt<2;attempt++){
   try{
    const url=`https://${host}/v8/finance/chart/${encodeURIComponent(symbol+".NS")}?period1=${p1}&period2=${p2}&interval=1d&events=history`;
    const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36","Accept":"application/json, text/plain, */*","Accept-Language":"en-US,en;q=0.9","Referer":"https://finance.yahoo.com/"}});
    if(r.status===429){failures.push(host+" HTTP 429");if(attempt===0)await new Promise(resolve=>setTimeout(resolve,900));continue}
    if(!r.ok){failures.push(host+" HTTP "+r.status);break}
    const j=await r.json(),z=j?.chart?.result?.[0];
    if(!z){failures.push(host+" "+(j?.chart?.error?.description||"No chart result"));break}
    const q=z.indicators?.quote?.[0],out=[];
    (z.timestamp||[]).forEach((t,i)=>{
     const v=[q?.open?.[i],q?.high?.[i],q?.low?.[i],q?.close?.[i],q?.volume?.[i]];
     if(v.some(x=>x==null||!Number.isFinite(+x)))return;
     out.push({date:new Date(t*1000).toISOString().slice(0,10),open:+v[0],high:+v[1],low:+v[2],close:+v[3],volume:+v[4]});
    });
    if(!out.length)throw Error("No usable daily bars returned");
    return out;
   }catch(e){failures.push(host+" "+e.message);break}
  }
 }
 throw Error("All free Yahoo price endpoints failed for "+symbol+". "+failures.join("; "));
}

async function getGiftNifty(){
 const token=process.env.UPSTOX_ACCESS_TOKEN;
 if(!token)return {available:false,reason:"UPSTOX_ACCESS_TOKEN not configured",source:"Upstox"};
 const key="GLOBAL_INDEX|SGX NIFTY";
 const url="https://api.upstox.com/v2/market-quote/quotes?instrument_key="+encodeURIComponent(key);
 const r=await fetch(url,{headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
 if(!r.ok)throw Error("Upstox GIFT Nifty quote HTTP "+r.status);
 const j=await r.json(),data=j.data||{},q=Object.values(data)[0];
 if(!q)throw Error("GIFT Nifty quote missing from Upstox response");
 const o=q.ohlc||{},ltp=Number(q.last_price),prev=Number(o.close);
 if(!Number.isFinite(ltp)||!Number.isFinite(prev)||prev<=0)throw Error("GIFT Nifty LTP/previous close unavailable");
 return {available:true,ltp,previousClose:prev,change:ltp-prev,changePct:(ltp/prev-1)*100,timestamp:q.last_trade_time||q.timestamp||null,source:"Upstox",latency:"Provider-reported global-index feed latency may be about 120 seconds"};
}

export const handler = async (event) => {
  const q = event.queryStringParameters || {};
  try {
    if (q.type === "universe") return reply(200, await getUniverse());
    if (q.type === "gift") return reply(200, await getGiftNifty());
    if (q.type === "history") {
      if (!q.from || !q.to) return reply(400, {error:"from and to dates are required"});
      return reply(200, {rows: await getHistory((q.symbol || "").toUpperCase(), q.from, q.to)});
    }
    return reply(400, {error:"Unknown request"});
  } catch (e) {
    return reply(502, {error:e.message});
  }
};
