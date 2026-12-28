# News Signals

Libreng phone app na nagbabasa ng crypto at forex news, nanghuhula ng UP o DOWN sa susunod na 24 oras, at nagtatala kung tama ang bawat hula. May kaunting stocks at commodities din.

**Hindi ito financial advice.** Walang app na nakakaalam kung ano ang tataas. Hangga't "Still testing" ang nakalagay, wala pang patunay na tama ang mga hula.

## Setup

1. **GitHub:** gumawa ng public repository at i-push ang folder na ito sa `main`.
2. **Pages:** sa repository, buksan ang Settings → Pages. Sa Source, piliin ang **GitHub Actions**.
3. **Secrets:** Settings → Secrets and variables → Actions → New repository secret.
   - `NTFY_TOPIC`: mahaba at random na pangalan. Password ang turing dito: sinumang makaalam nito ay makakabasa at makakapagpadala ng alerts.
   - `GEMINI_API_KEY`: libreng key mula sa Google AI Studio (optional). Huwag maglagay ng billing sa project para hindi ka masingil.
4. **Phones:** i-install ang **ntfy** sa Android at iPhone, tapos mag-subscribe sa parehong topic.
5. **Test:** Actions → Update signals → Run workflow, at i-check ang "Send one test alert".
6. **App:** buksan ang `https://USERNAME.github.io/REPOSITORY/`. Sa Android (Chrome): menu → Add to Home screen. Sa iPhone (Safari): Share → Add to Home Screen.

## Paano ito gumagana

Kada mga 15 minuto. Bawat takbo ang nagpapasimula ng kasunod, dahil madalas laktawan ng GitHub ang schedule. Para ihinto: Actions → Update signals → "..." → Disable workflow.

1. Kukunin ang balita, economic calendar at presyo.
2. Lalagyan ng rules ang bawat balita ng asset, uri at direksiyon.
3. Susuriin ng Gemini ang mahahalagang balita. Kapag wala o naubos ito, open-source AI (Qwen3.5-4B) ang gagamitin. Kapag pumalya pareho, rules lang.
4. Itatala ang hula at mamarkahan pagkalipas ng 24 oras. Ang mga saradong market ay mamarkahan sa susunod na bukas.
5. Magpapadala ng hanggang 8 alerts bawat araw. Crypto at forex ang inuuna.

May alert lang kung kumpirmado ang balita (opisyal o dalawang magkahiwalay na source), wala pang 2 oras, malakas ang signal, at hindi magkasalungat ang AI at rules.

Lalabas lang ang porsiyento ng confidence kapag may 50 nang natapos na magkakatulad na hula.

**Calendar:** sariling page na may buwan at ang araw na pinili mo, oras-oras: CPI, jobs report, Fed (opisyal na petsa hanggang 2027), monthly options expiry, funding, pagsara ng daily candle at pagbukas ng US stock market. Sinukat sa BTC mula 2023: 2 beses ang galaw sa pagbukas ng US market, at halos karaniwan lang (1.07 beses) sa options expiry. Lumalabas lang ang ibang balita, gaya ng PPI at PCE, sa mismong linggo nila. Kailangang idagdag ang mga holiday ng US market sa 2028 (`site/calendar.js`).

**Malaking balita (CPI, jobs report, Fed):** nasa Today ang petsa, oras at kung gaano nito ginagalaw ang crypto. Kapag wala nang 24 oras, may babala sa itaas ng bawat page, at nagiging "No trade time now" ito mula 30 minuto bago ang balita hanggang humupa ang galaw (1 oras sa CPI at jobs report, 4 na oras sa Fed). Dalawa ang alert sa phone: isa sa loob ng 24 oras bago nito (8 AM hanggang 10 PM lang) at isa sa huling 75 minuto. Hiwalay ito sa 8 alerts bawat araw. Ang mga petsa hanggang 2027 ay galing sa BLS at Federal Reserve (`tools/study_news.py`). Idagdag doon ang 2028 at patakbuhin ang `python -m tools.study_news`.

**Market monitor:** nasa itaas ng Today. Tuwing magsasara ang 3h o 4h candle, sinusuri ng robot ang 61 coins at hinahayaan ang trained model na husgahan ang bawat bagong setup. Isa lang ang pinipili, ang may pinakamagandang tsansa, o wala. Sa 3h, doble ng layo ng stop ang target: mga 42% lang ang panalo pero mas malaki ang kita, kaya positibo pa rin. Sinubukan din ang 80%+ na win rate (maliit na target, malaking stop): umabot sa 81%, pero talo o tabla pagkatapos ng fees, kaya hindi ginamit. May entry, stop at target ang bawat pick, naitatala bago malaman ang resulta (`data/picks.json`), at minamarkahan pagkatapos. "Still testing" pa ang dalawa: kumita ang mga pick sa parehong test (4h: +0.05% at +0.28%, 3h: +0.47% at +0.32% bawat isa pagkatapos ng fees), pero kulang pa para masabing hindi suwerte. Wala itong alert sa phone hangga't hindi napapatunayan. Hindi nakikita ng robot ang funding at open interest dahil hinaharang ng Binance futures ang GitHub. Code: `tracker/watcher.py`, `tracker/reader.py`; training: `py -m tools.train_setups`, na gumagawa ng `monitor_model.json`.

