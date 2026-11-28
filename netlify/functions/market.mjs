const H={"User-Agent":"Mozilla/5.0 Chrome/131.0 Safari/537.36","Accept":"*/*","Referer":"https://www.nseindia.com/"};
const reply=(statusCode,obj)=>({statusCode,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(obj)});
function csv(line){let a=[],v="",q=false;for(let i=0;i<line.length;i++){let c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){v+='"';i++}else q=!q}else if(c===","&&!q){a.push(v);v=""}else v+=c}a.push(v);return a}
async function getUniverse(){let err="NSE list unavailable";for(let url of ["https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv","https://archives.nseindia.com/content/fo/fo_mktlots.csv"]){try{let r=await fetch(url,{headers:H});if(!r.ok)throw Error("NSE HTTP "+r.status);let lines=(await r.text()).replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim());let hi=-1,ci=-1,head=[];for(let i=0;i<Math.min(10,lines.length);i++){let a=csv(lines[i]),n=a.map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,""));let k=n.findIndex(x=>["symbol","tradingsymbol","nsetradingsymbol","underlyingsymbol"].includes(x));if(k>=0){hi=i;ci=k;head=a;break}}if(ci<0)throw Error("Exact SYMBOL column missing; company-name fallback prohibited");let s=new Set();for(let line of lines.slice(hi+1)){let a=csv(line),v=(a[ci]||"").trim().toUpperCase().replace(/[^A-Z0-9&-]/g,"");if(v&&v.length<=25&&!/(LIMITED|LTD|PRIVATE|COMPANY)$/.test(v)&&!["NAN","NONE","SYMBOL"].includes(v))s.add(v)}let symbols=[...s].sort();if(symbols.length<100)throw Error("Only "+symbols.length+" symbols parsed");return {symbols,count:symbols.length,column:head[ci],source:url}}catch(e){err=e.message}}throw Error(err)}
async function getHistory(symbol,from,to){if(!/^[A-Z0-9&-]{1,25}$/.test(symbol))throw Error("Invalid symbol");let p1=Math.floor(new Date(from).getTime()/1000),p2=Math.floor(new Date(to).getTime()/1000)+86400;let url=`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol+".NS")}?period1=${p1}&period2=${p2}&interval=1d`;let r=await fetch(url,{headers:{...H,Referer:"https://finance.yahoo.com/"}});if(!r.ok)throw Error("Price source HTTP "+r.status);let j=await r.json(),z=j?.chart?.result?.[0];if(!z)throw Error(j?.chart?.error?.description||"No price history");let q=z.indicators.quote[0],out=[];(z.timestamp||[]).forEach((t,i)=>{let v=[q.open?.[i],q.high?.[i],q.low?.[i],q.close?.[i],q.volume?.[i]];if(v.some(x=>x==null||!Number.isFinite(+x)))return;out.push({date:new Date(t*1000).toISOString().slice(0,10),open:+v[0],high:+v[1],low:+v[2],close:+v[3],volume:+v[4]})});return out}
export const handler = async (event) => {
  const q = event.queryStringParameters || {};
  try {
    if (q.type === "universe") return reply(200, await getUniverse());
    if (q.type === "history") {
      if (!q.from || !q.to) return reply(400, {error:"from and to dates are required"});
      return reply(200, {rows: await getHistory((q.symbol || "").toUpperCase(), q.from, q.to)});
    }
    return reply(400, {error:"Unknown request"});
  } catch (e) {
    return reply(502, {error:e.message});
  }
};
