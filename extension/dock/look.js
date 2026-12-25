// What the dock looks like: Steamhub's TTM design, in its own shadow so Onshape's styles and ours don't mix.
// Icons: Lucide (ISC licence), moved so each drawing is exactly in the middle.
const IC = { x: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>`, check: `<svg class="ic" viewBox="0 -0.5 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>`, sides: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 7-5 5 5 5" /><path d="m15 7 5 5-5 5" /></svg>` }
const CSS = `*,*::before,*::after{box-sizing:border-box}
:host{all:initial;position:fixed;inset:0;z-index:2147483000;pointer-events:none;color-scheme:light dark;font:14px/1.5 "Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;--stage:#e6e9ec;--surface-2:#e9e9e4;--surface-3:#dcdcd6;--ink:#141413;--ink-soft:#5f5f5a;--line:rgba(0, 0, 0, 0.09);--danger-text:#b1271d;--text-caption:13px;--text-small:14px;--surface-float:#ffffff;}
@media(prefers-color-scheme:dark){:host{--stage:#1b1d20;--surface-2:#303030;--surface-3:#4f4f4f;--ink:#efefef;--ink-soft:#a3a3a3;--line:rgba(255, 255, 255, 0.1);--danger-text:#ff8d80;--surface-float:#232323;}}
button,input{font-family:inherit}
.field{width:100%;border:1px solid transparent;color:var(--ink);font:inherit;outline-offset:0}
.goo{bottom:34px}
.tip{position:absolute;bottom:calc(100% + 9px);left:50%;translate:-50% 0;padding:3px 9px;border-radius:8px;background:var(--ink);color:var(--surface-float);font-size:12px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity 120ms}
@media(hover:hover) and (pointer:fine){.tool:not([data-on]):hover .tip{opacity:1;transition-delay:350ms}}
.own{display:flex;gap:8px;margin-top:10px}.own input{flex:1;min-width:0;height:36px;padding:0 10px;border:1px solid var(--line);border-radius:10px;background:none;color:var(--ink);font-size:14px}
.blank{height:100%;display:grid;place-items:center;color:var(--soft);font-size:13px}
.text{margin-top:6px!important;white-space:pre-line;overflow-wrap:anywhere;max-height:30vh;overflow:auto}
/* Steamhub's orange. It takes dark text: white on it is too weak to read. */
:host{--brand:#fe6a00;--on-brand:#1c0d02;--brand-text:#a84300;--meaning-a:var(--brand);
 --tint:rgba(255,255,255,.46);--tint-2:rgba(255,255,255,.2);--rim:#fff;--rim-low:rgba(255,255,255,.5);--key:rgba(20,20,19,.075);--key-2:rgba(20,20,19,.13);--soft:var(--ink-soft);--shade:rgba(0,0,0,.17);
 --edge:rgba(0,0,0,.1);
 --spring:linear(0,.009,.035 2.1%,.141,.281 6.7%,.723 12.9%,.938 16.7%,1.017,1.077,1.121,1.149 24.3%,1.159,1.163,1.161,1.154 29.9%,1.129 32.8%,1.051 39.6%,1.017 43.1%,.991,.977 51%,.974 53.8%,.975 57.1%,.997 69.8%,1.003 76.9%,1.004 83.8%,1);
 --swift:cubic-bezier(.22,1,.36,1)}
@media(prefers-color-scheme:dark){:host{--brand-text:#ff9a52;--tint:rgba(30,30,32,.6);--tint-2:rgba(60,60,64,.3);--rim:rgba(255,255,255,.75);--rim-low:rgba(255,255,255,.12);--key:rgba(255,255,255,.1);--key-2:rgba(255,255,255,.18);--soft:#c3c3c0;--shade:rgba(0,0,0,.5);--edge:rgba(255,255,255,.13)}}

/* The dock is one liquid shape. motion.js works out its outline and every layer is cut to it. */
.goo{position:absolute;inset:auto 0 0;margin:auto;pointer-events:none;z-index:5}
.goo>*{position:absolute;inset:0}
.goo>svg{overflow:visible;width:100%;height:100%}
.lens{background:var(--surface-float)}
.glass{color:var(--ink)}
.bar{width:max-content;position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:2px;padding:5px;pointer-events:auto}
.blob{position:absolute;top:5px;left:0;height:36px;border-radius:10px;background:color-mix(in srgb,var(--brand) 17%,transparent);opacity:0;transition:opacity 140ms}
.tool{position:relative;display:grid;place-items:center;width:36px;height:36px;padding:0;border:0;border-radius:10px;background:none;color:var(--ink-soft);cursor:pointer;transition:color 160ms,background 160ms,transform 160ms var(--swift)}
.tool[data-on]{color:var(--brand-text)}
#b-select[data-on]{background:color-mix(in srgb,var(--brand) 17%,transparent)}
.tool--ask{width:auto;margin-left:4px;padding:0 14px;color:var(--ink);background:var(--surface-2);font:inherit;font-size:14.4px;font-weight:500;white-space:nowrap}
.tool--ask[data-on]{background:transparent}
.sep{width:1px;height:20px;margin:0 5px;background:var(--line)}
.tool:active{transform:scale(.94)}
.ic{display:block;width:19px;height:19px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
@media(hover:hover) and (pointer:fine){.tool:not([data-on]):hover{background:var(--surface-2);color:var(--ink)}.tool--ask:not([data-on]):hover{background:var(--surface-3)}.tool:hover .ic{animation:hop 420ms var(--spring)}#b-vers:hover .ic{animation:wind 620ms var(--swift)}}
@keyframes hop{from{transform:scale(.86)}}
@keyframes wind{from{transform:rotate(200deg)}}
:is(.tool,.go,.chip button,.try,.send,.mic,.glass .x):focus-visible{outline:2px solid var(--ink);outline-offset:-3px}
.count{position:absolute;top:-1px;right:-1px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--brand);color:var(--on-brand);font-size:11px;line-height:16px;font-weight:700;text-align:center;animation:pop 460ms var(--spring)}
@keyframes pop{from{transform:scale(.3)}}

/* Panels sit above the bar. Only the open one shows. */
.panel{position:absolute;left:50%;bottom:76px;padding:14px;translate:-50% 0;visibility:hidden;opacity:0;filter:blur(8px);transform:translateY(14px) scale(.97);transform-origin:50% 100%;transition:opacity 110ms,filter 110ms,transform 110ms,visibility 0s 110ms}
.panel[data-on]{visibility:visible;opacity:1;filter:none;transform:none;pointer-events:auto;transition:opacity 260ms 70ms,filter 320ms 70ms,transform 460ms 40ms var(--swift)}
.panel p{margin:0}.panel h3{font-size:16px;font-weight:600;margin:0;overflow-wrap:anywhere}
.soft,.panel small{color:var(--soft)}
.chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:32px}
.chip{display:inline-flex;align-items:center;gap:2px;height:30px;padding:0 3px 0 10px;border-radius:8px;background:color-mix(in srgb,var(--brand) 20%,transparent);font-size:var(--text-small);font-weight:550;animation:chip 480ms var(--spring)}
@keyframes chip{from{transform:scale(.7)}}
.chip button{width:24px;height:24px;display:grid;place-items:center;border:0;border-radius:6px;background:none;color:inherit;cursor:pointer}
.chip .ic{width:14px;height:14px;stroke-width:2.25}
.line{display:flex;align-items:center;gap:8px;margin:6px 0 10px}
.line input{flex:1;min-width:0;height:44px;padding:0 4px;border:0;outline:0;background:none;color:var(--ink);font:inherit;font-size:18px}
.line input::placeholder{color:var(--soft)}
.send{width:36px;height:36px;flex:none;display:grid;place-items:center;border:0;border-radius:18px;background:var(--surface-2);color:var(--ink);cursor:pointer;transition:background 200ms,color 200ms,transform 420ms var(--spring)}
.line[data-ready] .send{background:var(--brand);color:var(--on-brand);transform:scale(1.06)}
.send:active,.mic:active{transform:scale(.9)!important}
.mic{position:relative;width:36px;height:36px;flex:none;display:grid;place-items:center;border:0;border-radius:18px;background:none;color:var(--ink-soft);cursor:pointer;transition:background 200ms,color 200ms,transform 420ms var(--spring)}
.mic[hidden]{display:none}
.mic:hover{background:var(--surface-2);color:var(--ink)}
.line[data-hearing] .mic{background:var(--ink);color:var(--surface-float)}
.line[data-hearing] .mic::after{content:"";position:absolute;inset:0;border-radius:inherit;border:2px solid var(--ink);animation:hear 1.6s ease-out infinite}
@keyframes hear{from{opacity:.5}to{opacity:0;transform:scale(1.5)}}
.try{height:30px;padding:0 10px;border:0;border-radius:8px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:var(--text-small);cursor:pointer;transition:background 160ms,transform 160ms}
.under{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:var(--text-small)}
.msg{padding:0 4px 8px;font-size:var(--text-small);font-weight:550}
.jobhead{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.go{min-height:36px;padding:0 14px;border:0;border-radius:10px;background:var(--surface-2);color:var(--ink);font:inherit;font-size:15px;font-weight:550;cursor:pointer;transition:background 160ms,transform 160ms var(--swift)}
.go--main{background:var(--brand);color:var(--on-brand)}
.go:active,.try:active{transform:scale(.95)}
@media(hover:hover) and (pointer:fine){.go:not(.go--main):hover,.try:hover,.chip button:hover{background:var(--surface-3)}.go--main:hover{filter:brightness(1.06)}}
.tag{flex:none;display:inline-flex;align-items:center;gap:4px;font-size:var(--text-small);font-weight:550;white-space:nowrap;color:var(--soft)}
.tag .ic{width:15px;height:15px;stroke-width:2.4}
.tag[data-k=ask]{color:var(--brand-text)}.tag[data-k=done],.tag[data-k=kept]{color:var(--ink)}.tag[data-k=error]{color:var(--danger-text)}
.tag .ic path{stroke-dasharray:30;animation:write 420ms 160ms both var(--swift)}
@keyframes write{from{stroke-dashoffset:30}}
/* Working: a small pill with a drop of liquid */
.run{display:flex;align-items:center;gap:14px}
.run>div:nth-child(2){flex:1;min-width:0}
.run b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.stepname{display:block;color:var(--soft);animation:step 360ms var(--swift)}
@keyframes step{from{opacity:0;filter:blur(5px);transform:translateY(7px)}}
.orb{width:40px;height:40px;flex:none;filter:url(#melt)}
.orb i{position:absolute;inset:0;animation:spin 1.7s linear infinite}
.orb{position:relative}
.orb i::before{content:"";position:absolute;left:13px;top:2px;width:14px;height:14px;border-radius:50%;background:var(--brand)}
.orb i:nth-child(2){animation-duration:2.3s;animation-direction:reverse}.orb i:nth-child(3){animation-duration:3.1s}
.orb::before{content:"";position:absolute;inset:11px;border-radius:50%;background:var(--brand)}
@keyframes spin{to{transform:rotate(1turn)}}
/* Before and after, one picture with a handle */
.cmp{position:relative;margin:12px 0;border-radius:10px;overflow:hidden;aspect-ratio:16/6;--p:50%;background:var(--stage)}
.cmp img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;user-select:none}
.cmp img+img{clip-path:inset(0 0 0 var(--p))}
.cmp::after{content:"";position:absolute;top:0;bottom:0;left:var(--p);width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 8px rgba(0,0,0,.35)}
.cmp u{position:absolute;top:50%;left:var(--p);width:34px;height:34px;margin:-17px;border-radius:17px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.3);display:grid;place-items:center;color:#141413;z-index:1}
.cmp input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;z-index:2}
.cmp:focus-within{outline:2px solid var(--ink)}
.cmp span{position:absolute;bottom:8px;padding:2px 9px;border-radius:11px;background:rgba(20,20,19,.72);color:#fff;font-size:var(--text-caption)}
.cmp span:nth-of-type(1){left:8px}.cmp span:nth-of-type(2){right:8px}
.x{border:0;background:none;color:var(--ink-soft);width:32px;height:32px;border-radius:16px;cursor:pointer;display:grid;place-items:center}
.x:hover{background:var(--surface-2);color:var(--ink)}
.list>div{border-color:var(--line)!important}
.list .go{min-height:34px;padding:0 13px;font-size:var(--text-small)}
.ver .field{background:var(--key);border-color:transparent;border-radius:10px}
@media(prefers-reduced-motion:reduce){.goo *,.goo *::before{animation-duration:.01ms!important;transition-duration:.01ms!important;transition-delay:0s!important}.orb i,.line[data-hearing] .mic::after{animation:none}}
@media(max-width:560px){.tool{padding:0 9px}.under{flex-wrap:wrap}}
.list{display:grid;margin-top:8px;max-height:min(352px,46vh);overflow:auto}
.list>div{display:flex;gap:9.6px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.list>div>span:first-child{flex:1;min-width:0}
.next{margin-top:16px!important}.todo label{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line);cursor:pointer}.todo label>span{flex:1;min-width:0}.todo input{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--brand);cursor:pointer}.todo input:checked+span{color:var(--ink-soft);text-decoration:line-through}.todo.list,#jobs .list{max-height:min(210px,27vh)}
#jobs .list:not(.todo) small{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;cursor:pointer}#jobs .list small.all{white-space:pre-line;-webkit-line-clamp:none!important}
.list small{display:block;color:var(--ink-soft);font-size:var(--text-caption)}
.ver{display:grid!important;grid-template-columns:35.2px minmax(0,1fr);align-items:start!important}
.ver .field{min-height:32px;padding:4px 8px;font-size:var(--text-small);margin-bottom:4px}
.list{max-height:min(320px,42vh)}
`
const HTML = `<div class="goo" id="goo">
<svg aria-hidden="true"><defs>
<filter id="shade" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1200" height="1200"><feGaussianBlur stdDeviation="10"/></filter>
<filter id="melt"><feGaussianBlur in="SourceGraphic" stdDeviation="3.2"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 20 -8"/></filter>
<mask id="hole" maskUnits="userSpaceOnUse" x="-200" y="-200" width="2000" height="2000"><rect x="-200" y="-200" width="2000" height="2000" fill="#fff"/><path id="p-hole" fill="#000"/></mask>
</defs><g mask="url(#hole)"><path id="p-shade" fill="var(--shade)" filter="url(#shade)" transform="translate(0 6)"/></g></svg>
<div class="lens" id="lens"></div>
<svg aria-hidden="true"><defs>
</defs><path id="p-rim" fill="none" stroke="var(--edge)" stroke-width="1"/></svg>
<div class="glass" id="glass">
<section class="panel" id="card" data-w="460" aria-live="polite"></section>
<section class="panel" id="jobs" data-w="520" aria-label="To-do and requests"></section>
<section class="panel" id="vers" data-w="520" aria-label="Versions"></section>
<section class="panel" id="prompt" data-w="520" aria-label="Ask Claude">
<div class="chips" id="chips"></div>
<div class="line" id="line"><input id="ask" type="text" autocomplete="off" placeholder="Ask about this design" aria-label="Ask about this design"><button class="mic" id="mic" type="button" aria-label="Talk" aria-pressed="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" /><path d="M19 11v1a7 7 0 0 1-14 0v-1" /><path d="M12 19v3" /></svg></button><button class="send" id="send" type="button" aria-label="Send"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg></button></div>
<div class="msg" id="msg" hidden role="status"></div>
<div class="under"><div class="chips" id="tries"></div><span class="soft" id="thread"></span></div>
</section>
<div class="bar" id="bar" role="toolbar" aria-label="Claude dock"><div class="blob" id="blob"></div>
<button class="tool" id="b-select" type="button" aria-label="Select" ><svg class="ic" viewBox="0.503022 0.500729 24 24" aria-hidden="true"><path d="M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z" /></svg><span class="tip" aria-hidden="true">Select</span></button><span class="sep"></span><button class="tool" id="b-jobs" type="button" aria-label="To-do" ><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5h8" /><path d="M13 12h8" /><path d="M13 19h8" /><path d="m3 17 2 2 4-4" /><path d="m3 7 2 2 4-4" /></svg><span class="tip" aria-hidden="true">To-do</span></button><button class="tool" id="b-vers" type="button" aria-label="Versions" ><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg><span class="tip" aria-hidden="true">Versions</span></button><button class="tool" id="b-new" type="button" aria-label="New chat" ><svg class="ic" viewBox="0.497795 -0.497793 24 24" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" /></svg><span class="tip" aria-hidden="true">New chat</span></button><button class="tool tool--ask" id="b-ask" type="button">Ask Claude</button>
</div>
</div>
</div>`
