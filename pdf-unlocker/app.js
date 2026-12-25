const $ = id => document.getElementById(id);
const files = $('files'), choose = $('choose'), drop = $('drop');
const convert = $('convert'), clear = $('clear'), consent = $('consent');
const password = $('password'), list = $('list'), status = $('status');
let entries = [], processing = false;
const sizeText = n => n < 1024*1024 ? Math.max(1,Math.round(n/1024))+' KB' : (n/1024/1024).toFixed(1)+' MB';
function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function release(entry) { if(entry.url) URL.revokeObjectURL(entry.url); }
function update() {
  $('result-panel').hidden = entries.length === 0 && !status.textContent;
  $('count').textContent = entries.length+' 件';
  convert.disabled = processing || !consent.checked || !entries.some(x => x.state === 'ready' || x.state === 'error');
  clear.disabled = processing || !entries.length;
  choose.disabled = processing;
  files.disabled = processing;
  password.disabled = processing;
  consent.disabled = processing;
  list.replaceChildren();
  for (const x of entries) {
    const row = element('div','','file-row');
    const detail = element('div');
    detail.append(element('div',x.file.name,'file-name'), element('div',sizeText(x.file.size),'file-meta'), element('div',x.message,'file-state '+x.state));
    const actions = element('div','','file-actions');
    if (x.url) {
      const a = element('a','ダウンロード','download');
      a.href = x.url;
      a.download = x.file.name.replace(/\.pdf$/i,'')+'_unlocked.pdf';
      actions.append(a);
    }
    const remove = element('button','削除','secondary remove');
    remove.type='button'; remove.disabled=processing;
    remove.addEventListener('click',()=>{release(x);entries=entries.filter(e=>e!==x);status.textContent='';update();});
    actions.append(remove); row.append(detail,actions);list.append(row);
  }
}
function add(selected) {
  if(processing)return;
  let invalid=0;
  for (const file of selected) {
    if (!/\.pdf$/i.test(file.name) && file.type!=='application/pdf') {invalid++;continue;}
    if (!entries.some(e=>e.file.name===file.name && e.file.size===file.size && e.file.lastModified===file.lastModified))
      entries.push({file,state:'ready',message:'変換待ち'});
  }
  status.textContent=invalid?invalid+' 件のPDF以外のファイルを除外しました。':'';
  files.value=''; update();
}
choose.addEventListener('click',()=>files.click());
files.addEventListener('change',()=>add(files.files));
for (const event of ['dragenter','dragover','dragleave','drop']) drop.addEventListener(event,e=>{e.preventDefault();e.stopPropagation();});
drop.addEventListener('dragover',()=>{if(!processing)drop.classList.add('drag');});
drop.addEventListener('dragleave',()=>drop.classList.remove('drag'));
drop.addEventListener('drop',e=>{drop.classList.remove('drag');add(e.dataTransfer.files);});
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>e.preventDefault());
consent.addEventListener('change',update);
$('show-password').addEventListener('click',()=>{password.type=password.type==='password'?'text':'password';$('show-password').textContent=password.type==='password'?'表示':'非表示';});
clear.addEventListener('click',()=>{entries.forEach(release);entries=[];status.textContent='';password.value='';consent.checked=false;update();});
window.addEventListener('pagehide',()=>entries.forEach(release));

// Process sequentially to limit memory usage. A fresh worker isolates each file.
async function processFile(file, pass) {
  const buffer = await file.arrayBuffer();
  return new Promise((resolve,reject)=>{
    const worker = new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    const finish = ()=>worker.terminate();
    worker.onmessage = e=>{finish();resolve(e.data);};
    worker.onerror=()=>{finish();reject(new Error('処理エンジンの読込に失敗しました。HTTP(S)で開いてください。'));};
    worker.onmessageerror=()=>{finish();reject(new Error('処理結果を受信できません。'));};
    worker.postMessage({buffer,password:pass},[buffer]);
  });
}
convert.addEventListener('click',async()=>{
  if(processing || !consent.checked)return;
  processing=true;
  const pass=password.value;
  let successful=0, failed=0, plain=0;
  const pending=entries.filter(x=>x.state==='ready'||x.state==='error');
  update();
  try {
    for(const x of pending) {
      x.state='busy';x.message='処理中…';update();
      try{
        const result=await processFile(x.file,pass);
        if(result.kind==='error')throw new Error(result.message);
        if(result.kind==='plain'){
          x.state='ok';x.message='暗号化なし（解除対象外） · '+result.pages+' ページ';plain++;
        }else{
          x.url=URL.createObjectURL(new Blob([result.buffer],{type:'application/pdf'}));
          x.state='ok';x.message='暗号化解除を確認 · '+result.pages+' ページ'+(result.warnings?' · PDF構造に関する警告あり':'');successful++;
        }
      }catch(error){x.state='error';x.message=error.message||'処理に失敗しました。';failed++;}
      update();
    }
    status.textContent='解除成功 '+successful+' 件 / 対象外 '+plain+' 件 / エラー '+failed+' 件';
  }finally{processing=false;password.value='';update();}
});
update();