**Radar:** nagsasabi ng UP o DOWN batay sa kung ano ang mas madalas nangyari pagkatapos ng magkakatulad na galaw (mga 11 buwan ng presyo). Maliit lang ang lamang, kaya marami pa ring mali at walang alerts mula rito. Ulitin ang pagsukat gamit ang `python tools/study_radar.py`.

## Mga limitasyon

- Hindi direktang nababasa ang X dahil may bayad ito. Makukuha lang ang posts na ibinalita ng news sites.
- Hindi opisyal na API ang Yahoo Finance at puwedeng maputol.
- Grey area sa patakaran ng GitHub Actions ang ganitong gamit at puwede itong ihinto ng GitHub. Puwede ring patakbuhin sa PC.
- Public ang code, mga balita at mga hula. Hindi public ang mga secret.

## Sa PC

```
python -m tracker.main run
python -m http.server 8000 -d site
python -m unittest discover -s tests
```

Mababago ang feeds, coins, keywords at alert limits sa `config.json`.

## LONG, SHORT o WAIT

- **LONG** o **SHORT**: lalabas lang kapag kumita, pagkatapos ng tinatayang fees, ang magkakatulad na lumang kaso, at walang senyales na sumasalungat. Puwede pa ring malugi.
- **WAIT**: walang sapat na batayan. Ito ang madalas mong makikita.
- **Big move likely**: malamang na gumalaw nang 8% o higit pa sa loob ng 24 oras. Hindi nito sinasabi kung pataas o pababa.

Para ulitin ang pag-aaral: `python tools/study_radar.py`, at `python tools/train_big_move.py` (kailangan ng numpy ang pangalawa).

## Spaghetti Chart

Magkakasama ang mga coin sa iisang chart, live mula sa Binance. Pumili ng timeframe, ng dami ng coin, o ng isang coin na susundan. Kapag may bagong coin sa Binance, lalabas ito habang bukas ang page.

- Live ang presyo at chart. Ang balita, LONG, SHORT at WAIT ay sumusunod pa rin sa update ng GitHub.
- Mga 45 MB bawat oras ang gamit na data habang bukas ang page na ito, kaya mas mainam sa Wi-Fi.
- **Timeframe:** dropdown na tulad ng sa TradingView (Minutes, Hours, Days). Ang may star ay nananatiling button sa tabi. Naaalala ang huling pinili.
- **Find a coin in the chart:** i-type ang coin at piliin. Lilinaw ang linya nito at lalabo ang iba. Kung wala pa sa chart, idadagdag ito. Burahin ang nakasulat para bumalik sa dati.
- Hango ang ayos sa "Multi-Asset Performance [Spaghetti]" ni Leviathan sa TradingView. Sariling code ito.

## Exchange at category (Spaghetti Chart)

- **Exchange:** Binance Perpetual (futures) ang default. Puwede ring OKX, Bybit, BingX o Bitget, at Perpetual o Spot. Mga coin lang na nasa napiling platform ang lalabas.
- **Presyo:** laging galing sa Binance spot, kaya puwedeng may kaunting pagkakaiba sa presyo ng ibang exchange. Ang mga coin na wala sa Binance spot ay nakalista sa ibaba ng chart, pero walang linya.
- **Bagong coin:** sa Binance spot, lumalabas agad. Sa Perpetual ng lahat ng exchange, tinitingnan ng app bawat 10 minuto habang bukas ang Spaghetti Chart. Ang Spot ng ibang exchange ay ina-update sa bawat takbo ng GitHub.
- **Category:** AI, Meme, DeFi, ecosystems at iba pa, mula sa CoinGecko.

## Confluence indicator (BTC.D)

Limang check para sa altcoins: cheat sheet, galaw ng altcoins ngayon, cheat sheet sa mas mahabang timeframe, trend ng altcoins, at trend ng BTC. Bullish o Bearish kapag 4 o higit ang magkakasundo at walang kontra. "Leans" kapag lamang ng 2. Mixed kapag hindi. Hindi pa ito napatunayang nakakahula: malapit sa 50% ang resulta sa past test (`py -m tools.study_dominance`).

## Correlation

Green ang magkasabay gumalaw, red ang magkasalungat. Kasama ang USDT.D, BTC.D, ALTS, NASDAQ, DXY at VIX (`tracker/market.py`). Huling 30 tapos na araw ang gamit. Hourly prices ang basehan ng forex, DXY at commodities, dahil presyo sa simula ng araw ang "close" ng forex sa daily data ng Yahoo.

