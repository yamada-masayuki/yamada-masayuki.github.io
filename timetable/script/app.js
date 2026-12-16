'use strict';
const $=id=>document.getElementById(id), el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
let exceptions;
let data, lang='ja', mode='all', activeDetail=null, noticeType='', noticeText='';
const ui={ja:{brand:'プログラム・タイムテーブル',filters:'設定 ▾',collapse:'設定 ▴',org:'学部・組織',location:'実施場所',search:'キーワード',placeholder:'企画名・組織・講演者を検索（日英）',clearSearch:'検索をクリア',clearFilter:'検索による絞り込みを解除',view:'表示形式',timeline:'時間割',list:'一覧',density:'表示密度',dense:'高密度',normal:'標準',wide:'ゆったり',reset:'リセット',import:'CSV読込',allPrefix:'全区分',prefix:'区分',allOrg:'全組織',allLoc:'全場所',time:'時刻',timed:'時間指定',allDay:'終日範囲',unknown:'時刻未確定',empty:'該当する企画はありません。',speaker:'講演者',role:'役職・職階',capacity:'定員',period:'開始・終了',original:'元データ（日英併記を含む）',close:'閉じる',source:'学部名はExcelの原文を使用。開催日は未収録のためID先頭3桁で区分。00:00–00:00は時刻未確定扱い。',imported:'CSVを読み込みました。',error:'読込エラー：',count:'件',filterOn:'検索語で絞り込み中',untitled:'学部名なし'},en:{brand:'Program timetable',filters:'Filters ▾',collapse:'Filters ▴',org:'Organization',location:'Venue',search:'Search',placeholder:'Search title, organization or speaker (JA / EN)',clearSearch:'Clear search',clearFilter:'Clear search filter',view:'View',timeline:'Timetable',list:'List',density:'Density',dense:'Compact',normal:'Standard',wide:'Spacious',reset:'Reset',import:'Import CSV',allPrefix:'All groups',prefix:'Group',allOrg:'All organizations',allLoc:'All venues',time:'Time',timed:'Scheduled programs',allDay:'All-day range',unknown:'Time unspecified',empty:'No matching programs.',speaker:'Speaker',role:'Position',capacity:'Capacity',period:'Start / end',original:'Original source text (including bilingual text)',close:'Close',source:'Organization names come from the spreadsheet. Dates are not supplied; groups use the first three ID digits. 00:00–00:00 is treated as unspecified.',imported:'CSV imported.',error:'Import error: ',count:' programs',filterOn:'Filtered by search',untitled:'Unspecified organization'}};
const t=k=>ui[lang][k], jp=s=>/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s), latin=s=>/[A-Za-z]/.test(s);
// Detect language boundaries rather than blindly splitting every slash. Exact exceptions handle irregular source entries.
function splitLanguage(value){const s=String(value||'').trim();if(Object.hasOwn(exceptions,s))return exceptions[s];if(!jp(s)||!latin(s))return [s,s];
 for(const m of s.matchAll(/[/／]/g)){const a=s.slice(0,m.index).trim(),b=s.slice(m.index+1).trim();if(jp(a)&&!jp(b)&&latin(b))return [a,b];}
 const par=s.match(/^(.*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}].*?)[（(]([^（）()]+)[）)]$/u);if(par&&latin(par[2])&&!jp(par[2])&&/\s/.test(par[2]))return [par[1].trim(),par[2].trim()];
 // Conservative fallback for future CSVs: explicit dash, line break or whitespace followed by an English phrase.
 for(const m of s.matchAll(/(?:[―—–]\s*|[\r\n]+|\s+)(?=[A-Z])/g)){const a=s.slice(0,m.index).trim(),b=s.slice(m.index+m[0].length).trim();if(jp(a)&&!jp(b)&&/[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(b))return [a,b];}return [s,s];}
const local=s=>splitLanguage(s)[lang==='ja'?0:1];
const prefix=r=>r.id.split('-')[0], org=r=>organizationFor(r.organization||'')?.canonical||r.organization||t('untitled'), orgLabel=s=>organizationFor(s)?.name[lang]||local(s), min=s=>{const [h,m]=s.split(':').map(Number);return h*60+m;},clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const kind=r=>r.start==='00:00'&&r.end==='23:59'?'allDay':min(r.end)<=min(r.start)?'unknown':'timed';
const locNames={'zoom':'Zoom','zoomウェビナー':'Zoom Webinar','webサイト':'Website','機構HP':'Institute website'};const locLabel=s=>lang==='en'?(locNames[s]||s):s;
const cls=s=>({'zoom':'zoom','zoomウェビナー':'webinar','YouTube':'youtube','YouTube Live':'live'}[s]||'other');
// One location label component used in the timeline, cards and modal.
 // The square uses currentColor, so it always matches the label hue.
function platformLabel(location,extra=''){
 const label=el('span','platform-label '+cls(location)+(extra?' '+extra:''));
 label.append(el('span','platform-text',locLabel(location)));
 return label;
}
const normalizeOrg = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
let organizations = new Map();

function buildOrganizations(records) {
  const index = new Map();
  for (const {name, shortName, category, order} of records) {
    if (!['faculty', 'other'].includes(category) || !Number.isFinite(order) ||
        !['ja', 'en'].every(key => typeof name?.[key] === 'string' && name[key].trim() &&
          typeof shortName?.[key] === 'string' && shortName[key].trim() &&
          Array.from(shortName[key]).length <= 3 && !/[\r\n\t]/.test(shortName[key]))) {
      throw Error('Invalid organization: ' + JSON.stringify(name));
    }
    const canonical = name.ja === name.en ? name.ja : name.ja + '/' + name.en;
    const record = {name, shortName, category, order, canonical};
    for (const alias of [canonical, name.ja, name.en]) {
      const key = normalizeOrg(alias);
      if (index.has(key) && index.get(key) !== record) throw Error('Duplicate organization: ' + alias);
      index.set(key, record);
    }
  }
  return index;
}

