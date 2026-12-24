// Looks at every page in one screen size: wider than the screen, cut or tiny text, weak contrast,
// controls without a name or too small for a finger, broken pictures, console errors.
import { open } from './site.mjs'
import { PAGES, pick } from './pages.mjs'

export const SIZES = {phone:{viewport:{width:390,height:844}},small:{viewport:{width:320,height:568}},
  // Galaxy S, most Redmi and OnePlus
  android:{viewport:{width:360,height:780}},desk:{desk:true,viewport:{width:1440,height:900}},dark:{dark:true,viewport:{width:390,height:844}},ddark:{desk:true,dark:true,viewport:{width:1440,height:900}},land:{viewport:{width:844,height:390}},tab:{viewport:{width:820,height:1180}},fold:{viewport:{width:344,height:882}},lap:{desk:true,viewport:{width:1100,height:700}},
  // A phone with the text size turned up to 130% and 160%
  big:{big:1.3,viewport:{width:390,height:844}},huge:{big:1.6,viewport:{width:360,height:780}}}

/** Runs inside the page. */
// W is the phone's own width: a page that is too wide also widens innerWidth.
export const inspect = ([m, W]) => { const o=[],vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.visibility!=='hidden'&&c.opacity!=='0'}
const skip=e=>e.closest('.brand,.brand__name');const nm=e=>`${e.tagName.toLowerCase()}.${String(e.className?.baseVal??e.className).split(' ')[0]} "${(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,30).replace(/\n/g,' ')}"`
if(document.documentElement.scrollWidth>W)o.push('WIDE '+document.documentElement.scrollWidth)
const inScroll=e=>{for(let p=e.parentElement;p&&p!==document.body&&!p.matches('.main');p=p.parentElement){const c=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(c.overflowX))return true}return false}
{const tw=document.createTreeWalker(document.querySelector('.main')||document.body,4),rg=document.createRange();for(let t;(t=tw.nextNode());){const e=t.parentElement;if(!vis(e)||e.closest('textarea,pre,code'))continue;for(const x of t.data.matchAll(/[A-Za-z]{4,15}/g)){rg.setStart(t,x.index);rg.setEnd(t,x.index+x[0].length);const r=[...rg.getClientRects()].filter(q=>q.width>1);if(r.length>1&&Math.abs(r[0].top-r.at(-1).top)>r[0].height*.6){o.push(`CUT IN HALF "${x[0]}" ${nm(e)}`);break}}}}
const bn=document.querySelector('.topbar .brand__name');if(bn&&W>=344&&!document.documentElement.dataset.big&&vis(bn)&&bn.getBoundingClientRect().top>bn.closest('.brand').getBoundingClientRect().bottom)o.push('NAME gone from the top bar');
const T=document.body.innerText;for(const w of ['undefined','NaN','[object','null ','Infinity'])if(T.includes(w))o.push('TEXT '+w)
const seen=new Set,add=x=>{const k=x.replace(/".*"/,'');if(!seen.has(k)||seen.size<0){seen.add(k);o.push(x)}}
for(const e of document.querySelectorAll('body *')){if(!vis(e)||e.closest('svg')&&e.tagName!=='svg')continue;const r=e.getBoundingClientRect(),c=getComputedStyle(e)
if((r.right>W+1||r.left<-1)&&!inScroll(e)&&c.position!=='fixed')add('OUT '+nm(e))
const own=[...e.childNodes].some(x=>x.nodeType===3&&x.textContent.trim())
if(own&&e.scrollWidth>e.clientWidth+2&&e.clientWidth>0&&c.overflowX!=='visible'&&c.textOverflow!=='ellipsis'&&!/auto|scroll/.test(c.overflowX))add('CUT '+nm(e))
if(own&&r.width<62&&r.height>parseFloat(c.fontSize)*4.2&&e.textContent.trim().length>12)add('SQUEEZED '+Math.round(r.width)+' '+nm(e))
if(own&&parseFloat(c.fontSize)<12&&!e.closest('.bell,.bell__count'))add(`TINY ${c.fontSize} `+nm(e))
if(own){const px=v=>v.match(/[\d.]+/g)?.map(Number);let b=e,bg=null,img=false;while(b){const bc=getComputedStyle(b);if(bc.backgroundImage!=='none'){img=true;break}const q=px(bc.backgroundColor);if(q&&(q[3]??1)>0.95&&!bc.backgroundColor.startsWith('color')){bg=q;break}if(q&&(q[3]??1)>0&&(q[3]??1)<=.95)img=true;b=b.parentElement}
if(bg&&!img&&c.color.startsWith('rgb')){const L=a=>{const f=a.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*f[0]+.7152*f[1]+.0722*f[2]},a=L(px(c.color)),d=L(bg),k=(Math.max(a,d)+.05)/(Math.min(a,d)+.05);const big=parseFloat(c.fontSize)>=24||parseFloat(c.fontSize)>=18.6&&c.fontWeight>=700;if(k<(big?3:4.5)-.05&&!skip(e)&&!e.closest(':disabled,[aria-disabled=true]'))add(`CONTRAST ${k.toFixed(1)} `+nm(e))}}
if(e.closest('[aria-hidden=true]')&&e.tabIndex<0)continue;if(e.matches('button,a[href],input:not([type=hidden]),select,textarea,[role=button]')){const name=(e.textContent||e.getAttribute('aria-label')||e.getAttribute('title')||e.getAttribute('aria-labelledby')||e.labels?.[0]?.textContent||e.placeholder||e.querySelector('img')?.alt||'').trim();if(!name)add('NONAME '+nm(e)+' '+(e.parentElement?.className||''))
if(m!=='desk'&&m!=='ddark'&&m!=='lap'){const lab=e.closest('label')?.getBoundingClientRect(),af=getComputedStyle(e,'::after'),grow=af.position==='absolute'&&af.content!=='none',h=Math.max(r.height,lab?.height??0,grow?parseFloat(af.height)||0:0),w=Math.max(r.width,lab?.width??0,grow?parseFloat(af.width)||0:0);if((h<24||w<24)&&!e.closest('table')&&c.display!=='inline')add(`SMALL ${Math.round(w)}x${Math.round(h)} `+nm(e))}}
if(e.tagName==='IMG'&&e.complete&&!e.naturalWidth)add('BROKENIMG '+e.src.slice(-40))}
const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);const d=ids.filter((x,i)=>ids.indexOf(x)!==i);if(d.length)o.push('DUPID '+[...new Set(d)].slice(0,3))
if(document.querySelectorAll('h1').length!==1)o.push('H1 '+document.querySelectorAll('h1').length)
return o }

export async function look(mode, name, path) {
  const t = await open(typeof path === 'function' ? (i) => path(pick(i)) : path, SIZES[mode])
  try {
    await t.page.addStyleTag({ content: '.lab-panel{display:none!important}' })
    if (SIZES[mode].big) {
      await t.page.addStyleTag({ content: `html{font-size:${SIZES[mode].big * 100}%!important}` })
      // Large text: the logo alone is right
      await t.page.evaluate(() => { document.documentElement.dataset.big = '1' })
    }
    await t.page.waitForTimeout(250)
    // Data still on its way on a busy computer
    await t.page.waitForFunction(() => document.querySelector('h1'), null, { timeout: 4000 }).catch(() => {})
    const found = await t.page.evaluate(inspect, [mode, SIZES[mode].viewport.width])
    if (process.env.PICS) await t.page.screenshot({ path: `${process.env.PICS}/${mode}-${name}.png`, fullPage: true })
    return [...found, ...new Set(t.errs.filter((e) => !/navigator.vibrate|status of 404/.test(e)).slice(0, 3))]
  } finally {
    await t.ctx.close()
  }
}

export const lookAll = (mode) => PAGES.map(([name, path]) => [`${mode} ${name}`, () => look(mode, name, path)])