## Category rotation (Spaghetti Chart)

Pindutin ang **Category rotation** (**Categories** sa phone) para maging isang linya ang bawat category (BTC, ETH, Altcoins, AI, Meme at iba pa). Ipinapakita ng table ang galaw ng presyo, kung lamang ang bumibili o nagbebenta, at kung lumalaki ang bahagi nito sa trading. Hindi nito nakikita kung institusyon ang bumibili. Sa test sa 330 araw, 51% lang ng "moving into" ang nakatalo sa ibang category kinabukasan, kaya pang-obserba lang ito.

**Heatmap:** nasa ibaba ng Category rotation. Isang kahon bawat category, pinagsama ang lahat ng coin nito, may live na porsiyento at volume kumpara sa karaniwan. Pindutin ang kahon para makita ang mga coin. Puwedeng pumili ng oras mula 5 minuto hanggang 7 araw.

## Tools (setups, EMA 36, pulse, volatility)

Hango sa mga tool ng KreiosLabs at Laevitas ang mga ideya. Sarili nating code at datos ang gamit (`site/tools.js`), at sumusunod sa live na presyo ng platform na pinili mo. Hindi nito binabago ang LONG, SHORT, WAIT o ang alerts.

- **Setups:** 26 na setup sa apat na category, para sa long at short. **Indicators:** EMA 13, 20, 36 at 50 bounce, MA 200 bounce, Supertrend bounce, Early RSI divergence. **Strategy:** Momentum, Pullback, Reversal. **Price action:** Breakout o Breakdown, Sweep, Sweep in FVG, Support bounce o Resistance rejection, Break and retest. **Trendline patterns:** Trendline bounce at break, Channel, Range, Triangle, Wedge, Flag, Pennant, Double bottom o top, Head and shoulders. Mga dropdown ang pagpili ng platform, timeframe, category, setups at indicators. Mga button ang direksyon at ang mga naka-star; naka-star na sa simula ang 15m, 1h, 4h at 1D, at ang MA 200 bounce, Momentum, Breakout at Sweep. Sa Timeframe, lagyan ng star ang mga gusto mo para manatili silang button sa tabi ng dropdown (naka-save sa device). Sa dropdown na Setups, pindutin ang "Add or remove setups" para maghanap, magdagdag at mag-alis. Nakasulat doon kung ilang coin ang na-check at ilan ang may ganoong setup ngayon. Kapag may napili ka na, makikita kung ilang coin ang matitira kapag nagdagdag ka pa ng isa. May star din ang bawat setup para maging button ito. Puwedeng pumili ng ilang setup nang sabay bilang filter: lahat dapat (sa iisang direksyon) o kahit alin. Lumalabas sila mula 1m hanggang 1W (hanggang 1M ang chart). Nasubukan sa lumang data ang 15m hanggang 1D. **Confirmed:** sarado na ang candle. **Forming:** bukas pa, kaya puwedeng mawala. **Weakening:** nasa huling saradong candle pero wala na ngayon.
- **Oras ng bawat setup:** kung kailan nag-forming, na-confirm at nag-weakening, sa oras ng phone o computer mo. Ang Confirmed ay ang pagsara ng candle. Tinataya mula sa mas maliliit na candle ang Forming at Weakening kapag nangyari bago mo binuksan ang page.
- **Platform at market:** Binance, OKX, Bybit, Bitget, Gate, HTX o BingX; Perpetual o Spot (nakatago muna ang futures na may end date dahil kulang sa data); Top 100 o lahat ng coin na nakalista roon (`site/feed.js`). Kapag hindi mabasa ang platform (naka-block sa network, o BingX na hindi nagpapabasa sa website), mga coin pa rin ng platform ang lalabas pero presyo at candles ng Binance futures ang gamit. Hanggang 2 segundo lang maghihintay ang app, tatandaan ang hinarang nang isang araw ("Binance prices" sa dropdown), at kusang lilipat sa sariling data ng platform kapag sumagot ito. Nakasulat din kung gaano kalayo ang presyo ng dalawa (CoinGecko). Nakalista sa page ang mga coin na walang candles.
- **Kapag ayaw sumagot ng Binance:** hihintayin muna ng app ang susunod na minuto, dahil doon nagsisimula ulit ang bilang ng Binance, at kusa itong magpapatuloy. Live pa rin ang presyo dahil galing ito sa WebSocket stream ng Binance futures, na hindi kasama sa limit (`runTape` sa `site/feed.js`). Kapag wala pa ring listahan ng coin matapos ang 2.5 minuto (5 minuto kung may naka-save na listahan), Binance spot ang gagamitin. Gate o HTX lang kapag ayaw rin sumagot ng Binance spot.
- **Bilis:** naka-save sa browser ang candles (`site/saved.js`), kaya mabilis ang ikalawang bukas at mga bagong candle na lang ang kinukuha. Binibilang din ang mga request kahit mag-refresh o magbukas ng ibang tab, para hindi lumampas sa limit ng Binance.
- **Page ng bawat coin:** pindutin ang kahit anong coin para makita ang chart nito (`#/coin/LINK`). May TradingView chart doon na puwedeng piliin ang exchange: Binance, OKX, Bybit, BingX, Bitget, Gate, HTX, KuCoin, MEXC o Phemex. Naipapakita lang iyon ng app; hindi nito nababasa ang numero.
- **Isang timeframe lang:** kung anong timeframe ang pinindot, iyon lang ang setups at bids na lalabas. Sa 4h lang may signal, dahil iyon lang ang may setup na pumasa sa test; practice ang iba.
- **Indicators:** Hue (band ng EMA 34 ng high at EMA 39 ng low, EMA 36 sa gitna), Hull (Hma 55), EMA 36, EMA 13, MA 200 at RSI divergence (RSI 14, 5 candle sa magkabilang gilid ng bawat turn, hanggang 60 candle ang layo). Sa chart, may RSI sa ilalim ng candles at may linya sa bawat divergence. 1,509 na rules ng divergence ang sinubukan sa 7 timeframe at walang pumasa, kaya pangkumpirma lang ito at walang boto sa signals. Puwedeng idagdag o alisin ang bawat isa, o pagsamahin lahat. Iisang pili ang sinusunod ng chart, ng listahan ng coins na nagkakasundo, at ng "indicators agree" sa Setups. Sa test, walang malinaw na kumita sa mga ito pagkatapos ng fees, kaya pangkumpirma lang. Puwedeng baguhin ang settings ng Hue at Hull (Hue settings, Hull settings); naka-save ang mga ito sa mismong device. Nasubukan ang Hull sa length na 55 at 200 lang.
- **Automatic na guhit:** sa chart ng coin, pindutin ang **Trendlines** o **Support and resistance** at ang app na ang guguhit at magbabasa (`site/patterns.js`). Libre ito at sariling code. Naka-off sa simula at tinatandaan ang pinili. Kapag walang pattern, ang pinakamalinaw na linya ang iguguhit, o sasabihing walang malinaw.
- **Lumang candles at sariling guhit:** i-drag pakanan ang chart ng coin para bumalik sa nakaraan; kusang kinukuha ang mas lumang candles hanggang sa pinakauna. Nasa tabi ng chart ang mga gamit sa pagguhit (`site/draw.js`): trend line, ray, extended line, arrow, horizontal at vertical line, parallel channel, Fib retracement at extension, long at short position, rectangle, brush, text at measure. May magnet, undo, redo, tago at bura. Naka-save ang guhit sa mismong device bawat coin at lumalabas sa lahat ng timeframe. Shortcuts: Alt+T, Alt+H, Alt+V, Alt+F, Ctrl+Z, Delete at Esc.
- **EMA 36:** kung nasa ibabaw o ilalim ng EMA 36 ang coin sa 1h, 4h at 1D. Nasa tabi rin ito ng LONG o SHORT ng crypto.
- **Pulse:** dashboard ng buong market: trend ng Bitcoin sa limang timeframe, pinakamalakas na sector (gitnang coin ng bawat isa), ilang coin ang nasa bawat trend sa huling 30 candles, top gainers at losers, at sentiment. May dalawang set ng averages: **Fast** (EMA 22, MA 25, MA 35; ito ang simula) at **Slow** (EMA 13, EMA 36, MA 200). Hindi inilalathala ng KreiosLabs ang averages ng Market Pulse nila. Ang Fast ang pinakamalapit na simpleng tugma sa chart nila noong December 26, 2026: 7% ng coins ang nasa ibang trend, kumpara sa 28% sa Slow.
- **How to use:** may mga hakbang sa itaas ng Pulse at ng Volatility. Bukas ito sa simula, at mananatiling sarado kapag isinara mo.
- **Volatility:** gaano kalaki ang inaasahang galaw. Galing sa options ng Deribit ang sa BTC, ETH, SOL, XRP, HYPE, AVAX at TRX. Galing sa huling 7 araw ng candles ang sa bawat coin. Laki ng galaw lang ito, hindi direksyon.
- **Dalawang grupo ang Tools:** Tools (Setups, Indicators, EMA 36, Pulse, Volatility) at Strategies (Crash buy, Panic buy, Monitor picks; may dropdown ng timeframe ang unang dalawa, at All ang nakapili sa simula), ang mga kumpletong strategy na may entry, target at stop.
- **Pagsusuri sa mismong chart (`site/trades.js`):** kusang iginuguhit ng app ang plano nito: saan bibili, saan magte-take profit, saan susuko, ang inaasahang galaw, at ang mga nakaraang kunwaring trade at resulta nila. Nasa Crash buy, Panic buy at Monitor picks (piliin ang coin at timeframe ng chart), at sa chart ng Setups gamit ang button na **Setup bids** (naka-on sa simula). Kunwari lang ang lahat; walang order na ipinapadala. Ang kunwaring trade ng setup: pasok sa pagsara ng candle, 2 ATR ang target at stop, 24 candle ang pinakamatagal, bawas ang 0.2% fees. Karamihan sa mga setup ay hindi pumasa sa test.
- **Technical analysis sa chart:** may numero ang bawat hakbang ng strategy, sa chart at sa paliwanag sa ilalim: trend (MA 200 ng tamang timeframe), mga candle na sinukat, layo ng buy, target at stop sa ATR, at ang huling oras. Kasama ang trendlines, support at resistance. Puwedeng itago ang bawat isa (**Strategy steps**, **Trendlines**, **Support and resistance**). Sa **Show**, puwedeng buksan ang nakaraang trade at makita ang pagsusuri sa oras na iyon, na hindi gumagamit ng mga sumunod na candle.
- **Hindi gumagalaw ang bid:** kapag nailagay na ng Crash buy o Panic buy ang bid, pareho ang presyo nito hanggang mabili, matapos ang trend, o lumayo ang market nang higit sa 1 ATR. Saka lang mag-iisip ng bago. Sinubukan ito laban sa bagong presyo bawat candle (`KEEP=0` sa `tools/study_crash.mjs`): halos pareho ang resulta. Ang bid na hindi kailanman ina-adjust ay mas mahina. Ang robot ang may hawak ng mga bid (`data/dips.json`) at iyon ang sinusunod ng page.
- **Setup bids:** isang bid lang sa bawat coin, pagkatapos magsara ang candle, at kapag pumasa lang sa apat na check: tamang panig ng MA 200 ang coin, tamang panig ng MA 200 ang Bitcoin, sang-ayon ang mga indicator, at hindi pa malayo sa EMA 36. Nasa lahat ng timeframe. May pagpipilian na **Exit**: **Balanced** (take profit at stop na 2 ATR, 24 candle; 60% at 59% ang panalo, +0.93% at +0.85% bawat isa), **Small stop** (ito ang nakatakda sa simula; stop 1.5 ATR, take profit 3 ATR, RR 1:2; 45% at 44% ang panalo, +1.06% at +1.08% bawat isa), **Take half early** (kalahati sa 1 ATR, tapos stop sa entry at ang natira ay hanggang 3 ATR; 75% at 74% ang panalo, +0.69% at +0.73% bawat isa) o **High win rate** (take profit 1 ATR, stop 3 ATR, 48 candle; 79% at 83% ang panalo pero +0.37% at +0.85% lang bawat isa, at ang isang buong talo ay katumbas ng mga 3 panalo). Trendline break short sa 4h lang ang may ganitong resulta. Nakalista ang mga strategy; pindutin ang isa at lalabas sa ilalim nito ang mga coin, ayon sa Current, Working, Waiting o History. **Favorite tools:** may ★ ang bawat drawing tool, at ang mga may ★ ay nasa maliit na bar na puwedeng i-drag sa chart.
- **Try-out (`site/tryout.js`):** hiwalay na tab para sa mga setup na mataas ang win rate sa training pero hindi pa napatunayan: Trendline break short at Symmetrical triangle short sa 8h, Take half early ang exit, sa malalaking coin lang. Hindi sila nagiging signal.
- **Range play (`site/range.js`) at RektProof (`site/rektproof.js`):** dalawang hiwalay na tab para sa mga strategy na galing sa labas: Range Deviation ni @Tims9101 at ang mga ideya ng RektProof course. Malalaking coin lang, at puwedeng piliin ang timeframe mula 1m hanggang 1W. Practice lang ang mga bid at hindi sila nagiging signal. Nasa `site/plays.js` ang sinusunod ng parehong tab: kailan napuno ang bid, kailan ito nagsara, at ang drawing. Kapareho ng Setup bids ang disenyo: pindutin ang strategy, tapos ang coin, para makita ang live chart na may nakaguhit na setup.
- **Timeframe:** ang pinili sa itaas ("Bids on") ang nagtatakda kung aling mga bid ang lalabas. Sa loob ng chart ("View chart on"), puwedeng tingnan ang kahit anong timeframe at hindi nagbabago ang bid. Ganito sa Setup bids, Setups, Watchlist, Try-out, Indicators, Range play at RektProof. Sa Range play at RektProof, unti-unting chine-check ng app ang lahat ng 13 timeframe habang bukas ang tab, at makikita ang bilang ng bids sa "Bids on every timeframe".
- **Sort by time:** sa Setup bids, Try-out, Range play at RektProof, puwedeng ayusin ang listahan ayon sa strategy, pinakabago (Latest first) o pinakaluma (Oldest first). Laging nasa ilalim ng strategy ang mga coin. Sa “One list, latest first” lang nasa iisang listahan ang lahat ng bid. Ang oras ay kung kailan inilagay ang bid, o kung kailan nagsara kapag nasa History.
- **Ayos ng mga page:** pangalan at **Find a coin** sa itaas, isang hanay ng mga pangunahing pagpipilian, tapos ang maikling sagot at ang listahan. Ang hindi araw-araw na ginagamit (halimbawa Strategy, Signals only at Exit sa Setup bids) ay nasa **Filters**, na nagsasabi kung ilan ang nakabukas. Ang mahabang paliwanag ay nasa isang linya na puwedeng buksan.
- **Direction:** sa Setup bids, Try-out, Range play at RektProof, puwedeng pumili ng Both, Long o Short, kapareho ng sa Setups. May sariling pinili ang bawat tab, at sumusunod dito ang mga bilang at ang History. Short lang ang mga setup ng Try-out.
- **Setup trades, Earlier bids at Show:** nasa chart din ng Range play at RektProof. Sa Setup trades, puwedeng alisin at ibalik ang guhit ng setup, at naaalala ito. Sa Earlier bids at Show, makikita ang mga natapos na bid ng coin ayon sa napiling strategy.
- **Watchlist ng bawat tab:** may sariling watchlist at notes ang Range play at RektProof, hiwalay sa Watchlist tab. Naka-save ito sa browser na ginagamit.
- **Test ng bawat timeframe (`site/play_tests.js`):** walang setup na malinaw na kumita sa parehong panahon, sa kahit anong timeframe. Sa 1m hanggang 45m, talo ang halos lahat dahil mas malaki ang fees kaysa sa galaw. Mas maikli ang panahon ng test ng 1m hanggang 45m.
- **Resulta ng test sa 4h (hanggang Setyembre 2024 | pagkatapos, may fees at funding):** walang pumasa. Range play, With the trend: 62% at +1.65% | 62% at +1.03%, pero 150 at 236 na bid lang kaya puwedeng suwerte. RektProof, Order block na malayo ang stop: 52% at +0.30% | 52% at +0.20%. Fair value gap: 40% at +0.65% | 35% at −0.01%. 0 sa 410 na version ang malinaw na kumita sa parehong panahon.
- **Chart sa bawat coin ng Setup bids (`site/setup_look.js`):** may maliit na chart ang bawat coin: ang linya at pangalan ng setup, kung saan mag-bid, magte-take profit at susuko. Nauuna ang mga signal, at may tatak na **Practice** ang mga hindi pumasa sa test. Pindutin ang coin para sa malaking chart.
- **Mas malinis na pages:** may isang linyang paliwanag sa itaas ng bawat page ng Tools. Ang platform at coins ay nasa **Change**, ang ibang filter ay nasa **More filters**, at ang mahahabang paliwanag ay nakatago at bumubukas sa isang pindot. Sa Setups, 3 setup lang muna ang ipinapakita sa bawat coin. Walang inalis na feature.
- **Menu:** nasa itaas lang, 4 na button: **Today** (Overview, Calendar, Record), **Scanner** (Setup bids, Setups, Indicators, EMA 36, Radar), **Strategies** (Strategy bids, Crash buy, Panic buy, Monitor picks) at **Market** (Pulse, BTC.D, Volatility, Correlation, Spaghetti). Ang guhit sa ilalim ng menu ay ang market: berde ang bahagi ng coins na tumaas sa 24 oras, pula ang bumaba. Nagtatago ang menu kapag nag-scroll pababa at bumabalik kapag pataas.
- **Signal o practice:** **Signal** lang kapag ang setup ay kumita pagkatapos ng fees sa dalawang magkahiwalay na panahon (`tools/study_setup_bids.mjs`). Sa mga 500 na resulta, isa lang ang pumasa: **Trendline break short sa 4h** (64% at 61% ang panalo, +1.35% at +0.96% bawat isa), at sa 61 na malalaking coin lang. Sa ibang coin, 52% at +0.04% lang. Practice ang lahat ng iba.
- **Which setups work:** sa Setup bids, makikita ang resulta ng bawat setup sa piniling timeframe, at kung bakit nag-bid ang app sa bawat coin.
- **Magkahiwalay na bids:** **Setup bids** sa Tools (mula sa Setups, may timeframe) at **Strategy bids** sa Strategies (Crash buy, Panic buy, Monitor picks). May filter na **Working** (nakapasok na) at **Waiting**. Sa Strategy bids, ang Waiting ay bid na hindi pa naaabot ng presyo. Sa Setup bids, nakaabang din ang bid sa nakapirming presyo. May **New** kapag wala pang 12 oras. Kunwaring bid lang ang lahat.
- **Naka-abang na bid:** pagkatapos ng setup, naglalagay ang app ng bid na 0.1 ATR na mas maganda sa pagsara ng candle (0.25 ATR sa Try-out), at hindi na ito gumagalaw. Naghihintay ito ng 6 na candle; kapag hindi naabot, tapos na (Not bought). Sa test, Trendline break short sa 4h: 60% at +0.93% (hanggang Setyembre 2024), 59% at +0.85% pagkatapos, at 9 sa 10 bid ang napupunan. Mag-bid agad: kapag nahuli ng isang candle, wala pang kalahati ng kita ang natira. Ang **Planned** ay setup na binubuo pa. Sa 60 na pinakamaraming trade noong panahong iyon (walang silip sa hinaharap): 59% at +1.09%, tapos 58% at +1.27%.
- **Humihinto ang bid:** kapag nasagi ng presyo ang take profit o stop, tapos agad ang bid, kahit hindi pa sarado ang candle. Saka lang maghahanap ang app ng bagong setup. Ang Crash buy at Panic buy ay sumusuko lang kapag nagsara ang candle sa ilalim ng stop, dahil ganoon sila sinubukan.
- **History:** lahat ng natapos na bid, may Wins, Losses at Not bought, ang ginamit na setup, at ang panalo at kita ng bawat setup pagkatapos ng fees. Pindutin ang isa para makita ang chart noon. Sa Strategy bids, kasama ang mga dating bid ng Crash buy at Panic buy mula sa huling 1,000 candle, at may pagpipilian ng timeframe.
- **Earlier bids:** dropdown para makita ang mga nakaraang bid sa chart: Worked, Did not work, o Not bought. Sa **Show**, mabubuksan ang isa at makikita ang pagsusuri noon.
- **Status (Setups at Indicators):** dropdown para piliin kung Confirmed, Forming o Weakening lang ang ipapakita, may bilang ng coins bawat isa. Walang Weakening sa Indicators.
- **Crash buy (1h at 4h):** strategy na bumibili lang kapag may biglang bagsak. Buy limit na malayo sa ilalim ng presyo (6 ATR sa 1h, 4 ATR sa 4h), para sa 20 coin na pinakamaraming trade, kapag nasa ibabaw ng MA 200 ang coin at ang BTC. Benta sa +1 ATR, o kapag nagsara ang candle nang 3 ATR sa ilalim ng entry, o pagkatapos ng 12 candle. Mas mahigpit na test (top 20 coins ng bawat buwan, kasama ang mga inalis na sa Binance, 5m candles sa loob ng trade, tatlong oras ng simula ng candle, bawas ang 0.2% fees): **1h**, 2021 hanggang Agosto 2024 (dito pinili ang rules) 364 trades, 96.4% panalo, +1.25% bawat isa; Setyembre 2024 hanggang Nobyembre 2026, 110 trades, 80.0%, +0.49%. **4h**, 497 trades, 91.1%, +2.83%; pagkatapos 151 trades, 80.1%, +0.55%, at talo noong 2025 at 2026. Mas mahina ito kaysa sa unang nailathala na resulta ng 4h (87.2%, +2.09%). Sinubukan din ang 15m (72.8%, +0.27%) at 8h (88.6%, pero −1.15%), kaya hindi idinagdag. "Still testing" pa pareho. Ang robot ang nagmamarka ng bawat trade gamit ang saradong candles (`data/dips.json`). Code: `tracker/dips.py`, `site/dips.js`; test: `node --max-old-space-size=6000 tools/study_crash.mjs 60` (o `240`).
- **Panic buy (15m scalp, 2h intraday, 4h day trade):** gaya ng Crash buy, pero ang buy limit ay nasa malayong ilalim ng pinakamababang presyo ng mga huling candle. 15m: 10 ATR sa ilalim ng low ng 24 candle, target +2 ATR, kapag nasa ibabaw ng MA 200 sa 4h ang coin at ang BTC. 2h: 3 ATR sa ilalim ng low ng 96 candle, at 4h: 3 ATR sa ilalim ng low ng 24 candle, target +1 ATR, kapag nasa ilalim ng MA 200 sa 4h ang dalawa. Stop kapag nagsara nang 6 ATR sa ilalim ng entry, o pagkatapos ng 12 candle. Test pagkatapos ng 0.2% fees, Setyembre 2024 hanggang Nobyembre 2026: **15m** 118 trades, 89.8% panalo, +0.84%; **2h** 333 trades, 90.1%, +1.63%; **4h** 194 trades, 91.2%, +2.57%. Sa 20 ibang coin (rank 21 hanggang 40) na hindi ginamit sa pagpili: 96.9% at +0.39%; 88.9% at +1.16%; 91.9% at +2.72%, pero may mga talo na 43% hanggang 60% sa isang trade. Ang rule na pababang market sa 2h at 4h ay napili matapos makita ang mas bagong trades. Test: `node --max-old-space-size=6000 tools/study_crash.mjs 15 panic` (o `120`, `240`; dagdagan ng `next` para sa ibang coins).
- **Pindutin ang coin** para sa chart (Candles o Line), paliwanag, EMA 36 at normal na galaw.

