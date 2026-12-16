(() => {
  const $ = id => document.getElementById(id);
  const fmt = (v,n=2) => v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("en-IN",{maximumFractionDigits:n});
  const pct = v => v == null ? "—" : (Number(v)>0?"+":"")+fmt(v)+"%";
  const label = v => ({
    LONG_BUILDUP:"LONG BUILDUP",SHORT_BUILDUP:"SHORT BUILDUP",
    SHORT_COVERING:"SHORT COVERING",LONG_UNWINDING:"LONG UNWINDING",
    NEUTRAL:"NEUTRAL",INSUFFICIENT_HISTORY:"INSUFFICIENT HISTORY"
  }[v] || "UNAVAILABLE");
  function table(rows) {
    if(!rows?.length) return "<p class='muted'>No bank constituent futures rows returned.</p>";
    return "<div class='tablewrap'><table><thead><tr><th>Bank</th><th>Futures close</th><th>Price Δ</th><th>OI Δ</th><th>Buildup</th><th>OI notional ₹ Cr*</th></tr></thead><tbody>"+
      rows.map(x=>"<tr><td>"+x.symbol+"</td><td>"+fmt(x.close)+"</td><td>"+pct(x.priceChangePct)+"</td><td>"+pct(x.oiChangePct)+"</td><td>"+label(x.buildup)+"</td><td>"+fmt(x.notionalOiCr)+"</td></tr>").join("")+
      "</tbody></table></div>";
  }
  async function load() {
    const panel=$("bankniftypanel"), status=$("bankniftypanelstatus"), btn=$("refreshbanknifty");
    if(!panel || (btn && btn.disabled)) return;
    if(btn) btn.disabled=true;
    if(status) status.textContent="Loading NSE index and futures data…";
    try {
      const [r,ir]=await Promise.all([
        fetch("/api/banknifty",{cache:"no-store"}),
        fetch("/api/institutional",{cache:"no-store"}).catch(()=>null)
      ]);
      const d=await r.json();
      if(!r.ok || !d.available) throw new Error(d.error||"Bank Nifty data unavailable");
      const inst=ir && ir.ok ? await ir.json().catch(()=>null) : null;
      const rs=d.relativeStrength||{}, fut=d.bankNiftyFutures||{}, basket=d.bankConstituentFutures||{};
      const fii=inst?.derivatives?.summary?.FII||{};
      const rsColor=rs.relativeStrength20D>0?"positive":rs.relativeStrength20D<0?"warning":"muted";
      panel.innerHTML=
        "<div class='panelhead'><div><small>BANKING-SECTOR INTELLIGENCE · EOD</small><h3>Bank Nifty relative strength & futures positioning</h3></div><button id='refreshbanknifty' class='secondary'>↻ Refresh</button></div>"+
        "<div class='metrics'>"+
          "<article><small>Bank Nifty vs Nifty 50 · 20D</small><b class='"+rsColor+"'>"+pct(rs.relativeStrength20D)+"</b><span>"+(rs.outperforming?"Outperforming":"Underperforming")+" Nifty 50</span></article>"+
          "<article><small>Bank Nifty futures close</small><b>"+fmt(fut.close)+"</b><span>"+(fut.date||"EOD unavailable")+" · expiry "+(fut.expiry||"—")+"</span></article>"+
          "<article><small>Futures price / OI change</small><b>"+pct(fut.priceChangePct)+" / "+pct(fut.oiChangePct)+"</b><span>"+label(fut.buildup)+"</span></article>"+
          "<article><small>FII index futures L/S</small><b>"+fmt(fii.indexLongShortRatio,3)+"</b><span>Market-wide participant report</span></article>"+
        "</div>"+
        "<p class='muted'>20D Bank Nifty return: "+pct(rs.bankNiftyReturn20D)+" · Nifty 50: "+pct(rs.nifty50Return20D)+" · 10D relative strength: "+pct(rs.relativeStrength10D)+" · FII long: "+fmt(fii.indexFuturesLong,0)+" contracts · short: "+fmt(fii.indexFuturesShort,0)+" contracts.</p>"+
        "<h3>Bank constituent futures activity proxy</h3>"+
        "<p class='muted'>Coverage "+(basket.covered||0)+"/"+(basket.universe||0)+" banks · aggregate nearest-expiry OI notional ₹"+fmt(basket.aggregateNotionalOiCr)+" Cr. This is total market OI, not FII/DII-specific bank-sector flow.</p>"+
        table(basket.rows)+
        "<p class='muted'>*OI notional is approximate (OI × lot size × futures close). NSE bhavcopy is end-of-day. Long/short buildup labels use price and OI changes, not direct participant identity. Expiry rolls can distort comparisons. Fixed bank basket is a proxy, not official index weighting.</p>";
      if(status) status.textContent="Updated "+new Date(d.generatedAt).toLocaleString();
      $("refreshbanknifty")?.addEventListener("click",load);
    } catch(e) {
      panel.innerHTML="<p class='warning'>Bank Nifty intelligence unavailable: "+String(e.message).replace(/[<>]/g,"")+". Existing technical scanner continues without this module.</p><button id='refreshbanknifty' class='secondary'>Retry</button>";
      $("refreshbanknifty")?.addEventListener("click",load);
      if(status) status.textContent="Data unavailable";
    } finally {
      const b=$("refreshbanknifty"); if(b)b.disabled=false;
      if(btn)btn.disabled=false;
    }
  }
  document.addEventListener("DOMContentLoaded",()=>{
    $("refreshbanknifty")?.addEventListener("click",load);
    $("runscan")?.addEventListener("click",()=>{load();});
  });
})();