function organizationFor(value) {
  return organizations.get(normalizeOrg(value)) ??
    organizations.get(normalizeOrg(splitLanguage(value)[0]));
}
const isFaculty = name => organizationFor(name)?.category === 'faculty';
function orgOrder(a,b) {
  const left = organizationFor(a), right = organizationFor(b);
  return Number(isFaculty(b)) - Number(isFaculty(a)) ||
    (left?.order ?? Infinity) - (right?.order ?? Infinity) || a.localeCompare(b,'ja');
}
const order=(a,b)=>min(a.start)-min(b.start)||min(a.end)-min(b.end)||a.id.localeCompare(b.id,'ja',{numeric:true});
const role=r=>r.role_visibility.startsWith('2')?'':r.speaker_role;
const roles={'教授':'Professor','准教授':'Associate Professor','客員教授':'Visiting Professor','助教':'Assistant Professor','特任研究員':'Project Researcher','理学系研究科長・理学部長':'Dean of the Graduate School / Faculty of Science','講演者役職、職階':'講演者役職、職階'};
const roleLabel=r=>lang==='en'?(roles[role(r)]||role(r)):role(r);
// Identical English source titles can refer to different Japanese topics. Keep the original topic as a qualifier.
let duplicates=new Set();function indexTitles(){const map=new Map();for(const r of data){const [ja,en]=splitLanguage(r.title),k=org(r)+'\0'+en;if(!map.has(k))map.set(k,new Set());map.get(k).add(ja);}duplicates=new Set([...map].filter(([,v])=>v.size>1).map(([k])=>k));}
function title(r){const [ja,en]=splitLanguage(r.title);return lang==='ja'?ja:duplicates.has(org(r)+'\0'+en)&&ja!==en?en+' — '+ja:en;}

function showDetail(r){activeDetail=r;$('detailId').textContent=r.id;const box=$('detailBody');box.replaceChildren(el('h2','',title(r)));const dl=el('dl');for(const [k,v] of [[t('org'),orgLabel(org(r))],[t('period'),r.start+' – '+r.end],[t('location'),locLabel(r.location)],[t('speaker'),r.speaker],[t('role'),roleLabel(r)],[t('capacity'),r.capacity_display]])if(v){const dd=el('dd');if(k===t('location'))dd.append(platformLabel(r.location));else dd.textContent=v;dl.append(el('dt','',k),dd);}box.append(dl);const details=el('details','original');details.append(el('summary','',t('original')),el('p','',r.title),el('p','',org(r)));box.append(details);if(!$('detail').open)$('detail').showModal();}

const keys=['id','start','end','location','capacity_calc','capacity_display','speaker','speaker_role','role_visibility','title','organization'];
const optionalKeys=['organization_short_ja','organization_short_en'];
function parseCSV(text){text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],v='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){v+='"';i++;}else quoted=false;}else v+=c;}else if(c==='"'&&v===''){quoted=true;}else if(c===','){row.push(v);v='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);rows.push(row);row=[];v='';}else v+=c;}if(quoted)throw Error('CSVの引用符が閉じていません。');if(row.length||v!==''){row.push(v);rows.push(row);}const header=rows.shift()||[];if(keys.some(k=>!header.includes(k)))throw Error('CSVの列名が指定形式と一致しません。');const out=rows.filter(r=>r.some(Boolean)).map((r,i)=>{if(r.length!==header.length)throw Error((i+2)+'行目の列数が不正です。');return Object.fromEntries([...keys,...optionalKeys].map(k=>[k,r[header.indexOf(k)]||'']));});const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;if(!out.length||out.some(r=>!r.id||!r.title||!r.location||!r.organization||!time.test(r.start)||!time.test(r.end)))throw Error('ID・タイトル・実施場所・学部名・時刻を確認してください。');if(new Set(out.map(r=>r.id)).size!==out.length)throw Error('IDが重複しています。');buildOrgShortIndex(out);return out;}