**Resulta ng test** (`py -m tools.study_setups`, ilang minuto kapag may naka-save nang candles): Sa mga unang setup, Momentum long sa 4h lang ang malinaw na nakatalo sa karaniwang coin (+0.30% bawat 14 candle). Sa mga dinagdag, MA 200 bounce long sa 1h lang ang pumasa, at maliit ang kita (+0.09%). Sa mga trendline pattern at support at resistance (208 na resulta), Descending triangle short sa 4h lang ang pumasa: +0.23% pagkatapos ng fees sa 633 na kaso. Sa ganito karaming test, puwedeng suwerte lang iyon. Hindi pumasa ang EMA 36 bounce at ang iba pa, kaya panghanap at pangkumpirma lang ang mga iyon. Nanatili ang presyo sa inaasahang 24-hour na galaw sa 72% ng mga kaso (78% sa BTC gamit ang Deribit).

**Training ng mga setup** (`py -m tools.train_setups`, kailangan ng Node; ilang minuto bawat timeframe): isang model bawat timeframe mula 1m hanggang 1D, gamit ang lahat ng 26 setup at 61 coin. Itinakda ang mga patakaran bago ang unang test. Sinubukan ito sa mga candle na hindi pa nakita ng model. Mas madalas manalo ang pinakamagandang grupo kaysa sa pinakamahina sa lahat ng timeframe, pero walang timeframe na maaasahang kumita pagkatapos ng 0.2% na fees. 1m lang ang pumasa sa patakaran ng pagkakahanay, at −0.19% pa rin bawat trade ang pinakamagandang grupo nito. Kaya walang grade ang mga setup sa app; nasa ilalim ng "How each setup did on past candles" ang buong resulta. Kulang ang candle ng 1W at 1M para i-train. Hindi kasama ang mga coin na nawala na, kaya puwedeng mas mababa ang totoong resulta.

