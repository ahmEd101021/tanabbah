// يقرأ بث الإنذارات الرسمي للمركز الوطني للأرصاد ويكتب official.json لتطبيق تنبّه
import {writeFile} from 'node:fs/promises';
const FEED=process.env.FEED||'https://www.ncm.gov.sa/ar/cap-alerts', OUT=process.env.OUT||'official.json';
export const CITY={rass:'الرس',buraydah:'بريدة',unaizah:'عنيزة',mithnab:'المذنب',bukayriyah:'البكيرية',badai:'البدائع','riyadh-khabra':'رياض الخبراء',uyun:'عيون الجواء',asyah:'الأسياح',uqlat:'عقلة الصقور',nabhaniyah:'النبهانية',shamasiyah:'الشماسية',dariyah:'ضرية',abanat:'أبانات'};
export const norm=t=>(' '+t+' ').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^\u0621-\u064A0-9]+/g,' ').replace(/ ال(?=[\u0621-\u064A]{2})/g,' ');
const dec=t=>t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&#(x?)([0-9a-f]+);/gi,(_,x,n)=>String.fromCodePoint(parseInt(n,x?16:10))).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&').trim();
const all=(x,t)=>[...x.matchAll(new RegExp(`<(?:[\\w-]+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${t}>`,'g'))].map(m=>dec(m[1]));
const raw=(x,t)=>[...x.matchAll(new RegExp(`<(?:[\\w-]+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${t}>`,'g'))].map(m=>m[1]);
export const topic=e=>{const n=norm(e);return /مطر|امطار|سيول|رعد|زخات/.test(n)?'rain':/غبار|اتربه|تربه|رمل|ترابي/.test(n)?'dust':/ضباب|شبوره/.test(n)?'fog':/صقيع| برد |بارد|انخفاض/.test(n)?'cold':/ حر |حاره|حراره|موجه حر/.test(n)?'heat':/رياح|عاصفه/.test(n)?'wind':'other'};
export const cap=(xml,url)=>{const type=all(xml,'msgType')[0],status=all(xml,'status')[0];if(type==='Cancel'||type==='Error'||(status&&status!=='Actual'))return null;
 const infos=raw(xml,'info'),i=infos.find(x=>/^ar/i.test(all(x,'language')[0]||''))||infos[0];if(!i)return null;
 const g=t=>all(i,t)[0]||'',from=Date.parse(g('onset')||g('effective'))/1000,to=Date.parse(g('expires'))/1000,event=g('event');if(!event||!from||!to)return null;
 const areas=all(i,'areaDesc').map(norm),hit=Object.entries(CITY).filter(([,n])=>areas.some(a=>a.includes(norm(n)))).map(([k])=>k);
 const whole=!hit.length&&areas.some(a=>/^ (منطقه )?قصيم( كامل[\u0621-\u064A ]*)? ?$/.test(a));
 return{id:all(xml,'identifier')[0]||url,event,topic:topic(event),lv:/برتقالي|أحمر/.test(g('headline'))||(!/أصفر/.test(g('headline'))&&/^(Severe|Extreme)$/.test(g('severity')))?2:1,from,to,text:g('description').replace(/\s+/g,' ').slice(0,400),cities:whole?Object.keys(CITY):hit}};
const get=async u=>{for(let n=0;;n++)try{const r=await fetch(u,{headers:{'user-agent':'alert-reader/1.0'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(r.status+' '+u);return await r.text()}catch(e){if(n>1)throw e;await new Promise(r=>setTimeout(r,2000*(n+1)))}};
export const run=async(fetcher=get)=>{const rss=await fetcher(FEED);if(!/<rss|<feed/i.test(rss))throw Error('الرد ليس بثًا');
 const items=[...raw(rss,'item'),...raw(rss,'entry')],links=[...new Set(items.map(x=>all(x,'link')[0]||(x.match(/href="([^"]+\.xml)"/)||[])[1]).filter(u=>u&&/\/[^/.]+\.xml$/.test(u)))];
 let failed=0,bad=0;const log=[];const got=await Promise.all(links.map(u=>fetcher(u).then(x=>{const a=cap(x,u);if(a){log.push(a);return a}
  // إنذار غير مفهوم يذكر القصيم أو إحدى مدنها لا نتجاهله
  const t=all(x,'msgType')[0],n=norm(x);if(t!=='Cancel'&&t!=='Error'&&all(x,'status')[0]!=='Test'&&[...Object.values(CITY),'القصيم'].some(c=>n.includes(norm(c))))throw 0;bad++;return null}).catch(()=>{failed++;return null})));
 // إن تعذّر جزء من الإنذارات لا نكتب ملفًا ناقصًا، حتى لا يظهر للناس أنه لا إنذار
 if(failed)throw Error(`تعذّر ${failed} من ${links.length}`);
 const now=Date.now()/1000;if(links.length&&!log.length)throw Error('لم أفهم أي إنذار');if(process.env.LOG)log.forEach(a=>console.log([a.event,a.topic,a.lv,new Date(a.from*1e3).toISOString(),a.cities.join('+')].join(' | ')));
 return{at:Math.floor(now),total:links.length,alerts:got.filter(a=>a&&a.cities.length&&a.to>now)}};
if(process.argv[1]?.endsWith('update.mjs')){const d=await run();await writeFile(OUT,JSON.stringify(d));console.log(`إنذارات المملكة ${d.total}، ويخص القصيم ${d.alerts.length}`)}
