export const recordStyles = String.raw`:root {
  color-scheme: dark;
  font: 15px/1.5 system-ui, "Microsoft YaHei", sans-serif;
  --bg: #111417; --surface: #1a1e22; --raised: #24292e; --text: #ebe9e3; --muted: #a6adb4;
  --line: #363a3e; --faint: #2b3035; --gold: #ebc68a; --red: #ff9b8e; --green: #78d3b2;
  --canvas-highlight: #25231f; --balance-highlight: #242728; --selected: #3b3326; --selected-line: #79613c;
}
@media (prefers-color-scheme: light) {
  :root {
    color-scheme: light;
    --bg: #f6f4ee; --surface: #fffefa; --raised: #eeeae2; --text: #292520; --muted: #655f56;
    --line: #d6cfc1; --faint: #eae5dc; --gold: #80551b; --red: #a2362d; --green: #156c54;
    --canvas-highlight: #f4ecdd; --balance-highlight: #f7f2e7; --selected: #eee3cf; --selected-line: #b39865;
  }
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; min-height: 100vh; color: var(--text); background: var(--bg); font-variant-numeric: tabular-nums; }
main { margin: auto; padding: 0 clamp(18px, 4vw, 54px) 24px; }
.page-header, .history-header, .actions, .row-head, .tabs, .result-header, nav, .pager, .segments {
  display: flex; align-items: center; flex-wrap: wrap; gap: .48rem;
}
.page-header { padding: 1rem 0; border-bottom: 1px solid var(--line); gap: .8rem; }
.page-header > div { min-width: 0; overflow-wrap: anywhere; }
.page-header .actions { margin-left: auto; }
.brand {
  width: 38px; height: 38px; background: var(--gold); clip-path: polygon(50% 0,98% 25%,98% 75%,50% 100%,2% 75%,2% 25%,50% 0,50% 9%,10% 30%,10% 70%,46% 89%,46% 54%,18% 39%,18% 30%,50% 47%,82% 30%,82% 39%,54% 54%,54% 89%,90% 70%,90% 30%,50% 9%);
}
.history-header, .row-head, .result-header { justify-content: space-between; }
h1, h2, p { margin: 0; }
h1 { font-size: 1.38rem; font-weight: 650; letter-spacing: .055em; line-height: 1.35; }
h2 { font-size: 1rem; margin: 0 0 .6rem; }
h2 span { margin-inline-start: .6rem; font-size: .78rem; font-weight: 400; color: var(--muted); white-space: nowrap; }
.muted, time, small { color: var(--muted); }
small, time, header p, #export-state { font-size: .81rem; }
svg { flex: none; width: 1.14em; height: 1.14em; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
button, select, input {
  min-width: 0; max-width: 100%; min-height: 2.28rem; padding: .38rem .68rem;
  border: 1px solid var(--line); border-radius: .42rem; background: var(--surface);
  color: var(--text); font: inherit; font-size: .88rem;
}
button, select { cursor: pointer; white-space: nowrap; }
button { display: inline-flex; align-items: center; justify-content: center; gap: .36rem; }
select {
  appearance: none; padding-right: 1.7rem; text-overflow: ellipsis;
  background-image: linear-gradient(45deg, transparent 50%, var(--muted) 50%),linear-gradient(135deg, var(--muted) 50%, transparent 50%);
  background-position: right .95rem center,right .65rem center; background-size: .31rem .31rem; background-repeat: no-repeat;
}
button:hover:enabled, select:hover, input:hover { border-color: var(--gold); }
button:disabled { cursor: default; opacity: .48; }
:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
button.primary { background: linear-gradient(110deg,#f1d7a5,#dbb371); color: #31220e; border-color: #edc78b; font-weight: 650; padding-inline: 1rem; }
button.primary:hover:enabled { filter: brightness(1.08); }
.account { display: flex; min-width: 0; }
header .actions input { width: 12rem; }
.account select { max-width: min(17rem, calc(100vw - 38px)); }
.wallet { margin: .9rem 0; }
.balance-header { display: flex; align-items: center; flex-wrap: wrap; gap: .45rem; margin-bottom: .45rem; }
.wallet .balance-header h2 { margin: 0 auto 0 0; }
.balance-header button { min-height: 1.6rem; padding: .12rem .45rem; font-size: .8rem; color: var(--muted); }
.balances { display: grid; grid-template-columns: minmax(0, 1fr); gap: .55rem; }
.balance-row { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: inherit; }
.balance {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "name icon" "amount amount" "time time" "review review";
  align-content: start; container-type: inline-size; padding: .65rem .78rem; border-bottom: 1px solid var(--line); column-gap: .45rem;
  min-width: 0; border-radius: .45rem .45rem 0 0; background: linear-gradient(140deg, var(--balance-highlight), var(--surface));
  overflow-wrap: anywhere;
}
.balance-name { grid-area: name; display: flex; flex-wrap: wrap; align-items: baseline; align-self: center; column-gap: .35rem; line-height: 1.3; }
.balance-icon { grid-area: icon; inline-size: clamp(30px, 5vw, 44px); aspect-ratio: 1; object-fit: contain; }
.balance strong { grid-area: amount; font-size: 1.48rem; font-weight: 650; color: var(--gold); font-variant-numeric: tabular-nums; line-height: 1.2; }
.balance strong { font-size: clamp(1.05rem, 18cqi, 1.48rem); }
.balance time { grid-area: time; margin-top: .2rem; }
.balance-review { grid-area: review; margin-top: .2rem; }
.balance-id { font-size: .75rem; white-space: nowrap; }

.history { margin-top: .65rem; min-width: 0; }
.history-header { padding: .45rem 0; border-bottom: 1px solid var(--line); }
.tabs { gap: .15rem; }
.tabs button { color: var(--muted); font-weight: 600; font-size: .96rem; border-color: transparent; background: transparent; padding: .55rem .72rem; }
.tabs button[aria-pressed=true] { color: var(--gold); background: linear-gradient(transparent 40%, var(--selected)); border-bottom: 2px solid var(--gold); border-radius: 0; }
.segments { gap: 0; padding: 2px; border-radius: .45rem; background: var(--surface); border: 1px solid var(--line); }
.segments button { color: var(--muted); border-color: transparent; background: transparent; min-height: 1.88rem; padding: .22rem .6rem; }
.segments button[aria-pressed=true] { color: var(--gold); background: var(--selected); border-color: var(--selected-line); }
.filters { display: flex; gap: .64rem; flex-wrap: wrap; align-items: flex-end; margin-top: .85rem; }
.filters label { flex: 1 1 7rem; min-width: 0; color: var(--muted); font-size: .8rem; }
.filters label.time-filter { flex: 1.15 1 13.6rem; }
.filters label.keyword { flex: 2 1 12.8rem; }
.keyword div { position: relative; }
.keyword svg { position: absolute; top: 50%; transform: translateY(-50%); left: .65rem; font-size: .97rem; }
.keyword input { padding-left: 2.15rem; }
#expand { display: none; }
.filters input, .filters select { margin-top: .16rem; display: block; width: 100%; }
.result-header { min-height: 3rem; margin: .16rem 0; font-size: .88rem; gap: .56rem; }
.pager, nav { color: var(--muted); font-size: .82rem; }
.pager button, .pager select { min-height: 1.85rem; padding-block: .2rem; font-size: .8rem; }
.pager button { padding-inline: .38rem; }
#prev svg { transform: rotate(180deg); }
#export-state { color: var(--green); }
#summary { overflow-wrap: anywhere; }
.results { display: flex; flex-direction: column-reverse; gap: .8rem; min-width: 0; }
.grid-scroll, .side-scroll { overflow: auto; scrollbar-color: var(--line) transparent; scrollbar-width: thin; }
.grid-scroll { min-width: 0; flex: 1; }
.grid-scroll:focus-visible { outline-offset: -2px; }
#empty { padding: 3rem 0; text-align: center; }
#amounts, .dense .grid-scroll { background: var(--surface); border: 1px solid var(--line); border-radius: .56rem; }
#amounts { min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
#amounts h2 { padding: .73rem .9rem; margin: 0; font-size: .96rem; }
.side-scroll { max-height: 13rem; }
table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: .865rem; text-align: left; }
table#grid { table-layout: fixed; min-width: 1050px; }
table.battle-grid#grid { min-width: 1150px; }
th, td { padding: 0 .64rem; line-height: 2.18rem; height: 2.18rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
td { border-bottom: 1px solid var(--faint); }
th { position: sticky; top: 0; z-index: 1; height: 2.38rem; background: var(--raised); color: var(--muted); font-weight: 550; font-size: .81rem; }
tbody tr:hover { background: var(--raised); }
td span { display: block; overflow: hidden; text-overflow: ellipsis; }
td.code { font: .815rem/2.18rem ui-monospace, Consolas, monospace; color: var(--muted); }
tr .index { width: 4rem; text-align: right; }
th.stamp { width: 11.7rem; }
th.mode { width: 6rem; }
th.side { width: 7.3rem; }
th.seat, th.score { width: 4rem; }
th.length { width: 4.6rem; }
th.played { width: 10%; }
th.game-id { width: 11.1rem; }
th.source { width: 8.3rem; }
th.item-id { width: 6.5rem; }
.delta { width: 6.1rem; text-align: right; }
th.note { width: 15%; }
th.event-id { width: 20%; }
th.inspect { width: 3.4rem; }
.dense #grid th.inspect { padding-inline: .25rem; }
td:last-child:has(button) { text-align: center; }
td button { min-height: 1.55rem; padding: .15rem; background: transparent; color: var(--muted); border-color: transparent; vertical-align: middle; }
td button:hover { color: var(--gold); }
#amounts table { text-align: right; }
#amounts :is(td,th) { padding-inline: .55rem; }
#amounts :is(td,th):first-child { text-align: left; max-width: 10rem; padding-left: .85rem; }
.gain, .win { color: var(--green); }
.loss, #error { color: var(--red); }
.chosen { color: var(--gold); font-weight: 550; }
#error { padding: .65rem 0; overflow-wrap: anywhere; }
dialog { width: min(760px, 94vw); max-height: 84vh; color: var(--text); background: var(--surface); border: 1px solid var(--line); border-radius: .75rem; box-shadow: 0 24px 80px #0006; }
dialog::backdrop { background: rgb(8 10 12 / 65%); }
dialog form { float: right; margin-left: 1rem; }
dialog ul { list-style: none; margin: 0; padding: 0; }
dialog .row { border: 0; }
.match-extra { font-size: .82rem; }
#rows { margin: 0; padding: 0; list-style: none; }
.row { padding: .8rem .15rem; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.row-head { align-items: baseline; gap: .35rem .85rem; }
.row p { margin-top: .3rem; }
.match-generals { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: .5rem .58rem; margin-top: .55rem; }
.general-label { padding-top: .27rem; color: var(--muted); font-size: .81rem; white-space: nowrap; }
.general-list { display: flex; flex-wrap: wrap; gap: .38rem 7px; list-style: none; padding: 0; margin: 0; }
.general { display: flex; flex: 0 0 auto; align-items: center; gap: .32rem; width: max-content; min-width: 0; max-width: 100%; font-size: .87rem; }
.general-avatar {
  position: relative; flex: 0 0 1.85rem; width: 1.85rem; height: 1.85rem; display: grid; place-items: center;
  overflow: hidden; background: var(--canvas-highlight); border: 1px solid var(--line); border-radius: .4rem; color: var(--muted);
}
.general-avatar img {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center 22%; background: var(--canvas-highlight);
}
.general-name { overflow-wrap: anywhere; min-width: 0; }
.match-generals + .match-generals .general-name { color: var(--muted); }
.items { display: flex; flex-wrap: wrap; gap: .38rem 1rem; font-variant-numeric: tabular-nums; }
.items span { max-width: 100%; }
.row details { margin-top: .4rem; color: var(--muted); font-size: .8rem; }
.row details summary { width: fit-content; cursor: pointer; }
.row pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.share-page { max-width: 760px; }
.share-form { display: flex; align-items: end; flex-wrap: wrap; gap: .75rem; margin-top: 1.45rem; }
.share-form label { display: grid; gap: .3rem; color: var(--muted); min-width: 0; }
.share-form input { width: 100%; }
.share-form #view-pass { width: 10rem; letter-spacing: .12em; }
.share-form button { color: var(--gold); background: var(--selected); border-color: var(--selected-line); }
@media (min-width: 1000px) {
  .filters.match-filters { grid-template-columns: repeat(2, minmax(11rem, 1.35fr)) repeat(4, minmax(0, 1fr)); }
}

.share-page { margin: 8vh auto; }
.share-page header { flex-wrap: nowrap; }
.share-form label { max-width: 100%; }
@media (min-width: 1280px) {
  main { padding: 0 clamp(22px, 1.75vw, 58px) 20px; }
  .page-header { padding: .84rem 0; }
  .wallet { margin: .8rem 0 .45rem; }
  .wallet h2 { font-size: .85rem; margin-bottom: .4rem; }
  .balance { padding: .56rem .8rem; grid-template-areas: "name icon" "amount icon" "time time" "review review"; }
  .balance strong { font-size: 1.32rem; }
  .balance-name { font-size: .84rem; color: var(--muted); }
  .balance-icon { width: clamp(26px, 2vw, 42px); }
  .balance time { font-size: .72rem; white-space: nowrap; }
  .dense .results { flex-direction: row; }
  .dense #amounts { flex: 0 0 clamp(340px, 23vw, 610px); }
  .dense .side-scroll { max-height: none; flex: 1; }
  .dense #grid { min-width: 920px; }
  .dense .battle-grid#grid { min-width: 1010px; }
  .dense .stamp { width: 11.4rem; }
  .dense th.seat, .dense th.score { width: 3.6rem; }
  .dense .inspect { width: 3rem; }
  .dense td, .dense th { padding-inline: .52rem; }
  .dense .side-scroll table { font-size: .84rem; }
  .dense .side-scroll :is(td, th) { padding-inline: .45rem; }
  .dense .match-filters label { flex-basis: 6.7rem; }
  .dense .match-filters label.keyword { flex-basis: 12.1rem; }
  .dense .match-filters label.time-filter { flex-basis: 13.3rem; }
  .dense .match-filters label:has(#match-side) { flex-basis: 7.65rem; }
  .dense .match-filters select { padding-left: .55rem; }
}
@media (min-width: 1280px) and (min-height: 650px) {
  main:has(.dense:not([hidden])) { display: flex; flex-direction: column; height: 100vh; min-height: 650px; }
  .dense { display: flex; flex-direction: column; flex: 1; min-height: 290px; }
  .dense .results { flex: 1; min-height: 0; }
}
@media (max-width: 1460px) and (min-width: 1280px) {
  .dense #amounts { flex-basis: 310px; }
  .dense .side-scroll :is(td, th) { padding-inline: .3rem; font-size: .8rem; }
  .dense .battle-grid#grid { min-width: 905px; }
  .dense #grid { min-width: 895px; }
  .dense #grid :is(td, th) { padding-inline: .37rem; font-size: .8rem; }
  .dense #grid .game-id { width: 10.4rem; }
  .dense #grid .stamp { width: 10.25rem; }
  .dense #grid .mode { width: 4.9rem; }
  .dense #grid .side { width: 6.4rem; }
  .dense #grid .length { width: 3.9rem; }
  .dense #grid .index { width: 3.3rem; }
  .dense #grid .delta { width: 5.1rem; }
  .dense #grid .item-id { width: 5.25rem; }
  .dense #grid .source { width: 6.7rem; }
  .dense #grid .event-id { width: 16%; }
  .dense #grid .note { width: 12%; }
  .dense #grid .seat, .dense #grid .score { width: 2.95rem; }
  .dense #grid .played { width: 8%; }
  .dense #grid .inspect { width: 2.55rem; }
  .dense .filters { gap: .4rem; }
}
@media (min-width: 2100px) {
  .dense #amounts { flex-basis: 24vw; }
  .dense .stamp { width: 13rem; }
  .dense td, .dense th { padding-inline: .82rem; }
  .dense th.mode, .dense th.source, .dense th.item-id, .dense th.side { width: 8%; }
  .dense th.seat, .dense th.score, .dense th.length { width: 5%; }
  .dense th.game-id { width: 13rem; }
}
@media (min-width: 901px) and (max-width: 1279px) {
  .match-filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) auto; }
  .match-filters .keyword { grid-column: 1 / 3; }
  .match-filters label:nth-of-type(3) { grid-column: 4 / 6; }
}
@media (max-width: 1279px), (max-height: 649px) {
  .dense .grid-scroll { flex: auto; max-height: 76vh; }
  .dense #amounts { flex: auto; max-height: 76vh; }
}
@media (max-width: 900px) {
  .page-header .actions { margin-left: 0; }
  .history-header { gap: .8rem; }
  .filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters .keyword { grid-column: 1/-1; }
  .pager { margin-left: auto; }
  .result-header { margin: .8rem 0; }
  #reset { justify-self: start; }
}
@media (max-width: 540px) {
  .brand { display: none; }
  .tabs { gap: .12rem; }
  .tabs button { font-size: .88rem; padding-inline: .42rem; }
  .time-filter, .page-header .actions, .account { width: 100%; grid-column: 1 / -1; }
  .page-header .actions input { width: 100%; flex: 1 1 8rem; }
  .account { order: 2; }
  .account select { width: 100%; }
  .filters { gap: .45rem; }
  .segments button, #excel, #export { padding-inline: .42rem; font-size: .82rem; }
}
@media (max-width: 700px) {
  .filters .keyword { grid-column: 1/-1; padding-right: 5rem; }
  .filters { position: relative; }
  #expand { display: flex; position: absolute; right: 0; top: 1.36rem; }
  .filters:not(.expanded) > :not(.keyword, #expand) { display: none; }
  #expand[aria-expanded=true] { color: var(--gold); border-color: var(--selected-line); }
}
@media (max-width: 390px) {
  .tabs svg, .segments svg { display: none; }
  .filters { grid-template-columns: minmax(0, 1fr); }
  .pager { margin-left: 0; }
}
`;