// UI strings: source text itself is selected by the bilingual detector above.
Object.assign(ui.ja,{whole:'全体',byOrg:'学部別',byHour:'時間帯別',dragHint:'枠をドラッグ・タップして移動',orgList:'組織一覧',tapHint:'学部名・時刻をタップして拡大',returnAll:'全体に戻る',previous:'前へ',next:'次へ',otherOrg:'研究所・その他の組織',faculties:'学部',orgUnit:'組織',timeActive:'時間帯開始時点で開催中',timeStarts:'この時間帯に開始',noHours:'時間指定のある企画がありません。',compressedHour:'企画のない時間帯（高さを圧縮）',noHourPrograms:'この時間帯に該当する時間指定の企画はありません。',otherTimes:'時間指定のない企画',minimap:'タイムテーブルのミニマップ',viewOrg:'この学部・組織を表示',viewHour:'この時間帯を表示',allCount:'件'});
Object.assign(ui.en,{whole:'All',byOrg:'By organization',byHour:'By hour',dragHint:'Drag or tap the map to move',orgList:'Organizations',tapHint:'Tap a heading or time to expand',returnAll:'Back to all',previous:'Previous',next:'Next',otherOrg:'Institutes & other organizations',faculties:'Faculties',orgUnit:' organizations',timeActive:'Already underway at start of hour',timeStarts:'Starting in this hour',noHours:'No scheduled programs.',compressedHour:'Empty hour (compressed height)',noHourPrograms:'No scheduled programs in this hour.',otherTimes:'Programs without a specified time',minimap:'Timetable minimap',viewOrg:'Show this organization',viewHour:'Show this hour',allCount:' programs'});
let selectedOrg='',selectedHour=null,baseRows=[],names=[],hours=[],layout=null,mapModel=null,mapGroup='',lastAll={x:0,y:0,org:''},lastGrid=null,drag=null;
const viewport=$('viewport'),content=$('content'),map=$('minimap'),thumb=$('mapThumb');
const prefersReduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const uniq=xs=>[...new Set(xs)];
function options(id,values,label,chosen,formatter=v=>v){const s=$(id);s.replaceChildren(new Option(label,''),...values.map(v=>new Option(formatter(v),v)));s.value=values.includes(chosen)?chosen:'';}
function filters(reset=false){const ps=uniq(data.map(prefix)).sort();options('prefix',ps,t('allPrefix'),reset?ps[0]:$('prefix').value,v=>t('prefix')+' '+v);}
function updateUI(){document.documentElement.lang=lang;document.title=t('brand');document.querySelectorAll('[data-i]').forEach(n=>n.textContent=t(n.dataset.i));$('ja').setAttribute('aria-pressed',lang==='ja');$('en').setAttribute('aria-pressed',lang==='en');$('prefix').setAttribute('aria-label',t('prefix'));$('query').placeholder=t('placeholder');$('query').setAttribute('aria-label',t('search'));$('clearSearch').setAttribute('aria-label',t('clearSearch'));$('clearSearch').title=t('clearSearch');$('clearFilter').setAttribute('aria-label',t('clearFilter'));$('clearFilter').title=t('clearFilter');$('notice').className='note'+(noticeType==='error'?' error':'');$('notice').textContent=noticeType?t(noticeType)+noticeText:'';map.setAttribute('aria-label',t('minimap')+' · '+t('dragHint'));document.querySelector('.modes').setAttribute('aria-label',t('view'));}
function getRows(){const q=$('query').value.normalize('NFKC').toLowerCase().trim(),p=$('prefix').value;return data.filter(r=>(!p||prefix(r)===p)&&q.split(/\s+/).every(w=>[r.title,r.id,r.location,locLabel(r.location),r.organization,org(r),shortOrgFor(org(r),'ja'),shortOrgFor(org(r),'en'),r.speaker,role(r)].join(' ').normalize('NFKC').toLowerCase().includes(w))).sort(order);}
function btn(label,fn,klass='',aria=''){const b=el('button',klass,label);b.type='button';b.onclick=fn;if(aria)b.setAttribute('aria-label',aria);return b;}
function icon(){const span=el('span','expandicon','⤢');span.setAttribute('aria-hidden','true');return span;}
function groupName(p){return t('prefix')+' '+p;}
function scheduleBounds(rows){const ts=rows.filter(r=>kind(r)==='timed');return ts.length?[Math.floor(Math.min(...ts.map(r=>min(r.start)))/60)*60,Math.ceil(Math.max(...ts.map(r=>min(r.end)))/60)*60]:[null,null];}
// Same lane assignment used for live schedule and map: no overlaps between cards in a lane.
function arrange(items){const ends=[],placed=[];for(const r of items.slice().sort(order)){let i=ends.findIndex(e=>e<=min(r.start));if(i<0)i=ends.length;ends[i]=min(r.end);placed.push({r,lane:i});}return {lanes:ends.length,placed};}
// Piecewise time axis: only completely empty, whole-hour bands may be half height.
 // Use the same forward/inverse mapping for cards, rail ticks and scroll anchors.
