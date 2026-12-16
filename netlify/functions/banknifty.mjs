import { inflateRawSync } from "node:zlib";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
  "Accept": "*/*",
  "Referer": "https://www.nseindia.com/"
};
const BANKS = ["HDFCBANK","ICICIBANK","SBIN","AXISBANK","KOTAKBANK","BANKBARODA","CANBK","INDUSINDBK","PNB","IDFCFIRSTB"];
const reply = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "public, max-age=300" },
  body: JSON.stringify(body)
});
const number = v => {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};
const ymd = d => d.getFullYear() + String(d.getMonth()+1).padStart(2,"0") + String(d.getDate()).padStart(2,"0");
const iso = d => d.toISOString().slice(0,10);

function unzipFirstCsv(buffer) {
  // NSE's UDiFF bhavcopy is a ZIP containing one CSV. Read the first local-file entry.
  for (let p=0; p < buffer.length-30; p++) {
    if (buffer.readUInt32LE(p) !== 0x04034b50) continue;
    const method = buffer.readUInt16LE(p+8);
    const compressedSize = buffer.readUInt32LE(p+18);
    const nameLength = buffer.readUInt16LE(p+26);
    const extraLength = buffer.readUInt16LE(p+28);
    const start = p+30+nameLength+extraLength;
    const end = start+compressedSize;
    if (end > buffer.length) throw new Error("NSE ZIP entry is truncated");
    const raw = buffer.subarray(start,end);
    if (method === 0) return raw.toString("utf8");
    if (method === 8) return inflateRawSync(raw).toString("utf8");
    throw new Error("Unsupported NSE ZIP compression method: "+method);
  }
  throw new Error("No CSV entry found in NSE UDiFF ZIP");
}
function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const parse = line => {
    const out=[]; let value="", quoted=false;
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(c === '"'){ if(quoted && line[i+1] === '"'){value+='"';i++;} else quoted=!quoted; }
      else if(c === "," && !quoted){out.push(value);value="";}
      else value+=c;
    }
    out.push(value); return out;
  };
  const headers=parse(lines[0]).map(x=>x.trim());
  const index=Object.fromEntries(headers.map((h,i)=>[h,i]));
  const get=(row,...names)=>{for(const n of names)if(index[n]!==undefined)return row[index[n]];return null;};
  return lines.slice(1).filter(Boolean).map(line=>{
    const r=parse(line), exp=String(get(r,"XpryDt","XPRY_DT")||"").slice(0,10);
    return {
      symbol:String(get(r,"TckrSymb","TCKR_SYMB")||"").trim().toUpperCase(),
      instrument:String(get(r,"FinInstrmTp","FIN_INSTRM_TP")||"").trim().toUpperCase(),
      expiry:exp,
      open:number(get(r,"OpnPric","OPEN_PRICE")),
      high:number(get(r,"HghPric","HIGH_PRICE")),
      low:number(get(r,"LwPric","LOW_PRICE")),
      close:number(get(r,"ClsPric","CLOSE_PRICE")),
      settle:number(get(r,"SttlmPric","SETTLEMENT_PRICE")),
      oi:number(get(r,"OpnIntrst","OPEN_INTEREST")),
      oiChange:number(get(r,"ChngInOpnIntrst","CHANGE_IN_OPEN_INTEREST")),
      volume:number(get(r,"TtlTradgVol","TOTAL_TRADED_VOLUME")),
      lot:number(get(r,"NewBrdLotQty","BOARD_LOT_QTY"))
    };
  });
}
async function fetchDay(day) {
  const url="https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_"+ymd(day)+"_F_0000.csv.zip";
  const r=await fetch(url,{headers:HEADERS});
  if(!r.ok) throw new Error("NSE bhavcopy "+iso(day)+" HTTP "+r.status);
  return parseCsv(unzipFirstCsv(Buffer.from(await r.arrayBuffer())));
}
function nearestContract(rows, symbol, day) {
  const contracts=rows.filter(x=>x.symbol===symbol && (x.instrument==="FUTIDX"||x.instrument==="FUTSTK") && x.close>0 && x.oi!==null && x.expiry>=iso(day));
  if(!contracts.length)return null;
  contracts.sort((a,b)=>a.expiry.localeCompare(b.expiry));
  return contracts[0];
}
function contractForExpiry(rows, symbol, expiry) {\n  return rows.find(x=>x.symbol===symbol && (x.instrument==="FUTIDX"||x.instrument==="FUTSTK") && x.expiry===expiry && x.close>0 && x.oi!==null) || null;\n}\nfunction buildup(prev, cur) {
  if(!prev || !cur || !(prev.close>0) || !(prev.oi>0)) return "INSUFFICIENT_HISTORY";
  const p=(cur.close/prev.close-1)*100, o=(cur.oi/prev.oi-1)*100;
  if(p>0.15 && o>0.5)return "LONG_BUILDUP";
  if(p< -0.15 && o>0.5)return "SHORT_BUILDUP";
  if(p>0.15 && o< -0.5)return "SHORT_COVERING";
  if(p< -0.15 && o< -0.5)return "LONG_UNWINDING";
  return "NEUTRAL";
}
async function indexHistory(ticker, from, to) {
  const p1=Math.floor(new Date(from).getTime()/1000), p2=Math.floor(new Date(to).getTime()/1000)+86400;
  const url="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(ticker)+"?period1="+p1+"&period2="+p2+"&interval=1d";
  const r=await fetch(url,{headers:{"User-Agent":HEADERS["User-Agent"],"Accept":"application/json","Referer":"https://finance.yahoo.com/"}});
  if(!r.ok)throw new Error("Index price source HTTP "+r.status);
  const j=await r.json(), z=j?.chart?.result?.[0], q=z?.indicators?.quote?.[0];
  if(!z || !q)throw new Error("Index price history unavailable for "+ticker);
  return (z.timestamp||[]).map((t,i)=>({date:iso(new Date(t*1000)),close:number(q.close?.[i])})).filter(x=>x.close>0);
}
function relativeStrength(bank, nifty) {
  const b=new Map(bank.map(x=>[x.date,x.close])), n=new Map(nifty.map(x=>[x.date,x.close]));
  const dates=[...b.keys()].filter(d=>n.has(d)).sort();
  if(dates.length<21)return {available:false,reason:"At least 21 common daily observations are required"};
  const latest=dates.at(-1), prior=dates.at(-21), bRet=(b.get(latest)/b.get(prior)-1)*100, nRet=(n.get(latest)/n.get(prior)-1)*100;
  const b10=(b.get(latest)/b.get(dates.at(-11))-1)*100, n10=(n.get(latest)/n.get(dates.at(-11))-1)*100;
  return {available:true,date:latest,bankNiftyReturn20D:+bRet.toFixed(2),nifty50Return20D:+nRet.toFixed(2),relativeStrength20D:+(bRet-nRet).toFixed(2),bankNiftyReturn10D:+b10.toFixed(2),nifty50Return10D:+n10.toFixed(2),relativeStrength10D:+(b10-n10).toFixed(2),outperforming:bRet>nRet};
}
async function run() {
  const now=new Date(), from=new Date(now.getTime()-55*86400000), to=iso(now);
  const [bankIndex,niftyIndex]=await Promise.all([indexHistory("^NSEBANK",iso(from),to),indexHistory("^NSEI",iso(from),to)]);
  const rs=relativeStrength(bankIndex,niftyIndex);
  const days=[];
  for(let offset=0;offset<=12 && days.length<8;offset++){
    const d=new Date(now); d.setDate(d.getDate()-offset);
    if(d.getDay()===0 || d.getDay()===6)continue;
    try { const rows=await fetchDay(d); if(rows.length)days.push({date:iso(d),rows}); }
    catch(e) { /* Holidays and not-yet-published files are expected; continue to prior session. */ }
  }
  days.sort((a,b)=>a.date.localeCompare(b.date));
  const bankFutures=days.map(d=>({date:d.date,contract:nearestContract(d.rows,"BANKNIFTY",new Date(d.date+"T00:00:00Z"))})).filter(x=>x.contract);
  const latest=bankFutures.at(-1), previous=bankFutures.at(-2);
  const bankNow=latest?.contract||null, bankPrev=(latest && previous && bankNow)?contractForExpiry(previous.rows,"BANKNIFTY",bankNow.expiry):null;
  const bankResult=bankNow?{
    date:latest.date,expiry:bankNow.expiry,open:bankNow.open,high:bankNow.high,low:bankNow.low,close:bankNow.close,
    settlement:bankNow.settle,openInterest:bankNow.oi,oiChange:bankNow.oiChange,volume:bankNow.volume,
    priceChangePct:bankPrev?.close>0?+((bankNow.close/bankPrev.close-1)*100).toFixed(2):null,
    oiChangePct:bankPrev?.oi>0?+((bankNow.oi/bankPrev.oi-1)*100).toFixed(2):null,
    buildup:buildup(bankPrev,bankNow)
  }:null;
  const basket=latest?BANKS.map(symbol=>nearestContract(latest.rows,symbol,new Date(latest.date+"T00:00:00Z"))).filter(Boolean):[];
  const prevRows=previous?.rows||[];
  const bankBasket=basket.map(cur=>{
    const prev=contractForExpiry(prevRows,cur.symbol,cur.expiry);
    return {symbol:cur.symbol,expiry:cur.expiry,close:cur.close,openInterest:cur.oi,oiChange:cur.oiChange,priceChangePct:prev?.close>0?+((cur.close/prev.close-1)*100).toFixed(2):null,oiChangePct:prev?.oi>0?+((cur.oi/prev.oi-1)*100).toFixed(2):null,buildup:buildup(prev,cur),notionalOiCr:cur.lot?+(cur.oi*cur.lot*cur.close/1e7).toFixed(2):null};
  });
  const coverage=bankBasket.length, sumNotional=bankBasket.reduce((s,x)=>s+(x.notionalOiCr||0),0);
  return {
    available:!!(rs.available||bankResult||coverage),
    source:"NSE UDiFF daily F&O bhavcopy + Yahoo Finance index daily history",
    generatedAt:new Date().toISOString(),
    relativeStrength:rs,
    bankNiftyFutures:bankResult,
    bankConstituentFutures:{available:coverage>0,covered:coverage,universe:BANKS.length,aggregateNotionalOiCr:+sumNotional.toFixed(2),rows:bankBasket},
    fiiParticipantContext:"FII participant-wise index-futures long/short positioning is available separately in /api/institutional. NSE participant files do not split those aggregate index-futures positions into BANKNIFTY-only positions.",
    limitations:["Daily end-of-day data, not intraday.","Bank constituent basket is a fixed transparent proxy, not the official Nifty Bank index weight set.","Bank constituent futures OI is total market OI, not FII/DII-specific flow.","Buildup classification compares nearest-expiry contract observations; expiry rollovers can distort day-to-day OI. Check expiry and roll effects before interpreting." ]
  };
}
export const handler=async()=>{
  try{return reply(200,await run());}
  catch(e){return reply(502,{available:false,error:e.message,source:"NSE UDiFF / Yahoo Finance"});}
};