### Market emotions

Nasa **Market** ang tab, sa dulo pagkatapos ng Spaghetti. May gauge na may karayom para sa lahat ng coins ngayon at isa para sa Fear & Greed Index. Ipinapakita kung aling coins ang greedy at alin ang fearful, mula 0 (takot) hanggang 100 (greed), sa napiling timeframe. Galing ang score sa RSI, sa puwesto ng presyo sa huling 50 candles, at sa layo nito sa EMA 36. Katabi nito ang Fear & Greed Index ng alternative.me, na binabasa ng GitHub isang beses bawat oras. Hindi ito signal: sa test sa 61 coins, halos walang pinagkaiba sa ibang coins ang sumunod na galaw ng greedy at fearful.

**Market cycle:** 13 stage mula Disbelief at Hope hanggang Capitulation at Depression, para sa BTC at sa bawat coin. Galing ang stage sa EMA 36, MA 200, layo ng presyo sa MA 200, at sa score. Pindutin ang stage para makita ang mga coin. Hindi rin ito signal: walang stage na malinaw na mas maganda sa parehong panahon ng test.

## BTC.D (Bitcoin dominance)

Ipinapakita ng tab na ito ang bahagi ng Bitcoin sa kabuuang halaga ng crypto, mula 1m hanggang 1M. Pandagdag na kumpirmasyon lang ito at hindi nito binabago ang LONG, SHORT o WAIT.