function makeTimeAxis(start,end,scale,scheduled,compress){
 const bands=[];let y=0;
 for(let h=start;h<end;h+=60){
  const compressed=compress&&!scheduled.some(r=>min(r.start)<h+60&&min(r.end)>h);
  const rate=scale*(compressed ? .5 : 1),height=60*rate;
  bands.push({start:h,end:h+60,y,height,rate,compressed});y+=height;
 }
 const variable=bands.some(b=>b.compressed);
 const position=minute=>{
  if(!variable)return (minute-start)*scale;
  const b=bands.find(b=>minute<b.end)||bands.at(-1);
  return b.y+(minute-b.start)*b.rate;
 };
 const minuteAt=offset=>{
  if(!variable)return start+offset/scale;
  const b=bands.find(b=>offset<b.y+b.height)||bands.at(-1);
  return b.start+(offset-b.y)/b.rate;
 };
 return {bands,variable,height:variable?y:(end-start)*scale,position,minuteAt};
}
function geometry(timed){const css=getComputedStyle(document.documentElement),factor=1,scale=parseFloat(css.getPropertyValue('--scale'))*factor,baseWidth=Math.round(parseFloat(css.getPropertyValue('--lane'))*factor),rail=parseFloat(css.getPropertyValue('--rail')),style=getComputedStyle(content),usable=Math.max(70,viewport.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-rail-2);
 const [start,end]=scheduleBounds(baseRows),groups=uniq(timed.map(prefix)).sort(),orgs=uniq(timed.map(org)).sort(orgOrder);
 const columns=orgs.map(name=>({name,lanes:Math.max(1,...groups.map(g=>arrange(timed.filter(r=>prefix(r)===g&&org(r)===name)).lanes))}));const total=columns.reduce((s,c)=>s+c.lanes,0);
 // Focus view fits several concurrent lanes on screen; dense groups may still scroll.
 const minWidth=mode==='org'?Math.min(baseWidth,96):baseWidth;const laneWidth=Math.max(minWidth,Math.floor(usable/Math.max(1,total)));let x=0;for(const c of columns){c.x=x;c.width=laneWidth*c.lanes;x+=c.width;}
 // Search must not turn a genuinely occupied hour into a compressed gap.
 const axes=new Map(groups.map(g=>{
  const scheduled=mode==='org'?data.filter(r=>prefix(r)===g&&org(r)===selectedOrg&&kind(r)==='timed'):[];
  return [g,makeTimeAxis(start,end,scale,scheduled,mode==='org')];
 }));
 return {start,end,scale,height:(end-start)*scale,laneWidth,width:x,columns,groups,rail,axes};
}
function renderTimeline(rs,g,geo){const axis=geo.axes.get(g);const sheet=el('div','sheet');sheet.dataset.group=g;sheet.style.setProperty('--hour',60*geo.scale+'px');const headers=el('div','headers'),rail=el('div','rail'),tracks=el('div','tracks'),corner=el('div','corner',t('time'));rail.style.height=axis.height+'px';sheet.append(corner,headers,rail,tracks);
 for(const band of axis.bands){
  const h=band.start,tick=el('div','tick'+(band.compressed?' compressed-hour':''));
  tick.style.top=axis.position(h)+'px';tick.style.height=band.height+'px';
  const b=btn(clock(h),()=>switchMode('hour',{hour:h,group:g}),'tickbtn',t('viewHour')+' '+clock(h)+(band.compressed?' · '+t('compressedHour'):''));
  if(band.compressed)b.title=t('compressedHour');
  b.append(icon());b.dataset.hour=h;tick.append(b);rail.append(tick);
 }
 for(const c of geo.columns){const head=el('div','head'),track=el('div','track');head.style.width=track.style.width=c.width+'px';head.dataset.org=track.dataset.org=c.name;track.style.height=axis.height+'px';
  if(axis.variable){
   track.classList.add('variable-axis');
   for(const band of axis.bands){
    const cell=el('div','timeband'+(band.compressed?' compressed-band':''));
    cell.style.top=axis.position(band.start)+'px';cell.style.height=band.height+'px';
    cell.setAttribute('aria-hidden','true');track.append(cell);
   }
  }const {placed}=arrange(rs.filter(r=>org(r)===c.name));const b=btn('',()=>switchMode('org',{org:c.name,group:g}),'headbtn',t('viewOrg')+' '+orgLabel(c.name));b.append(el('span','name',orgLabel(c.name)));if(mode==='all')b.append(icon());b.title=t('viewOrg')+' · '+orgLabel(c.name);b.setAttribute('aria-pressed',mode==='org'&&selectedOrg===c.name);head.append(b);headers.append(head);
  for(const {r,lane} of placed){const item=btn('',()=>showDetail(r),'event '+cls(r.location));const duration=min(r.end)-min(r.start);item.dataset.id=r.id;item.style.top=(axis.position(min(r.start))+1)+'px';item.style.height=Math.max(1,axis.position(min(r.end))-axis.position(min(r.start))-2)+'px';// Preserve the full timeline geometry; shrink only the event inside its lane.
   const maxEventWidth=mode==='org'&&matchMedia('(min-width:601px)').matches?c.width/2:Infinity;
   const eventWidth=Math.min(geo.laneWidth-4,maxEventWidth);
   item.style.left=(lane*geo.laneWidth+(geo.laneWidth-eventWidth)/2)+'px';
   item.style.width=eventWidth+'px';if(duration<=20)item.classList.add('short');if(duration<=5){item.classList.add('tiny');item.append(el('b','',r.start+' '+title(r)));}else item.append(el('time','',r.start+'–'+r.end),el('b','',title(r)));if(duration>=35)item.append(platformLabel(r.location,'evtloc'));item.title=r.start+'–'+r.end+' '+title(r);item.setAttribute('aria-label',item.title);track.append(item);}
  tracks.append(track);}
 return sheet;
}
function card(r){const b=btn('',()=>showDetail(r),'item hourcard '+cls(r.location));b.dataset.id=r.id;const meta=el('span','meta card-meta');meta.append(el('span','card-time',r.start+'–'+r.end),platformLabel(r.location));b.append(el('span','orgtag',orgLabel(org(r))),meta,el('b','name',title(r)));if(r.speaker)b.append(el('span','speaker',r.speaker));if(r.capacity_display)b.append(el('span','meta',t('capacity')+': '+r.capacity_display));return b;}
// Choose columns from the hour container width, not the number of events.
 // 270px target minimum, 6px gap, 2px padding on each side; at least two columns on desktop.
