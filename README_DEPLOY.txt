# F&O Breakout Intelligence V1.2
## Browser-only deployment
1. Create a GitHub repository using Chrome.
2. Upload all extracted files and folders, preserving `public/`, `netlify/functions/`, and `netlify.toml`.
3. Commit changes.
4. In Netlify choose Add new site → Import an existing project → GitHub → select repository.
5. Build settings: publish directory `public`; functions directory `netlify/functions`; no build command.
6. Deploy. Open the Netlify HTTPS URL on laptop and phone. On phone browser use Add to Home Screen.

No Python, Node, IDE, database, paid API or local software installation is required on your laptop.

## Included
- Responsive dashboard.
- Dynamic NSE F&O universe from NSE public market-lot CSV, exact SYMBOL column only.
- Yahoo Finance chart HTTP endpoint via Netlify Function; no yfinance package/API key.
- Bullish and bearish confirmed, near and early momentum screens.
- CSV exports.
- Historical backtest with next-session-open long/short entry, stop/target/max-holding exits (1–20 sessions), estimated costs, 1% default risk, trade log, win rate, return, profit factor and drawdown.
- Optional 70/30 chronological training/test split and parameter-grid selection.

## Data and backtest limitations
NSE and Yahoo endpoints are public, unofficial automation sources and can throttle, block, or change. Price history is underlying cash OHLCV, not official exchange-certified history. Current F&O membership is applied to historical periods, creating possible survivorship/universe bias. V1 does not include historical futures OI, option-chain PCR, delisted names, full corporate-action adjustment, market impact or portfolio-wide capital contention. If stop and target both touch within a daily candle, stop is assumed first. Backtest fills are simplified simulations.

The optimiser selects among a small fixed parameter grid on the training segment only; the later test segment is reported separately. It does not rewrite source code or guarantee future performance. Avoid repeated tuning against the same test segment.

Google Sheets is deliberately not connected until you share the destination sheet. Do not place credentials or private links in a public GitHub repository.


## V1.1 defaults
- Holding period: 1–20 trading sessions (default 20)
- Signals: bullish LONG and bearish SHORT
- Risk per trade: 1% of current simulated equity (user-adjustable)
- Both stop and target touched in the same daily candle: conservative stop-first assumption.


## Confirmed settings
- Both bullish LONG and bearish SHORT signals
- Holding period 1–20 sessions (default 20)
- 1% risk per trade (user adjustable)


## V1.2 research changes
- Confirmed breakouts require a 0.10 ATR close-through buffer, stronger direction-specific RSI, candle close-location confirmation and limited extension from EMA20.
- Stops combine recent swing structure and ATR with a minimum risk-distance floor; targets are recalculated at the simulated next-session entry for 2R.
- Backtest exits are capped at the requested end date, preventing prices after the test window from affecting exits.
- Training trades are sorted chronologically before parameter scoring.
- Profit factor is calculated from simulated currency P&L rather than unweighted trade-return percentages.
- Training parameter selection requires at least 30 trades and considers profit factor, return and drawdown. It remains a small predefined grid, not self-modifying AI.
- Stricter filters may reduce trade count; no win-rate improvement is assumed until a fresh untouched out-of-sample test confirms it.