- **Timeframe:** nasa itaas, at kasama mo habang nag-i-scroll. Buttons ang mga naka-★, at nasa dropdown ang 13 lahat. Pareho ang ★ dito at sa Tools. Sumusunod dito ang buong page.
- **Malaking sagot:** kung tumataas, bumababa o hindi gumagalaw ang altcoins ngayon, at kung alin ang mas malakas, Bitcoin o altcoins. Live ito at hindi hula.
- **Green na nagbi-blink:** ang row ng cheat sheet na nangyayari at tumatama ngayon. **Dilaw:** nangyayari, pero hindi tumatama ang altcoins. **CLOSEST NOW:** pinakamalapit na row, pero halos hindi gumagalaw ang BTC.D.
- **BTC.D chart:** galing mismo sa TradingView. Pindutin ang "Show BTC.D chart from TradingView" para lumabas. Hindi nababasa ng app ang numero nito, kaya Binance at CoinGecko ang gamit sa kuwenta.
- **Past test results:** resulta sa lumang data. Maliit ang mga lamang, kaya puwedeng nagkataon lang.
- **BTC dominance agrees o disagrees:** nasa tabi ng LONG o SHORT ng altcoin, batay sa 4h.
- **Crowded coins:** mga coin na siksikan ang long o short sa Binance futures, batay sa funding rate at open interest. Babala ito, hindi signal.
- **Chart:** magkakasama ang BTC.D, BTC at altcoins, at gumagalaw kasabay ng live na presyo sa Binance.
- Galing sa CoinGecko ang numero, tapos sumasabay sa live na presyo. Tinataya ang nakaraan mula sa presyo sa Binance at supply ngayon, kaya puwedeng may kaunting pagkakaiba sa TradingView.

Para ulitin ang test: `python -m tools.study_dominance` (mga 4 na minuto).