function hourColumnCount(containerWidth){
 return Math.max(2,Math.floor((containerWidth-4+6)/(270+6)));
}
function renderCards(rs,caption){if(!rs.length)return null;const parent=el('section','hoursection'),head=el('h2','hourheading');head.append(el('span','',caption),el('small','',String(rs.length)));const grid=el('div','hourgrid');rs.forEach(r=>grid.append(card(r)));parent.append(head,grid);return parent;}
// All-day programs are a normal, permanently visible section. Only unspecified
// times keep the existing expandable details element.
function appendUntimed(rs,k,parent,collapsed){
 if(!rs.length)return;
 const allDay=k==='allDay',d=el(allDay?'section':'details',allDay?'untimed allday':'untimed');
 if(!allDay)d.open=!collapsed;
 d.append(el(allDay?'h3':'summary',allDay?'untimed-title':'',t(k)+' · '+rs.length+t('count')));
 const list=el('div','hourgrid');rs.forEach(r=>list.append(card(r)));d.append(list);parent.append(d);
}
function navigateToOrg(name){switchMode('org',{org:name});}
function arrow(direction,fn,disabled){const b=btn(direction<0?'‹':'›',fn,'arrow',t(direction<0?'previous':'next'));b.disabled=disabled;return b;}
function renderNav(){const nav=$('navigation');nav.replaceChildren();nav.className='navigation '+(mode==='org'?'orgnav':'');for(const [id,m] of [['allMode','all'],['orgMode','org'],['hourMode','hour']])$(id).setAttribute('aria-pressed',String(mode===m));
 // The overview uses its own table and minimap for navigation; no extra toolbar is needed.
 nav.hidden=mode==='all';if(mode==='all')return;
 const back=btn('↖ '+t('whole'),()=>switchMode('all'),'navall',t('returnAll'));nav.append(back);
 const values=mode==='org'?names:hours,selected=mode==='org'?selectedOrg:selectedHour,idx=values.indexOf(selected),go=v=>mode==='org'?navigateToOrg(v):switchMode('hour',{hour:v});
 nav.append(arrow(-1,()=>go(values[idx-1]),idx<=0));const chips=el('div','chips '+(mode==='hour'?'hourchips':''));for(const v of values){const b=btn(mode==='org'?orgLabel(v):clock(v),()=>go(v));b.setAttribute('aria-pressed',String(selected===v));if(selected===v)b.dataset.current='1';chips.append(b);}nav.append(chips,arrow(1,()=>go(values[idx+1]),idx<0||idx>=values.length-1));
 if(mode==='org')nav.append(btn(t('orgList')+' ▾',openOrgDialog,'navall'));requestAnimationFrame(()=>{const cur=chips.querySelector('[data-current]');if(cur)chips.scrollLeft=cur.offsetLeft-chips.offsetLeft-(chips.clientWidth-cur.clientWidth)/2;});}
