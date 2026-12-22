const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
// Node exposes ES modules in isolated VM contexts behind this flag.
if (!vm.SourceTextModule) {
  const result = require('node:child_process').spawnSync(
    process.execPath, ['--experimental-vm-modules', __filename], {stdio:'inherit'}
  );
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert(html.includes('<link rel="stylesheet" href="style/style.css">'));
assert(html.includes('<script type="module" src="script/app.js"></script>'));
const css=fs.readFileSync(path.join(root,'style/style.css'),'utf8');
const modules = new Map();
const sources = [];
function loadModule(filename) {
  if (!modules.has(filename)) {
    let source = fs.readFileSync(filename, 'utf8');
    sources.push(source);
    // Keep legacy assertions inside the test VM, with access to module-local state.
    if (filename === path.join(root, 'script/app.js')) {
      source += `
        import {keys} from './data.js';
        import {labelSegments, mapTypography} from './minimap.js';
        import {names,hours,selectedOrg,selectedHour,baseRows} from './state.js';
        import {geometry} from './timeline.js';
        import {hourColumnCount} from './cards.js';
        import {kind,min,makeTimeAxis} from './schedule.js';
        import {org,orgOrder,isFaculty,shortOrgFor,buildOrgShortIndex,setOrgShortIndex} from './organization.js';
        import {ui, platforms, exceptions, cls, locLabel, roleLabel, splitLanguage} from './i18n.js';
        import {organizations, organizationFor, buildOrganizations, optionalKeys} from './organization.js';
        export const inspect = expression => eval(expression);
      `;
    }
    modules.set(filename, new vm.SourceTextModule(source, {context, identifier: filename}));
  }
  return modules.get(filename);
}
class Node {
 constructor(tag='div',id=''){this.clientLeft=0;this.clientTop=0;this.tagName=tag;this.id=id;this.children=[];this.dataset={};this.attributes={};this.className='';this.hidden=false;this.scrollLeft=0;this.scrollTop=0;this.clientWidth=id==='minimap'?380:id==='viewport'?390:100;this.clientHeight=id==='minimap'?30:700;this.style={setProperty(k,v){this[k]=v}};this.val='';this.classList={add:x=>this.className+=' '+x,remove:x=>this.className=this.className.split(' ').filter(c=>c!==x).join(' '),toggle:(x,b)=>b?this.classList.add(x):this.classList.remove(x)};}
 get value(){return this.val} set value(v){this.val=String(v)}
 get textContent(){return this.txt??this.children.map(x=>x.textContent??x).join('')} set textContent(v){this.txt=String(v);this.children=[]}
 append(...children){for(const n of children){this.children.push(n);if(typeof n==='object'){n.parent=this;if(n.className==='hourcontent')n.clientWidth=nodes.viewport.clientWidth;}}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 setAttribute(k,v){this.attributes[k]=String(v)} getAttribute(k){return this.attributes[k]}
 querySelectorAll(s){let out=[];for(const x of this.children){if(typeof x!=='object')continue;if((s.startsWith('.')&&x.className.split(' ').includes(s.slice(1)))||(s==='[data-current]'&&x.dataset.current))out.push(x);out.push(...x.querySelectorAll(s))}return out}
 querySelector(s){return this.querySelectorAll(s)[0]??null}
 getBoundingClientRect(){return {top:0,bottom:700,left:0,width:this.clientWidth,height:this.clientHeight}}
 get scrollWidth(){return this.id==='viewport'?Math.max(390,...nodes.content.querySelectorAll('.sheet').map(s=>s.querySelector('.tracks').children.reduce((n,x)=>n+parseFloat(x.style.width),40))):this.clientWidth}
 addEventListener(k,fn){(this.events??={})[k]=fn} focus(){} setPointerCapture(){} hasPointerCapture(){return true} releasePointerCapture(){} animate(){}
 showModal(){this.open=true} close(){this.open=false}
 getContext(){return new Proxy({},{get:(t,k)=>k==='measureText'?(s)=>({width:[...s].length*9}):()=>{},set:()=>true})}
}
const nodes={};for(const m of html.matchAll(/id="([^"]+)"/g))nodes[m[1]]=new Node('div',m[1]);

nodes.mapCanvas.clientHeight=38;nodes.minimap.clientHeight=46;nodes.mapwrap.hidden=true;
const modes=new Node();const doc={documentElement:new Node(),getElementById:id=>nodes[id],createElement:t=>new Node(t),createTextNode:s=>s,querySelectorAll:()=>[],querySelector:()=>modes};
const context={document:doc,console,Option:function(t,v){let n=new Node('option');n.textContent=t;n.value=v;return n},window:{devicePixelRatio:1,addEventListener(){}},getComputedStyle:n=>({lineHeight:'14.3px',paddingLeft:'0',paddingRight:'0',getPropertyValue:k=>({'--scale':'2.45','--lane':'112','--rail':'40'})[k]}),matchMedia:q=>({matches:q.includes("min-width:601px")?nodes.viewport.clientWidth>=601:true}),requestAnimationFrame:fn=>{fn();return 1},clearTimeout,setTimeout};
doc.body=new Node('body');
context.fetch=async url=>{
  if (url === 'data/programs.csv') {
    return {ok:true,text:async()=>fs.readFileSync(path.join(root,url),'utf8')};
  }
  assert(/^data\/(organizations|platforms|roles|exceptions|locales\/(ja|en))\.json$/.test(url));
  return {ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,url),'utf8'))};
};
async function run(){
vm.createContext(context);
const app = loadModule(path.join(root, 'script/app.js'));
await app.link((specifier, parent) => loadModule(path.resolve(path.dirname(parent.identifier), specifier)));
await app.evaluate();
const evalj = app.namespace.inspect;
const source = sources.join('\n');
assert(evalj('data.every(row => platforms.has(row.location))'));
assert.equal(evalj("locLabel('未登録')"),'未登録');
assert.equal(evalj("cls('未登録')"),'other');
assert(evalj("Object.entries(exceptions).every(([raw, pair]) => splitLanguage(raw) === pair)"));
for(const [,key] of source.matchAll(/\bt\('([^']+)'\)/g)){
  assert(evalj('Object.hasOwn(ui.ja,'+JSON.stringify(key)+')'),key);
}
assert.equal(nodes.content.querySelectorAll('.event').length,82);assert.equal(evalj('data.length'),299);assert.equal(evalj('layout.columns.length'),evalj('names.length'));console.log('initial',nodes.count.textContent,nodes.minimap.getAttribute("aria-valuetext"));
assert.equal(nodes.content.querySelector('.headbtn').querySelector('.expandicon').getAttribute('aria-hidden'),'true');
assert.equal(nodes.content.querySelector('.tickbtn').querySelector('.expandicon').getAttribute('aria-hidden'),'true');
evalj("switchMode('org',{org:layout.columns[0].name})");assert.equal(nodes.content.querySelectorAll('.head').length,1);assert.equal(nodes.orgMode.getAttribute('aria-pressed'),'true');
assert(nodes.content.querySelector('.org-heading'));
assert.equal(nodes.content.querySelector('.headbtn'),null);
assert(nodes.content.querySelector('.tickbtn'));
evalj("switchMode('hour',{hour:660})");assert.equal(nodes.hourMode.getAttribute('aria-pressed'),'true');const hourCount=evalj("baseRows.filter(r=>kind(r)==='timed'&&min(r.start)<720&&min(r.end)>660).length");assert.equal(nodes.content.querySelectorAll('.hourcard').length,hourCount);
assert.equal(nodes.content.querySelector('.underway-count').textContent,'6');
assert.equal(nodes.content.querySelector('.starting-count').textContent,'13');
const expanded = type => nodes.content.querySelector('.'+type).getAttribute('aria-expanded');
assert.equal(nodes.content.querySelector('.hour-summary'),null);
assert.equal(expanded('underway'),'false');
assert.equal(expanded('starting'),'true');
nodes.content.querySelector('.underway').onclick();
nodes.content.querySelector('.starting').onclick();
assert.equal(nodes.content.querySelector('.hour-panel').hidden,false);
const hourButtons = () => nodes.navigation.querySelector('.hourchips').children;
assert(hourButtons().every(b=>/^\d{2}:00 –$/.test(b.children[0].textContent)));
const targetHour = hourButtons().find(b=>b.children[0].textContent==='13:00 –');
const strip = nodes.navigation.querySelector('.hourchips');
strip.scrollLeft = 83;
targetHour.onclick();
assert.equal(expanded('starting'),'false');
assert.equal(strip.scrollLeft,83);
assert.equal(nodes.navigation.querySelector('.hourchips'),strip);
const chosen = hourButtons().filter(b=>b.getAttribute('aria-pressed')==='true');
assert.equal(chosen.length,1);
assert.equal(chosen[0],targetHour);
nodes.navigation.querySelectorAll('.arrow')[1].onclick();
assert.equal(nodes.content.querySelector('.focusTitle').textContent,'14:00 – 15:00');
nodes.navigation.querySelectorAll('.arrow')[0].onclick();
assert(chosen[0].getAttribute('aria-label').startsWith('13:00 – 14:00'));
assert.equal(nodes.content.querySelector('.focusTitle').textContent,'13:00 – 14:00');
nodes.prefix.value='002';
evalj("switchMode('hour',{hour:600})");
const orgGroups=nodes.content.querySelectorAll('.hour-org');
assert.equal(orgGroups.length,10);
const orgTitles=orgGroups.map(g=>g.querySelector('.hour-org-title').children[0].textContent);
assert.deepEqual(orgTitles.slice(0,4),['医学部','工学部','文学部','理学部']);
const scienceGroup=orgGroups[3];
assert.equal(scienceGroup.querySelector('.hour-org-title').children[1].textContent,'39');
assert.equal(scienceGroup.querySelectorAll('.hourcard').length,39);
assert.equal(scienceGroup.querySelector('.orgtag'),null);
const times=scienceGroup.querySelectorAll('.card-time').map(t=>t.textContent.slice(0,5));
assert.deepEqual(times,[...times].sort());
assert.equal(orgGroups.flatMap(g=>g.querySelectorAll('.hourcard')).length,62);
nodes.prefix.value='001';
evalj("render()");
assert.equal(nodes.content.querySelector('.underway-count'),null);
evalj("switchMode('hour',{hour:660})");
evalj("setLanguage('en')");
assert.equal(evalj("locLabel('zoomウェビナー')"),'Zoom Webinar');
assert.equal(evalj("roleLabel({speaker_role:'教授',role_visibility:'1'})"),'Professor');
assert.throws(()=>evalj("parseCSV('bad')"),/column names/);

assert.equal(nodes.content.querySelector('.underway-count').textContent,'6');
assert.equal(nodes.content.querySelector('.starting-count').textContent,'13');
nodes.prefix.value='002';evalj('render()');
assert.equal(expanded('underway'),'false');
assert.equal(expanded('starting'),'true');
assert.equal(nodes.content.querySelector('.underway-count').textContent,'9');
assert.equal(nodes.content.querySelector('.starting-count').textContent,'35');
nodes.prefix.value='001';nodes.query.value='zoom';evalj('render()');
assert.equal(Number(nodes.content.querySelector('.underway-count')?.textContent ?? 0)+Number(nodes.content.querySelector('.starting-count')?.textContent ?? 0),nodes.content.querySelectorAll('.hourcard').length);
nodes.query.value='';evalj('render()');
assert.equal(expanded('underway'),'true');
assert.equal(expanded('starting'),'false');
evalj("switchMode('all');switchMode('hour',{hour:660})");
assert.equal(expanded('underway'),'false');
assert.equal(expanded('starting'),'true');
console.log('Hour disclosures checked for state retention, reset and filtered totals.');
evalj("switchMode('all')");assert.equal(nodes.content.querySelectorAll('.event').length,82);
nodes.prefix.value='';evalj('render()');assert.equal(nodes.content.querySelectorAll('.event').length,239);assert.equal(nodes.content.querySelectorAll('.hourcard').length,60);
nodes.prefix.value='002';evalj('render()');assert.equal(nodes.content.querySelectorAll('.event').length,157);
evalj("setLanguage('en')");assert(nodes.count.textContent.includes('programs'));
const csv=fs.readFileSync(path.join(root,'data/programs.csv'),'utf8');context.csvText=csv;assert.equal(evalj('parseCSV(csvText).length'),299);evalj('render()');
const before=nodes.viewport.scrollLeft;
const pointer = {button:0, pointerId:1, clientX:8, preventDefault(){}};
nodes.minimap.events.pointerdown(pointer);
nodes.minimap.events.pointermove({...pointer,clientX:300});
nodes.minimap.events.pointerup(pointer);
assert(!nodes.minimap.className.includes('dragging'));
assert(nodes.viewport.scrollLeft>before);console.log('drag scroll',nodes.viewport.scrollLeft,'hour count',hourCount);
const dragPosition = nodes.viewport.scrollLeft;
nodes.minimap.events.pointermove({...pointer,clientX:40});
assert.equal(nodes.viewport.scrollLeft,dragPosition);
const keyOnMap = key => nodes.minimap.events.keydown({key,preventDefault(){}});
keyOnMap('Home');
assert.equal(nodes.viewport.scrollLeft,0);
keyOnMap('ArrowRight');
const shifted = nodes.viewport.scrollLeft;
assert(shifted>0);
assert.equal(Number(nodes.minimap.getAttribute('aria-valuenow')),Math.round(shifted));
nodes.hourMode.onclick();
assert(nodes.mapwrap.hidden);
nodes.allMode.onclick();
assert.equal(nodes.viewport.scrollLeft,shifted);
assert(!nodes.mapwrap.hidden);
for(const px of [0,10,50,200,379,380]){context.px=px;const x=evalj('minimap.mapToTable(px)');context.xx=x;assert(Math.abs(evalj('minimap.tableToMap(xx)')-px)<1e-6);}
assert(evalj('labelSegments(layout.columns,380).every(c=>c.pw>=11.5-1e-6)'));
// A single narrow column changes the orientation for the whole minimap.
const typography = evalj('mapTypography');
const measure = {measureText: s => ({width: s.length * 7})};
const narrow = [{pw:50},{pw:12}];
const wide = typography(measure, [{pw:50},{pw:25}], ['Law','Eng'], 38, 12, 'en');
assert.equal(wide.direction, 'horizontal');
assert.equal(wide.size, 12);
const rotated = typography(measure, narrow, ['Law','Eng'], 38, 12, 'en');
assert.equal(rotated.direction, 'rotate');
assert.equal(rotated.size, 11);
const stacked = typography(measure, narrow, ['法','教育'], 38, 11, 'ja');
assert.equal(stacked.direction, 'stack');
assert.equal(stacked.size, 10);
assert(typography(measure, [{pw:9}], ['Eng'], 38, 11, 'en').size < 9);
assert.equal(evalj('new Set(organizations.values()).size'),30);
assert(evalj('data.every(r=>organizationFor(r.organization))'));
assert(evalj("org({organization:' Faculty  of Law '})===org({organization:'法学部'})"));
assert(evalj("isFaculty('法学部／Faculty of Law')"));
assert.equal(evalj("shortOrgFor('未登録組織','ja')"),'未登録');
assert(!evalj("isFaculty('未登録組織')"));
assert.throws(()=>evalj("buildOrganizations(Array(2).fill(organizationFor('法学部')))"),/Duplicate/);
assert.equal(evalj('parseCSV(csvText).length'),299);
// Generate a 13-column import from the same programs, including quoted fields.
const columns=evalj('[...keys,...optionalKeys]');
const quote=value=>'"'+value.replaceAll('"','""')+'"';
const revised=[columns.join(','),...evalj('parseCSV(csvText)').map(row=>
  columns.map(key=>quote(row[key])).join(',')
)].join('\r\n');
context.revised=revised;
context.invalidOverrides = revised.replace(/"",""(?=\r\n|$)/, '"LONG",""');
const previousRows=evalj("data");
assert.throws(()=>evalj("replacePrograms(parseCSV(invalidOverrides))"),/characters|文字/);
assert.strictEqual(evalj("data"),previousRows);
assert(evalj("JSON.stringify(data)===JSON.stringify(parseCSV(csvText))"));
assert.equal(evalj('parseCSV(revised).length'),299);assert.equal(evalj('Object.keys(parseCSV(revised)[0]).length'),13);
const initialLaw=evalj("data.find(r=>r.organization.startsWith('法学部')).organization");
context.initialLaw=initialLaw;assert.equal(evalj("shortOrgFor(initialLaw,'ja')"),'法');assert.equal(evalj("shortOrgFor(initialLaw,'en')"),'Law');
evalj("setOrgShortIndex(buildOrgShortIndex(parseCSV(csvText)))");
assert.equal(evalj("shortOrgFor(initialLaw,'ja')"),'法'); // Legacy fallback.
evalj("globalThis.customRows=parseCSV(revised); customRows.forEach(r=>{if(r.organization===initialLaw){r.organization_short_ja='法律';r.organization_short_en='LGR'}});setOrgShortIndex(buildOrgShortIndex(customRows))");
assert.equal(evalj("shortOrgFor(initialLaw,'ja')"),'法律');assert.equal(evalj("shortOrgFor(initialLaw,'en')"),'LGR');
evalj("globalThis.sparse=customRows.map(r=>({...r}));sparse.filter(r=>r.organization===initialLaw).slice(1).forEach(r=>{r.organization_short_ja='';r.organization_short_en=''});setOrgShortIndex(buildOrgShortIndex(sparse))");
assert.equal(evalj("shortOrgFor(initialLaw,'ja')"),'法律');
assert.throws(()=>evalj("sparse.filter(r=>r.organization===initialLaw)[1].organization_short_ja='法';buildOrgShortIndex(sparse)"),/Conflicting|一致/);
assert.throws(()=>evalj("sparse[0].organization_short_en='LONG';buildOrgShortIndex(sparse)"),/characters|文字/);
evalj("replacePrograms(customRows);filters(true);render()");
nodes.query.value='LGR';evalj('render()');assert.equal(evalj("baseRows.every(r=>r.organization===initialLaw)"),true);assert(evalj('baseRows.length')>0);
console.log('11-column import, 13-column import, bilingual overrides, blank fallback, conflicts, length, abbreviation search verified');
assert.equal(nodes.clearSearch.hidden,false);
assert(nodes.searchline.className.includes('filter-active'));
assert.equal(nodes.filterSummaryLabel.textContent,'Filtered by search');
assert(nodes.filterSummary.className.includes('filter-active'));
nodes.clearSearch.onclick();
assert.equal(nodes.query.value,'');
assert.equal(nodes.clearSearch.hidden,true);
assert(!nodes.searchline.className.includes('filter-active'));
assert.equal(nodes.filterSummaryLabel.textContent,'');
assert.equal(evalj('baseRows.length'),82);
nodes.query.value='　';nodes.query.oninput();
assert.equal(nodes.clearSearch.hidden,false);assert.equal(nodes.filterSummaryLabel.textContent,'');
nodes.query.value='医学';nodes.query.oninput();evalj("setLanguage('ja')");
assert.equal(nodes.filterSummaryLabel.textContent,'検索語で絞り込み中');
nodes.clearSearch.onclick();
console.log('Active filter state, localization, and clearing verified');
console.log('Smoke tests passed (simulated DOM, not actual browser)');

// Verify event positions independently from the preserved geometry.
nodes.prefix.value='001';nodes.query.value='';evalj("switchMode('all')");
const single=evalj("layout.columns.find(c=>c.lanes===1).name");
const multiple=evalj("layout.columns.find(c=>c.lanes===2).name");
context.single=single;context.multiple=multiple;
for(const [w,ratio] of [[390,0],[592,0],[600,0],[601,0.0045],[692,0.05],[792,0.1],[892,0.15],[992,0.2],[1062,0.25],[1440,0.25],[2560,0.25]]){
 nodes.viewport.clientWidth=w;evalj("render();switchMode('org',{org:single})");
 const usable=Math.min(1080,w)-42, track=nodes.content.querySelector('.track');
 const trackWidth=parseFloat(track.style.width), event=track.querySelector('.event');
 const eventWidth=parseFloat(event.style.width), left=parseFloat(event.style.left);
 assert.equal(trackWidth,usable);
 assert(Math.abs(trackWidth-eventWidth-2*left)<1e-6);
 assert(Math.abs(left-2-usable*ratio)<1e-6);
 assert.equal(parseFloat(nodes.content.querySelector('.head').style.width),trackWidth);
 console.log('org: viewport='+w+' track='+trackWidth+' event='+eventWidth+' balanced side margins='+left);
}
evalj("switchMode('org',{org:multiple})");
const track=nodes.content.querySelector('.track'),laneWidth=evalj('layout.laneWidth');
assert(evalj('layout.columns[0].lanes')>1);
for(const event of track.querySelectorAll('.event')){
 const width=parseFloat(event.style.width),left=parseFloat(event.style.left);
 assert(width<=parseFloat(track.style.width)/2);
 assert.equal(width,laneWidth-4);
 assert(Math.abs(laneWidth-1038*0.4)<1e-6);
 assert([0,1].some(i=>Math.abs(left-2-1038*0.1-i*laneWidth)<1e-6));
}
evalj("switchMode('all')");
for(const e of nodes.content.querySelectorAll('.event'))assert.equal(parseFloat(e.style.width),evalj('layout.laneWidth')-4);
evalj("switchMode('hour',{hour:660})");
assert(nodes.content.className.includes('hourview'));
assert(!nodes.content.className.includes('orgview'));
assert(css.includes('margin-inline:auto;'));
for(const [lanes,limit] of [[0,undefined],[1,1080],[2,1080],[3,1080],[4,1920],[8,1920],[12,1920],[13,undefined]]){
 assert.equal(evalj("focusWidth('org',"+lanes+")"),limit);
}
assert.equal(evalj("focusWidth('hour',4)"),1280);
assert.equal(evalj("focusWidth('all',4)"),undefined);
for(const [w,n] of [[601,2],[825,2],[826,3],[1099,3],[1102,4],[1200,4],[1378,5],[1920,6],[2560,9],[3840,13]]){
 assert.equal(evalj('hourColumnCount('+w+')'),n);
 assert.equal(evalj('hourColumnCount('+w+',1)'),1);
 nodes.viewport.clientWidth=w;nodes.prefix.value='001';nodes.query.value='';
 evalj("switchMode('hour',{hour:660});render()");
 const col=()=>+nodes.content.querySelector('.hourcontent').style['--hour-columns'];
 assert.equal(col(),2);
 assert.equal(nodes.content.style['--focus-width'],'900px');
 evalj("switchMode('hour',{hour:600})");
 assert.equal(col(),Math.min(n,3));
 assert.equal(nodes.content.style['--focus-width'],'1080px');
 nodes.query.value='医学部';evalj('render()');
 assert.equal(nodes.content.style['--focus-width'],'1080px');
 nodes.prefix.value='002';nodes.query.value='';evalj("switchMode('hour',{hour:600});render()");
 assert.equal(col(),Math.min(n,4));
 assert.equal(nodes.content.style['--focus-width'],'1280px');
 assert(nodes.content.className.includes('centered'));
}
nodes.viewport.clientWidth=390;nodes.query.value='';evalj('render()');
assert.equal(nodes.content.querySelector('.hourcontent').style['--hour-columns'],undefined);
assert(/\.content\.hourview \.hourgrid\s*\{[^}]*justify-content:flex-start;/.test(css));
console.log('Shared hour width and unchanged mobile sizing rule verified.');

// Group headings are visible in every view, with a single group or all groups.
nodes.viewport.clientWidth=1440;nodes.query.value='';nodes.prefix.value='001';
for(const mode of ['all','org','hour']){
 evalj('switchMode("'+mode+'");render()');
 const headings=nodes.content.querySelectorAll('.group-title');
 assert.equal(headings.length,1);assert.equal(headings[0].textContent,'区分 001');
}
evalj("setLanguage('en')");
assert.equal(nodes.content.querySelector('.group-title').textContent,'Group 001');
nodes.prefix.value='';evalj("switchMode('all');render()");
assert.deepEqual(nodes.content.querySelectorAll('.group-title').map(x=>x.textContent),['Group 001','Group 002','Group 003','Group 004']);
for(const mode of ['all','hour','org']){
 nodes.prefix.value='004';evalj('switchMode("'+mode+'");render()');
 const allday=nodes.content.querySelector('.allday');
 assert(allday);assert.equal(allday.tagName,'section');assert.equal(allday.children[0].tagName,'h3');
 assert.equal(allday.querySelectorAll('.hourcard').length,evalj("baseRows.filter(r=>kind(r)==='allDay'&&(mode!=='org'||org(r)===selectedOrg)).length"));
 assert.equal(nodes.content.querySelector('.group-title').textContent,'Group 004');
 console.log(mode+' view: '+allday.querySelectorAll('.hourcard').length+' permanently visible all-day cards');
}
nodes.prefix.value='003';evalj("switchMode('all');render()");
const unknown=nodes.content.querySelector('.untimed');assert.equal(unknown.tagName,'details');
nodes.prefix.value='';evalj("switchMode('hour');render()");
assert.equal(nodes.content.querySelector('.allday').querySelectorAll('.hourcard').length,49);
assert.equal(nodes.content.querySelector('.allday').tagName,'section');
nodes.prefix.value='001';nodes.query.value='THIS_WILL_NOT_MATCH_A_PROGRAM_999';evalj('render()');
assert.equal(nodes.content.querySelector('.group-title').textContent,'Group 001');
assert(css.includes('.section-title.group-title{font-size:17px;'));
assert(css.includes('.section-title.group-title{font-size:15px;'));
console.log('Group headings, bilingual labels, and permanently expanded all-day programs verified.');

// Compact overview header, with organization selection still available in org mode.
nodes.prefix.value='001';nodes.query.value='';evalj("setLanguage('ja');switchMode('all');render()");
assert.equal(nodes.navigation.hidden,true);
assert.equal(nodes.navigation.children.length,0);
assert.equal(nodes.mapwrap.hidden,false);
assert.equal(nodes.count.textContent,'82 / 299件');
assert(!html.includes('id="mapCount"'));
assert(!html.includes('class="mapcaption"'));
assert(nodes.minimap.getAttribute('aria-valuetext').length>0);
assert(nodes.minimap.getAttribute('aria-label').includes('ドラッグ'));
evalj("switchMode('org')");
assert.equal(nodes.navigation.hidden,false);
assert(nodes.navigation.children.some(x=>x.textContent.includes('組織一覧')));
// Reserve classic scrollbar space even at mobile widths. Ignore up to 8px of overflow in org mode.
assert(css.includes('scrollbar-gutter:stable'));
assert(!css.includes('scrollbar-gutter:auto'));
for(const overflow of [0,1,2,8,9,200]){
  Object.defineProperty(nodes.viewport,'scrollWidth',{configurable:true,value:nodes.viewport.clientWidth+overflow});
  evalj('minimap.resetMap()');
  assert.equal(nodes.mapwrap.hidden,overflow<=8);
}
delete nodes.viewport.scrollWidth;
evalj("switchMode('hour',{hour:660})");
assert.equal(nodes.navigation.hidden,false);
assert(!nodes.navigation.children.some(x=>x.textContent.includes('組織一覧')));
evalj("switchMode('all')");
assert.equal(nodes.navigation.hidden,true);
assert.equal(nodes.navigation.children.length,0);
console.log('Compact overview header, accessible minimap, and navigation across view changes verified.');

// Hints only appear for directions with remaining scroll range.
nodes.viewport.scrollHeight=900;
nodes.prefix.value='001';nodes.query.value='';evalj("switchMode('all');render()");
assert(!nodes.hintRight.hidden && !nodes.hintDown.hidden);
nodes.viewport.scrollTop=200;
nodes.viewport.events.scroll();
assert(nodes.hintRight.hidden && nodes.hintDown.hidden);
evalj('render({preserve:true})');
assert(!nodes.hintRight.hidden && nodes.hintDown.hidden);
nodes.query.oninput();
assert(nodes.hintRight.hidden && nodes.hintDown.hidden);
delete nodes.viewport.scrollHeight;

// A 5-minute talk nested in a 15-minute slot only expands the first five minutes.
const denseAxis = evalj(`makeTimeAxis(600,780,2.5,[
  {start:'10:00',end:'10:15'}, {start:'10:00',end:'10:05'},
  {start:'10:15',end:'10:30'}, {start:'10:15',end:'10:30'},
  {start:'10:58',end:'11:03'}
],true)`);
const near=(x,y)=>assert(Math.abs(x-y)<1e-7);
near(denseAxis.position(605),65);
near(denseAxis.position(615),90);
near(denseAxis.position(630),155);
near(denseAxis.position(658),225);
near(denseAxis.position(663)-denseAxis.position(658),65);
near(denseAxis.bands[2].height,75);
for(let m=600;m<=780;m+=0.5)near(denseAxis.minuteAt(denseAxis.position(m)),m);

// Synthetic time axis: exact boundaries and crossing events.
evalj("globalThis.testAxis=makeTimeAxis(600,840,2.5,[{start:'10:15',end:'10:45'},{start:'13:00',end:'13:25'}],true)");
near(evalj('testAxis.height'),452.5);
assert.equal(evalj('testAxis.position(780)'),300);
assert.equal(evalj('testAxis.position(720)'),225);
assert.equal(evalj('testAxis.minuteAt(225)'),720);
for(let m=600;m<=840;m+=1){context.m=m;assert(Math.abs(evalj('testAxis.minuteAt(testAxis.position(m))')-m)<1e-7)}
assert.equal(evalj("makeTimeAxis(600,720,2.5,[{start:'10:45',end:'11:15'}],true).height"),300);
assert.equal(evalj("makeTimeAxis(600,840,2.5,[],false).height"),600);
// Check actual group data and rendered event/tick coordinates on mobile and desktop.
for(const w of [390,1440]){
 nodes.viewport.clientWidth=w;nodes.prefix.value='001';nodes.query.value='';evalj("switchMode('all');render()");
 assert(evalj('[...layout.axes.values()].every(a=>a.variable && !a.bands.some(b=>b.compressed))'));
 for(const e of nodes.content.querySelectorAll('.event')){
   assert(parseFloat(e.style.height)>=63-1e-7);
   assert(e.querySelector('.event-title').style.webkitLineClamp>=3);
 }
 const list=evalj('names.slice()');
 let compressed=0;
 for(const name of list){
  context.name=name;evalj("switchMode('org',{org:name})");
  if(!evalj('layout'))continue;
  for(const sheet of nodes.content.querySelectorAll('.sheet')){
   context.gg=sheet.dataset.group;
   const axis=evalj('layout.axes.get(gg)');
   const bands=axis.bands;
   compressed+=bands.filter(b=>b.compressed).length;
   assert.equal(parseFloat(sheet.querySelector('.rail').style.height),axis.height);
   const ticks=sheet.querySelectorAll('.tick');
   assert.equal(ticks.length,bands.length);
   for(let i=0;i<bands.length;i++){
    const b=bands[i];context.h=b.start;
    const occupied=evalj("data.some(r=>prefix(r)===gg&&org(r)===selectedOrg&&kind(r)==='timed'&&min(r.start)<h+60&&min(r.end)>h)");
    assert.equal(b.compressed,!occupied);
    assert(Math.abs(parseFloat(ticks[i].style.top)-axis.position(b.start))<1e-7);
    assert(Math.abs(parseFloat(ticks[i].style.height)-b.height)<1e-7);
    const base=60*evalj('layout.scale');
    assert(occupied ? b.height>=base-1e-7 : Math.abs(b.height-base/2)<1e-7);
   }
   for(const e of sheet.querySelectorAll('.event')){
    context.id=e.dataset.id;
    const start=evalj('min(data.find(r=>r.id===id).start)'),end=evalj('min(data.find(r=>r.id===id).end)');
    assert(Math.abs(parseFloat(e.style.top)-axis.position(start)-1)<1e-7);
    assert(Math.abs(parseFloat(e.style.height)-(axis.position(end)-axis.position(start)-2))<1e-7);
   }
  }
 }
 assert(compressed>0);console.log('viewport '+w+': '+compressed+' actual compressed empty hours across organizations verified');
}
// Search-hidden busy time must remain full height: geometry uses original data.
nodes.prefix.value='001';nodes.query.value='';evalj("switchMode('all');render()");
const orgWithTimed=evalj("layout.columns.find(c=>c.lanes>0).name");
context.name=orgWithTimed;evalj("switchMode('org',{org:name})");
assert(evalj("(()=>{const original=baseRows;const timed=original.filter(r=>org(r)===selectedOrg&&kind(r)==='timed');const busy=min(timed[0].start);const hour=Math.floor(busy/60)*60;const group=prefix(timed[0]);const geo=geometry(timed,content,viewport);return !geo.axes.get(group).bands.find(b=>b.start===hour).compressed})()"));
console.log('Time-axis compression and inverse mapping verified.');

// Remove all visible matching programs in a previously occupied hour, while
// retaining other hours of the same organization and the original stored data.
const testedHiddenHour=evalj(`(()=>{
 const saved=baseRows;
  for(const name of uniq(baseRows.map(org))){

   const timed=saved.filter(r=>org(r)===name&&kind(r)==='timed');
   for(const r of timed){
    const h=Math.floor(min(r.start)/60)*60,g=prefix(r);
    const hides=x=>org(x)===name&&prefix(x)===g&&kind(x)==='timed'&&min(x.start)<h+60&&min(x.end)>h;
    const remaining=timed.filter(x=>!hides(x));
    if(!remaining.some(x=>prefix(x)===g))continue;
    const filtered=saved.filter(x=>!hides(x));
    const geo=geometry(remaining,content,viewport,filtered,name),band=geo.axes.get(g).bands.find(b=>b.start===h);
    if(!band)continue;
    if(band.compressed)throw Error('Search-hidden hour was compressed');
    return true;
   }
  }
  return false;

})()`);
assert(testedHiddenHour);
console.log('Confirmed a search-hidden occupied hour retains full height.');

// Search-specific funnel badge appears only with a nonblank query.
nodes.prefix.value='001';nodes.query.value='';evalj("render();setLanguage('ja')");
assert.equal(nodes.filterSummary.hidden,true);
nodes.query.value='zoom';nodes.query.oninput();
assert.equal(nodes.filterSummary.hidden,false);
assert.equal(nodes.filterSummaryLabel.textContent,'検索語で絞り込み中');
evalj("setLanguage('en')");
assert.equal(nodes.filterSummaryLabel.textContent,'Filtered by search');
nodes.clearSearch.onclick();assert.equal(nodes.filterSummary.hidden,true);
nodes.query.value='　';nodes.query.oninput();assert.equal(nodes.filterSummary.hidden,true);
assert(html.includes('class="filter-glyph"'));
assert(!css.includes('#filterSummary.filter-active::before'));
console.log('Localized funnel badge, visibility, clear, and whitespace behavior verified.');

// College of Design belongs to Faculties, immediately before other organizations.
nodes.prefix.value='';nodes.query.value='';evalj("setLanguage('ja');switchMode('all');render()");
assert(evalj("isFaculty('College of Design')"));
assert.equal(evalj('new Set([...organizations.values()].filter(o=>o.category==="faculty")).size'),11);
assert(evalj("orgOrder('薬学部/Faculty of Pharmaceutical Sciences','College of Design')<0"));
assert(evalj("orgOrder('College of Design','附属図書館/Library')<0"));
nodes.orgMode.onclick();
nodes.navigation.querySelectorAll('.navall').at(-1).onclick();
assert(nodes.orgDialog.open);
const grids=nodes.orgChoices.querySelectorAll('.org-choice-grid');
assert(grids[0].children.some(b=>b.children[0].textContent==='College of Design'));
assert(!grids[1].children.some(b=>b.children[0].textContent==='College of Design'));
grids[0].children.find(b=>b.children[0].textContent==='College of Design').onclick();
assert(!nodes.orgDialog.open);
assert.equal(evalj('selectedOrg'),'College of Design');
assert.equal(evalj('mode'),'org');
console.log('College of Design classification, ordering and selection verified.');

// The label canvas remains independent from the separate grip rail.
// Width mappings and the pointer behavior are tested above.
nodes.prefix.value='001';nodes.query.value='';nodes.viewport.clientWidth=390;nodes.minimap.clientWidth=380;
evalj("switchMode('all');render()");
assert.equal(nodes.mapCanvas.height,38);
assert.equal(nodes.minimap.className.includes('no-scroll'),false);
assert.equal(nodes.mapThumb.className.includes('narrow-handle'),Number(nodes.minimap.dataset.thumbWidth)<38);
nodes.minimap.clientWidth=120;evalj('minimap.refreshMap(true)');
assert.equal(nodes.mapThumb.className.includes('narrow-handle'),true);
nodes.minimap.clientWidth=380;nodes.viewport.clientWidth=2560;evalj('render()');
assert.equal(nodes.mapThumb.className.includes('narrow-handle'),Number(nodes.minimap.dataset.thumbWidth)<38);
assert(html.includes('class="map-handle"'));
assert(css.includes('#minimap{height:46px;--map-label-height:38px;--map-handle-height:12px;background:transparent;'));
assert(css.includes('#mapCanvas{height:var(--map-label-height);border-radius:5px}'));
assert(css.includes('bottom:-10px;height:var(--map-handle-height);'));
assert(!css.includes('#minimap::after{'));
assert(css.includes('#mapThumb.narrow-handle .handle-arrow{display:none}'));
console.log('Protruding grip with no visible track, centered label canvas, and arrow styling verified.');

// Search can be collapsed only when no keyword filter is active.
nodes.query.value='';
nodes.searchToggle.setAttribute('aria-expanded','false');
nodes.searchToggle.onclick();
assert.equal(nodes.searchToggle.getAttribute('aria-expanded'),'true');
nodes.searchToggle.onclick();
assert.equal(nodes.searchToggle.getAttribute('aria-expanded'),'false');
nodes.query.value='zoom';
nodes.query.oninput();
nodes.searchToggle.onclick();
assert.equal(nodes.searchToggle.getAttribute('aria-expanded'),'true');
assert.equal(nodes.count.children[0].tagName,'strong');
assert.equal(nodes.moreLabel.getAttribute('aria-label'),evalj("t('moreOptions')"));

// Adjacent filter status and both clear actions.
nodes.prefix.value='001';nodes.query.value='zoom';evalj("setLanguage('ja');switchMode('all');render()");
assert(!nodes.filterSummary.hidden);
assert.equal(nodes.clearFilter.getAttribute('aria-label'),'検索による絞り込みを解除');
nodes.clearFilter.onclick();
assert.equal(nodes.query.value,'');assert(nodes.filterSummary.hidden);assert(nodes.clearSearch.hidden);
nodes.query.value='zoom';nodes.query.oninput();evalj("setLanguage('en')");
assert.equal(nodes.clearFilter.getAttribute('aria-label'),'Clear search filter');
nodes.clearFilter.onclick();
assert.equal(nodes.query.value,'');assert(nodes.filterSummary.hidden);
assert(css.includes('.status{margin-left:0;max-width:100%'));
assert(html.includes('id="filterSummaryLabel" role="status"></span><button type="button" id="clearFilter"'));
// Location label appears on longer timeline events, all hour cards, and details.
for(const e of nodes.content.querySelectorAll('.event')){
 context.id=e.dataset.id;
 const duration=evalj("(()=>{const r=data.find(r=>r.id===id);return min(r.end)-min(r.start)})()");
 const label=e.querySelector('.platform-label');
 assert.equal(!!label,duration>=35);
 if(label){
   assert.equal(label.querySelector('.platform-text').textContent,evalj("locLabel(data.find(r=>r.id===id).location)"));
   assert(label.className.includes(evalj("cls(data.find(r=>r.id===id).location)")));
 }
}
evalj("switchMode('hour',{hour:660})");
for(const c of nodes.content.querySelectorAll('.hourcard')){
 context.id=c.dataset.id;const label=c.querySelector('.platform-label');
 assert(label);assert.equal(label.querySelector('.platform-text').textContent,evalj("locLabel(data.find(r=>r.id===id).location)"));
}
const first=nodes.content.querySelector('.hourcard'); first.onclick();
assert(nodes.detailBody.querySelector('.platform-label'));
assert.equal(nodes.detailBody.querySelector('.platform-text').textContent,first.querySelector('.platform-text').textContent);
nodes.detail.close();
nodes.prefix.value='004';evalj('render()');
assert(nodes.content.querySelectorAll('.allday')[0].querySelectorAll('.platform-label').length===49);
assert(css.includes('.platform-label::before{content:"";display:block;flex:0 0 7px;width:7px;height:7px;background:currentColor}'));
console.log('Adjacent status, both clear controls, platform colors in timelines/hour cards/all-day/detail verified.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
