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


let upstoxNseMasterCache=null,upstoxNseMasterCachedAt=0;
async function getUpstoxNseInstruments(){
 if(upstoxNseMasterCache&&Date.now()-upstoxNseMasterCachedAt<6*60*60*1000)return upstoxNseMasterCache;
 const url="https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz";
 const r=await fetch(url,{headers:{Accept:"application/gzip, application/json"}});
 if(!r.ok)throw Error("Upstox NSE instrument master HTTP "+r.status);
 let bytes=await r.arrayBuffer(),text;
 try{
  const ds=new DecompressionStream("gzip");
  const stream=new Blob([bytes]).stream().pipeThrough(ds);
  text=await new Response(stream).text();
 }catch(e){throw Error("Unable to decompress Upstox instrument master: "+e.message)}
 const data=JSON.parse(text);
 if(!Array.isArray(data))throw Error("Unexpected Upstox instrument master format");
 upstoxNseMasterCache=data;upstoxNseMasterCachedAt=Date.now();return data;
}
function indiaDate(value=new Date()){
 return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(value);
}
function expiryDate(x){
 const raw=x.expiry;
 if(typeof raw==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(raw))return raw;
 const n=Number(raw);
 const d=Number.isFinite(n)&&n>0?new Date(n):new Date(raw);
 return Number.isNaN(d.getTime())?"":indiaDate(d);
}
async function getStockFutures(symbols){
 const token=process.env.UPSTOX_ACCESS_TOKEN;
 if(!token)return {available:false,source:"Upstox",reason:"UPSTOX_ACCESS_TOKEN not configured in Netlify environment"};
 const wanted=new Set((symbols||[]).map(x=>String(x).toUpperCase()).filter(x=>/^[A-Z0-9&-]{1,25}$/.test(x)));
 if(!wanted.size)return {available:true,source:"Upstox",asOf:new Date().toISOString(),count:0,contracts:[]};
 const master=await getUpstoxNseInstruments(),today=indiaDate();
 const chosen=new Map();
 for(const x of master){
  if(x.segment!=="NSE_FO"||x.instrument_type!=="FUT"||x.underlying_type!=="EQUITY")continue;
  const sym=String(x.underlying_symbol||"").toUpperCase(),exp=expiryDate(x);
  if(!wanted.has(sym)||!exp||exp<today||!x.instrument_key)continue;
  const old=chosen.get(sym);
  if(!old||exp<old.expiry)chosen.set(sym,{symbol:sym,expiry:exp,instrumentKey:x.instrument_key,lotSize:Number(x.lot_size)||null,tradingSymbol:x.trading_symbol||sym+" FUT"});
 }
 const contracts=[...chosen.values()];
 if(!contracts.length)return {available:true,source:"Upstox",asOf:new Date().toISOString(),count:0,contracts:[],message:"No active stock-futures contracts found for requested symbols"};
 const quotes=[];
 for(let i=0;i<contracts.length;i+=500){
  const batch=contracts.slice(i,i+500),keys=batch.map(x=>x.instrumentKey).join(",");
  const url="https://api.upstox.com/v3/market-quote/quotes?instrument_key="+encodeURIComponent(keys);
  const r=await fetch(url,{headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
  if(!r.ok)throw Error("Upstox futures quote HTTP "+r.status+": "+(await r.text()).slice(0,250));
  const j=await r.json();quotes.push(...Object.values(j.data||{}));
 }
 const byKey=new Map(quotes.map(q=>[q.instrument_token,q]));
 const bySymbol=new Map();
 for(const c of contracts){
  const q=byKey.get(c.instrumentKey)||quotes.find(x=>x.instrument_token===c.instrumentKey||x.symbol===c.tradingSymbol);
  if(!q)continue;
  const ltp=q.last_price==null?NaN:Number(q.last_price),oi=q.oi==null?NaN:Number(q.oi),prevOi=q.previous_oi==null?NaN:Number(q.previous_oi);
  const ohlc=q.ohlc||{},previousClose=Number(q.prev_close_price)||Number(ohlc.close);
  const row={symbol:c.symbol,tradingSymbol:c.tradingSymbol,expiry:c.expiry,instrumentKey:c.instrumentKey,lotSize:c.lotSize,ltp:Number.isFinite(ltp)?ltp:null,previousClose:Number.isFinite(previousClose)?previousClose:null,changePct:Number.isFinite(ltp)&&Number.isFinite(previousClose)&&previousClose>0?(ltp/previousClose-1)*100:null,volume:Number(q.volume)||0,oi:Number.isFinite(oi)?oi:null,previousOi:Number.isFinite(prevOi)?prevOi:null,oiChange:Number.isFinite(oi)&&Number.isFinite(prevOi)?oi-prevOi:null,oiChangePct:Number.isFinite(oi)&&Number.isFinite(prevOi)&&prevOi>0?(oi/prevOi-1)*100:null,open:Number(ohlc.open)||null,high:Number(ohlc.high)||null,low:Number(ohlc.low)||null,close:Number(ohlc.close)||null,timestamp:q.timestamp||q.last_trade_time||null,source:"Upstox"};
  bySymbol.set(c.symbol,row);
 }
 return {available:true,source:"Upstox",asOf:new Date().toISOString(),count:bySymbol.size,contracts:[...bySymbol.values()]};
}

export const handler = async (event) => {
  const q = event.queryStringParameters || {};
  try {
    if (q.type === "universe") return reply(200, await getUniverse());
    if (q.type === "gift") return reply(200, await getGiftNifty());
    if (q.type === "futures") { const symbols=(q.symbols||"").split(",").map(x=>x.trim()).filter(Boolean); if(symbols.length>500) return reply(400,{error:"Maximum 500 symbols per request"}); return reply(200,await getStockFutures(symbols)); }
    if (q.type === "history") {
      if (!q.from || !q.to) return reply(400, {error:"from and to dates are required"});
      return reply(200, {rows: await getHistory((q.symbol || "").toUpperCase(), q.from, q.to)});
    }
    return reply(400, {error:"Unknown request"});
  } catch (e) {
    return reply(502, {error:e.message});
  }
};