function openOrgDialog(){const wrap=$('orgChoices');wrap.replaceChildren();for(const [category,subset] of [[t('faculties'),names.filter(n=>isFaculty(n))],[t('otherOrg'),names.filter(n=>!isFaculty(n))]]){if(!subset.length)continue;wrap.append(el('h3','orggroup',category));const grid=el('div','org-choice-grid');for(const name of subset){const b=btn('',()=>{$('orgDialog').close();navigateToOrg(name);});b.append(el('span','',orgLabel(name)),el('small','',baseRows.filter(r=>org(r)===name).length+t('count')));b.setAttribute('aria-pressed',String(mode==='org'&&selectedOrg===name));grid.append(b);}wrap.append(grid);}if(!names.length)wrap.append(el('p','empty',t('empty')));$('orgDialog').showModal();}
function activeSheet(){const sheets=[...content.querySelectorAll('.sheet')],top=viewport.getBoundingClientRect().top;if(!sheets.length)return null;return sheets.find(s=>s.getBoundingClientRect().bottom>top+25)||sheets.at(-1);}
function anchor(){const s=activeSheet();if(!s||!layout)return null;const rail=s.querySelector('.rail');return {group:s.dataset.group,minute:layout.axes.get(s.dataset.group).minuteAt(Math.max(0,viewport.getBoundingClientRect().top-rail.getBoundingClientRect().top))};}
function restoreAnchor(a){if(!a||!layout)return;const s=[...content.querySelectorAll('.sheet')].find(x=>x.dataset.group===a.group)||content.querySelector('.sheet');if(!s)return;const rail=s.querySelector('.rail');const off=rail.getBoundingClientRect().top-viewport.getBoundingClientRect().top+viewport.scrollTop;const sheetTop=s.getBoundingClientRect().top-viewport.getBoundingClientRect().top+viewport.scrollTop;viewport.scrollTop=Math.max(0,a.minute===layout.start?sheetTop:off+layout.axes.get(s.dataset.group).position(a.minute));}
// Search styling is derived from the same normalized query as getRows().
function updateSearchState(){
 const raw=$('query').value,active=!!raw.normalize('NFKC').trim();
 $('searchline').classList.toggle('filter-active',active);
 $('clearSearch').hidden=raw.length===0;
 $('filterSummary').classList.toggle('filter-active',active);
 $('filterSummary').hidden=!active;
 $('filterSummaryLabel').textContent=active?t('filterOn'):'';
}
function render({preserve=false,at=null,x=null,animate=false}={}){const oldX=viewport.scrollLeft,oldY=viewport.scrollTop;drag=null;map.classList.remove('dragging');baseRows=getRows();names=uniq(baseRows.map(org)).sort(orgOrder);const bounds=scheduleBounds(baseRows);hours=[];if(bounds[0]!=null)for(let h=bounds[0];h<bounds[1];h+=60)hours.push(h);if(!names.includes(selectedOrg))selectedOrg=names[0]||'';if(!hours.includes(selectedHour))selectedHour=hours[0]??null;
 const rows=mode==='org'?baseRows.filter(r=>org(r)===selectedOrg):baseRows;const timed=rows.filter(r=>kind(r)==='timed');const selectedRows=mode==='hour'?timed.filter(r=>selectedHour!=null&&min(r.start)<selectedHour+60&&min(r.end)>selectedHour):rows;const hourCount=selectedRows.length;
 $('count').textContent=(mode==='hour'?hourCount:rows.length)+' / '+data.length+t('count');updateSearchState();
 renderNav();content.replaceChildren();content.classList.toggle('hourview',mode==='hour');content.classList.toggle('orgview',mode==='org');layout=null;mapModel=null;mapGroup='';
 if(!rows.length){if($('prefix').value)content.append(el('h2','section-title group-title',groupName($('prefix').value)));content.append(el('div','empty',t('empty')));}
 else if(mode==='hour'){const body=el('div','hourcontent');if(selectedHour!=null){body.append(el('h2','focusTitle',clock(selectedHour)+' – '+clock(selectedHour+60)));
 // Both counts use the same filtered programs that are rendered below.
 const underway=selectedRows.filter(r=>min(r.start)<selectedHour).length;
 const starting=selectedRows.length-underway;
 const summary=el('dl','hour-summary');
 summary.append(el('dt','',t('timeActive')),el('dd','underway-count',String(underway)),
                el('dt','',t('timeStarts')),el('dd','starting-count',String(starting)));
 body.append(summary);
 }else body.append(el('p','empty',t('noHours')));
 for(const g of uniq(rows.map(prefix)).sort()){const list=selectedRows.filter(r=>prefix(r)===g);body.append(el('h2','section-title group-title',groupName(g)));const ongoing=list.filter(r=>min(r.start)<selectedHour),starting=list.filter(r=>min(r.start)>=selectedHour);for(const [entries,label] of [[ongoing,t('timeActive')],[starting,t('timeStarts')]]){const c=renderCards(entries,label);if(c)body.append(c);}if(selectedHour!=null&&!list.length)body.append(el('p','empty',t('noHourPrograms')));const rest=rows.filter(r=>prefix(r)===g);appendUntimed(rest.filter(r=>kind(r)==='allDay'),'allDay',body,true);appendUntimed(rest.filter(r=>kind(r)==='unknown'),'unknown',body,true); }content.append(body);
 // Measure only after attaching the container. Existing resize handling rerenders
 // this view, so the shared column count follows the available width.
 if(matchMedia('(min-width:601px)').matches){
  body.style.setProperty('--hour-columns',String(hourColumnCount(body.clientWidth)));
 }
 }else{if(timed.length)layout=geometry(timed);for(const g of uniq(rows.map(prefix)).sort()){const subset=rows.filter(r=>prefix(r)===g),ts=subset.filter(r=>kind(r)==='timed');const sec=el('section','section');sec.append(el('h2','section-title group-title',groupName(g)));if(mode==='org')sec.append(el('h2','section-title',orgLabel(selectedOrg)+' · '+subset.length+t('count')));if(ts.length)sec.append(renderTimeline(ts,g,layout));appendUntimed(subset.filter(r=>kind(r)==='allDay'),'allDay',sec,!!ts.length);appendUntimed(subset.filter(r=>kind(r)==='unknown'),'unknown',sec,!!ts.length);content.append(sec);}}
 $('mapwrap').hidden=!(layout&&layout.width>0&&(mode==='all'||layout.width>viewport.clientWidth-layout.rail));
 if(at&&mode!=='hour')restoreAnchor(at);else viewport.scrollTop=preserve?oldY:0;viewport.scrollLeft=x??(preserve?oldX:0);
 if(animate&&!prefersReduced()){if(mode==='org'){for(const node of content.querySelectorAll('.head,.track')){node.animate([{transform:'scaleX(.94)',transformOrigin:'left',opacity:.65},{transform:'scaleX(1)',opacity:1}],{duration:180,easing:'ease-out'});}}else content.animate([{opacity:.55,transform:'translateY(2px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'ease-out'});}
 refreshMap(true);
}
function switchMode(next,{org:targetOrg,hour,group}={}){const prior=mode,a=anchor();if(prior===next&&(!targetOrg||targetOrg===selectedOrg)&&(hour==null||hour===selectedHour))return;if(prior==='all'&&next!=='all'){let x=viewport.scrollLeft;const c=targetOrg&&layout?.columns.find(c=>c.name===targetOrg);if(c&&(c.x+c.width<=x||c.x>=x+viewport.clientWidth-layout.rail))x=c.x;lastAll={x,y:viewport.scrollTop,org:targetOrg||selectedOrg};}if(prior!=='hour'&&next==='hour')lastGrid=a;if(targetOrg)selectedOrg=targetOrg;if(hour!=null)selectedHour=hour;
 if(prior==='hour'&&next==='hour'&&hour===undefined)return;mode=next;
 if(next==='all'){const restore=prior==='hour'?(lastGrid?{...lastGrid,minute:selectedHour??lastGrid.minute}:null):a;render({at:restore,x:lastAll.x,animate:true});if(prior==='org'&&selectedOrg!==lastAll.org&&layout){const c=layout.columns.find(c=>c.name===selectedOrg);if(c)viewport.scrollLeft=c.x;}refreshMap(true);}
 else if(next==='org'){render({at:prior==='hour'?lastGrid:a,animate:true});}
 else render({animate:true});
}
// Organization navigation bar: readable 1–3 character aliases replace miniature events.
// Keep columns proportional except where a minimum label width is required.
// CSV overrides are organization-wide, independent of the search or group.
// A blank is allowed; one nonblank abbreviation anywhere is sufficient.
// Validate conflicts rather than silently choosing an arbitrary abbreviation.
let orgShortIndex=new Map();
function buildOrgShortIndex(rows){
 const index=new Map();
 for(const r of rows){
  const key=org(r);
  if(!index.has(key))index.set(key,['','']);
  const pair=index.get(key);
  for(const [i,k] of optionalKeys.entries()){
   const value=String(r[k]||'').trim();
   if(!value)continue;
   if(Array.from(value).length>3 || /[\r\n\t]/.test(value))throw Error((lang==='ja'?'略称は1～3文字で指定してください: ':'Abbreviations must be 1–3 characters: ')+key+' / '+k);
   if(pair[i]&&pair[i]!==value)throw Error((lang==='ja'?'同一組織の略称が一致していません: ':'Conflicting abbreviations for organization: ')+key+' / '+k);
   pair[i]=value;
  }
 }
 return index;
}
function shortOrgFor(name,language){
 const i=language==='ja'?0:1,[ja,en]=splitLanguage(name);
 return orgShortIndex.get(organizationFor(name)?.canonical ?? name)?.[i]||organizationFor(name)?.shortName[language]||Array.from(language==='ja'?ja:en).slice(0,3).join('');
}
function shortOrg(name){return shortOrgFor(name,lang);}
// Piecewise mapping preserves the correspondence between the label strip and
// actual schedule coordinates, even when small columns need extra label width.
function labelSegments(cols,w){const n=cols.length,total=cols.reduce((s,c)=>s+c.width,0);
 if(!n||!total)return [];
 const floor=Math.min(11.5,w/n);let remaining=w,weight=total,free=cols.map((c,i)=>i),widths=Array(n).fill(0);
 while(free.length){const tiny=free.filter(i=>weight&&remaining*cols[i].width/weight<floor-1e-7);
  if(!tiny.length){for(const i of free)widths[i]=weight?remaining*cols[i].width/weight:remaining/free.length;break;}
  for(const i of tiny){widths[i]=floor;remaining-=floor;weight-=cols[i].width;}free=free.filter(i=>!tiny.includes(i));
 }
 let x=0;return cols.map((c,i)=>{const item={...c,px:x,pw:i===n-1?w-x:widths[i]};x+=item.pw;return item;});
}
function tableToMap(value){const a=mapModel?.segments||[];if(!a.length)return 0;const s=a.find(c=>value<=c.x+c.width)||a.at(-1);return s.px+s.pw*Math.max(0,Math.min(1,(value-s.x)/s.width));}
function mapToTable(value){const a=mapModel?.segments||[];if(!a.length)return 0;const s=a.find(c=>value<=c.px+c.pw)||a.at(-1);return s.x+s.width*Math.max(0,Math.min(1,(value-s.px)/s.pw));}
function makeMap(g){if(!layout||!g)return null;const canvas=$('mapCanvas'),w=Math.max(1,map.clientWidth),h=Math.max(1,canvas.clientHeight),dpr=Math.max(1,window.devicePixelRatio||1);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);const segments=labelSegments(layout.columns,w);
 for(const [i,c] of segments.entries()){
  ctx.fillStyle=i%2?'#dce8ef':'#f0f5f8';ctx.fillRect(c.px,0,c.pw,h);
  ctx.strokeStyle='#9cb4c5';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(c.px+.5,0);ctx.lineTo(c.px+.5,h);ctx.stroke();
  const label=shortOrg(c.name),chars=Array.from(label),size=Math.min(12,Math.max(7.5,c.pw-1.3)),cx=c.px+c.pw/2;
  ctx.save();ctx.beginPath();ctx.rect(c.px+.5,0,Math.max(0,c.pw-1),h);ctx.clip();ctx.fillStyle='#183c55';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 '+size+'px -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif';
  const measured=ctx.measureText(label).width,verticalSpan=Math.max(1,h-8);
  if(measured<=c.pw-2){ctx.fillText(label,cx,h/2);}
  else if(lang==='ja'&&jp(label)){
   // Stack longer abbreviations around the same center, above the grip overlap.
   const fitSize=Math.min(size,verticalSpan/chars.length),line=Math.min(fitSize+1,verticalSpan/chars.length);
   ctx.font='700 '+fitSize+'px -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif';
   chars.forEach((ch,j)=>ctx.fillText(ch,cx,h/2+(j-(chars.length-1)/2)*line));
  }else{
   // Rotated Latin abbreviations are fitted to the centered safe height.
   if(measured>verticalSpan)ctx.font='700 '+size*verticalSpan/measured+'px sans-serif';
   ctx.translate(cx,h/2);ctx.rotate(-Math.PI/2);ctx.fillText(label,0,0);
  }
  ctx.restore();
 }return {w,h,g,segments};
}
function refreshMap(force=false){if($('mapwrap').hidden||!layout)return;const sheet=activeSheet();if(!sheet)return;const g=sheet.dataset.group;if(force||!mapModel||g!==mapGroup||mapModel.w!==map.clientWidth){mapModel=makeMap(g);mapGroup=g;}const max=Math.max(0,viewport.scrollWidth-viewport.clientWidth),usable=Math.min(layout.width,Math.max(1,layout.width-max)),start=Math.min(max,viewport.scrollLeft),end=Math.min(layout.width,start+usable);
 const left=tableToMap(start),tw=tableToMap(end)-left;thumb.style.width=Math.max(0,tw)+'px';thumb.style.left=left+'px';// Keep arrows only when the thumb has space; the whole thumb remains draggable.
 thumb.classList.toggle('narrow-handle',tw<38);
 map.classList.toggle('no-scroll',max<=0);
 // Preserve a useful nonvisual scrollbar description without displaying organization counts.
 const visible=layout.columns.filter(c=>c.x+c.width>start+.5&&c.x<end-.5);const visibleNames=visible.map(c=>orgLabel(c.name)).join(lang==='ja'?'、':', ');map.setAttribute('aria-valuemin','0');map.setAttribute('aria-valuemax',String(Math.round(max)));map.setAttribute('aria-valuenow',String(Math.round(viewport.scrollLeft)));map.setAttribute('aria-valuetext',(!$('prefix').value?groupName(g)+' · ':'')+(visibleNames||t('minimap')));map.dataset.thumbWidth=tw;map.dataset.thumbLeft=left;map.dataset.visibleWidth=usable;}
function dragTo(clientX){if(!drag||!mapModel)return;const max=viewport.scrollWidth-viewport.clientWidth;if(max<=0)return;const x=clientX-map.getBoundingClientRect().left;viewport.scrollLeft=Math.max(0,Math.min(max,mapToTable(x)-drag.offset));refreshMap();}
map.addEventListener('pointerdown',e=>{if(e.button!==0||!layout||!mapModel)return;const max=viewport.scrollWidth-viewport.clientWidth;if(max<=0)return;e.preventDefault();map.focus({preventScroll:true});const x=e.clientX-map.getBoundingClientRect().left,left=Number(map.dataset.thumbLeft),tw=Number(map.dataset.thumbWidth),usable=Number(map.dataset.visibleWidth);drag={id:e.pointerId,offset:x>=left&&x<=left+tw?mapToTable(x)-viewport.scrollLeft:usable/2};map.setPointerCapture(e.pointerId);map.classList.add('dragging');dragTo(e.clientX);});map.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)dragTo(e.clientX);else if(e.pointerType==='mouse'&&mapModel){const px=e.clientX-map.getBoundingClientRect().left,c=mapModel.segments.find(c=>px>=c.px&&px<c.px+c.pw);map.title=c?orgLabel(c.name):'';}});
function finishDrag(e){if(drag?.id===e.pointerId){drag=null;map.classList.remove('dragging');if(map.hasPointerCapture(e.pointerId))map.releasePointerCapture(e.pointerId);}}for(const name of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(name,finishDrag);
map.addEventListener('keydown',e=>{const step=Math.max(50,viewport.clientWidth*.4);let x=viewport.scrollLeft;switch(e.key){case 'ArrowLeft':x-=step;break;case 'ArrowRight':x+=step;break;case 'PageUp':x-=viewport.clientWidth;break;case 'PageDown':x+=viewport.clientWidth;break;case 'Home':x=0;break;case 'End':x=viewport.scrollWidth;break;default:return;}e.preventDefault();viewport.scrollLeft=x;refreshMap();});
let frame=0;viewport.addEventListener('scroll',()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;refreshMap();});},{passive:true});
function setLanguage(l){lang=l;updateUI();filters();render({preserve:true});if($('detail').open&&activeDetail)showDetail(activeDetail);}
async function initialize() {
  document.body.inert = true;
  $('notice').textContent = '読み込み中…';
  try {
    const [payload, master] = await Promise.all(
      ['data/data.json', 'data/organizations.json'].map(async path => {
        const response = await fetch(path);
        if (!response.ok) throw Error(path + ' HTTP ' + response.status);
        return response.json();
      })
    );
    organizations = buildOrganizations(master);
    if (!Array.isArray(payload.programs) || !payload.exceptions) throw new Error('Invalid timetable data');
    data = payload.programs;
    exceptions = payload.exceptions;
  } finally {
    document.body.inert = false;
  }
  $('notice').textContent = '';

  $('allMode').onclick=()=>switchMode('all');$('orgMode').onclick=()=>switchMode('org');$('hourMode').onclick=()=>switchMode('hour');
  $('closeOrg').onclick=()=>$('orgDialog').close();$('orgDialog').onclick=e=>{if(e.target===$('orgDialog'))$('orgDialog').close();};
  $('close').onclick=()=>$('detail').close();$('detail').onclick=e=>{if(e.target===$('detail'))$('detail').close();};
  $('ja').onclick=()=>setLanguage('ja');$('en').onclick=()=>setLanguage('en');
  $('prefix').onchange=()=>render();$('query').oninput=()=>render();$('query').addEventListener('search',()=>render());
  $('clearSearch').onclick=()=>{$('query').value='';render();$('query').focus({preventScroll:true});};
  // Both clear controls remove the same keyword filter and return to the search field.
  $('clearFilter').onclick=$('clearSearch').onclick;
  $('query').addEventListener('keydown',e=>{if(e.key==='Escape'&&$('query').value){e.preventDefault();$('clearSearch').click();}});

  $('import').onclick=()=>$('file').click();$('file').onchange=async()=>{try{if(!$('file').files.length)return;const nextData=parseCSV(await $('file').files[0].text());const nextIndex=buildOrgShortIndex(nextData);data=nextData;orgShortIndex=nextIndex;indexTitles();filters(true);$('query').value='';mode='all';selectedOrg='';selectedHour=null;lastAll={x:0,y:0,org:''};noticeType='imported';noticeText=' ('+data.length+')';render();}catch(e){noticeType='error';noticeText=e.message;}finally{updateUI();$('file').value='';}};
  let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>render({at:anchor(),preserve:true}),100);});orgShortIndex=buildOrgShortIndex(data);indexTitles();updateUI();filters(true);render();

}
initialize().catch(error => {
  console.error(error);
  $('notice').textContent = '初期データを読み込めません。HTTPサーバー経由で開き、data/data.json と data/organizations.json を確認してください。';
});
