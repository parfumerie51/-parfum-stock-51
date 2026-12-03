let hasLocalData = localStorage.getItem('p51_items') !== null || localStorage.getItem('p51_history') !== null;
let items = JSON.parse(localStorage.getItem('p51_items') || 'null') || INITIAL_CATALOGUE.map(x=>({...x}));
let history = JSON.parse(localStorage.getItem('p51_history') || '[]');
let editingCode=null, movingCode=null, movingType='in', currentView='stock';
const $=id=>document.getElementById(id);
let cloudUser=null, cloudReady=false, cloudTimer=null, applyingCloud=false, cloudUnsubscribe=null, lastCloudJson='', cloudDirty=false, cloudSaveInFlight=false, localChangeVersion=0;
function persist(){
 localStorage.setItem('p51_items',JSON.stringify(items));
 localStorage.setItem('p51_history',JSON.stringify(history));
 hasLocalData = true;
 if(cloudUser && cloudReady && !applyingCloud){cloudDirty=true;localChangeVersion++;scheduleCloudSave();}
}
function cloudStatus(s){const el=$('cloudStatus');if(el)el.textContent=s}
function startCloudListener(user){
 if(cloudUnsubscribe){cloudUnsubscribe();cloudUnsubscribe=null}
 const ref=firebase.firestore().collection('users').doc(user.uid);
 cloudUnsubscribe=ref.onSnapshot({includeMetadataChanges:true},snap=>{
  if(!cloudReady || !snap.exists || snap.metadata.hasPendingWrites || cloudDirty)return;
  const cloud=snap.data()||{};
  if(!Array.isArray(cloud.items)||!Array.isArray(cloud.history))return;
  const incoming=JSON.stringify({items:cloud.items,history:cloud.history});
  if(incoming===lastCloudJson)return;
  applyingCloud=true;items=cloud.items;history=cloud.history;
  localStorage.setItem('p51_items',JSON.stringify(items));
  localStorage.setItem('p51_history',JSON.stringify(history));
  hasLocalData=true;lastCloudJson=incoming;applyingCloud=false;
  render();cloudStatus('✓ تحدّث المخزون من السحابة');
 },e=>{console.error(e);cloudStatus('انقطع الاتصال السحابي — البيانات المحلية محفوظة')});
}
function scheduleCloudSave(){
 clearTimeout(cloudTimer);
 cloudTimer=setTimeout(async()=>{
  if(!cloudUser||!cloudReady)return;
  if(cloudSaveInFlight){scheduleCloudSave();return}
  cloudSaveInFlight=true;
  const saveVersion=localChangeVersion;
  const payload={items:JSON.parse(JSON.stringify(items)),history:JSON.parse(JSON.stringify(history))};
  try{
   await firebase.firestore().collection('users').doc(cloudUser.uid).set({
    ...payload,updatedAt:firebase.firestore.FieldValue.serverTimestamp()
   });
   lastCloudJson=JSON.stringify(payload);
   if(localChangeVersion===saveVersion)cloudDirty=false;
   cloudStatus('✓ المزامنة مفعلة — '+(cloudUser.email||''));
  }catch(e){console.error(e);cloudStatus('تعذر الحفظ السحابي — البيانات المحلية محفوظة')}
  finally{
   cloudSaveInFlight=false;
   if(cloudDirty)scheduleCloudSave();
  }
 },900);
}
async function startGoogleLogin(){
 try{
  const provider=new firebase.auth.GoogleAuthProvider();
  await firebase.auth().signInWithPopup(provider);
 }catch(e){console.error(e);toast('تعذر تسجيل الدخول: '+(e.code||e.message))}
}
async function handleCloudLogin(user){
 cloudUser=user;cloudReady=false;cloudDirty=false;localChangeVersion=0;
 $('loginBtn').textContent='تسجيل الخروج';
 cloudStatus('جاري فحص المخزون السحابي...');
 try{
  const ref=firebase.firestore().collection('users').doc(user.uid);
  const snap=await ref.get();
  const localHas=hasLocalData;
  if(!snap.exists){
   if(localHas){
    const choice=confirm('أول ربط بهذا الحساب. اضغط موافق لرفع مخزون هذا الهاتف إلى السحابة، أو إلغاء لترك البيانات محلياً دون رفع.');
    if(choice){
     await ref.set({items,history,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
     cloudReady=true;lastCloudJson=JSON.stringify({items,history});startCloudListener(user);cloudStatus('✓ تم رفع المخزون إلى السحابة');
    }else{
     cloudStatus('مسجل الدخول — المزامنة متوقفة حتى تختار رفع البيانات');
     toast('بياناتك المحلية باقية كما هي. سجل الخروج ثم ادخل لاختيار الرفع لاحقاً.');
    }
   }else{
    await ref.set({items,history,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    cloudReady=true;lastCloudJson=JSON.stringify({items,history});startCloudListener(user);cloudStatus('✓ المزامنة مفعلة');
   }
  }else{
   const cloud=snap.data()||{};
   const cloudItems=Array.isArray(cloud.items)?cloud.items:[];
   const cloudHistory=Array.isArray(cloud.history)?cloud.history:[];
   const cloudHas=cloudItems.length>0||cloudHistory.length>0;
   if(localHas&&cloudHas){
    const upload=confirm('لقينا بيانات فالهاتف وبيانات فالسحابة. موافق = رفع بيانات الهاتف وتعويض السحابة. إلغاء = استرجاع بيانات السحابة وتعويض بيانات الهاتف. دير نسخة احتياطية قبل الاختيار.');
    if(upload){
     await ref.set({items,history,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
     cloudReady=true;lastCloudJson=JSON.stringify({items,history});startCloudListener(user);cloudStatus('✓ تم رفع بيانات الهاتف للسحابة');
    }else{
     applyingCloud=true;items=cloudItems;history=cloudHistory;persist();applyingCloud=false;
     cloudReady=true;lastCloudJson=JSON.stringify({items,history});startCloudListener(user);render();cloudStatus('✓ تم استرجاع المخزون من السحابة');
    }
   }else if(cloudHas){
    applyingCloud=true;items=cloudItems;history=cloudHistory;persist();applyingCloud=false;
    cloudReady=true;lastCloudJson=JSON.stringify({items,history});startCloudListener(user);render();cloudStatus('✓ تم استرجاع المخزون من السحابة');
   }else{
    await ref.set({items,history,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    cloudReady=true;lastCloudJson=JSON.stringify({items,history});startCloudListener(user);cloudStatus('✓ المزامنة مفعلة');
   }
  }
 }catch(e){applyingCloud=false;console.error(e);cloudStatus('فشل الاتصال — البيانات المحلية محفوظة');toast('راجع إعدادات Firestore وقواعد الأمان')}
}
function initCloudSync(){
 if(!window.firebase||!window.P51_FIREBASE_CONFIG){cloudStatus('إعداد Firebase غير موجود');return}
 try{
  if(!firebase.apps.length)firebase.initializeApp(window.P51_FIREBASE_CONFIG);
  $('loginBtn').addEventListener('click',async()=>{
   if(firebase.auth().currentUser){
    cloudReady=false;if(cloudUnsubscribe){cloudUnsubscribe();cloudUnsubscribe=null}await firebase.auth().signOut();cloudUser=null;
    $('loginBtn').textContent='تسجيل الدخول بـ Google';cloudStatus('تم تسجيل الخروج — البيانات المحلية محفوظة');
   }else startGoogleLogin();
  });
  firebase.auth().onAuthStateChanged(user=>{
   if(user)handleCloudLogin(user);
   else{if(cloudUnsubscribe){cloudUnsubscribe();cloudUnsubscribe=null}cloudUser=null;cloudReady=false;$('loginBtn').textContent='تسجيل الدخول بـ Google';cloudStatus('المزامنة غير مفعلة — البيانات محلية')}
  });
 }catch(e){console.error(e);cloudStatus('خطأ في إعداد Firebase')}
}
function toast(s){$('toast').textContent=s;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',2200)}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function unitOf(x){return x.unit||'ml'}
function low(x){return x.threshold!==null&&x.threshold!==''&&Number(x.quantity)<=Number(x.threshold)}
function render(){
 $('total').textContent=items.length;$('stock').textContent=items.reduce((a,x)=>a+(unitOf(x)==='ml'?Number(x.quantity||0):unitOf(x)==='L'?Number(x.quantity||0)*1000:0),0).toLocaleString('fr-FR')+' ml';$('lowCount').textContent=items.filter(low).length;
 let q=$('search').value.trim().toLowerCase(),cat=$('category').value,sort=$('sort').value;
 let arr=items.filter(x=>(cat==='الكل'||x.category===cat)&&(!q||x.code.toLowerCase().includes(q)||x.name.toLowerCase().includes(q)));
 arr.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='quantity'?b.quantity-a.quantity:a.code.localeCompare(b.code));
 $('items').innerHTML=arr.map(card).join('')||'<div class="empty">ما لقيت حتى مرجع</div>';
 $('history').innerHTML=history.slice().reverse().map(h=>`<div class="item"><div><h3>${esc(h.name)} <span class="meta">(${esc(h.code)})</span></h3><div class="meta">${esc(h.date)} — ${h.type==='in'?'دخول مخزون':'خروج مخزون'} ${h.note?' — '+esc(h.note):''}</div></div><div class="qty">${h.type==='in'?'+':'−'}${h.amount} ${esc(h.unit||'ml')}</div></div>`).join('')||'<div class="empty">مازال ما تسجلات حتى عملية</div>';
 $('alerts').innerHTML=items.filter(low).map(card).join('')||'<div class="empty">ما كاين حتى تنبيه حالياً</div>';
}
function card(x){return `<article class="item"><div><h3>${esc(x.name)}</h3><div class="meta">${esc(x.code)} · ${esc(x.category)}${x.threshold!==null&&x.threshold!==''?' · حد التنبيه '+x.threshold+' '+esc(unitOf(x)):''}</div><div class="actions"><button class="btn" onclick="move('${x.code}','in')">＋ دخول</button><button class="btn" onclick="move('${x.code}','out')">− خروج</button><button class="btn" onclick="edit('${x.code}')">تعديل</button><button class="btn" onclick="removeItem('${x.code}')">حذف</button></div></div><div class="qty ${low(x)?'low':''}">${Number(x.quantity||0).toLocaleString('fr-FR')}<small class="meta"> ${esc(unitOf(x))}</small></div></article>`}
function edit(code){let x=items.find(i=>i.code===code);editingCode=code||null;$('dialogTitle').textContent=x?'تعديل المرجع':'إضافة مرجع جديد';$('fCode').value=x?.code||'';$('fCode').disabled=!!x;$('fName').value=x?.name||'';$('fCategory').value=x?.category||'Homme';$('fQty').value=x?.quantity??0;$('fThreshold').value=x?.threshold??'';$('fUnit').value=x?.unit||'ml';$('unitField').hidden=$('fCategory').value!=='Matières premières';$('fCategory').onchange=()=>{$('unitField').hidden=$('fCategory').value!=='Matières premières';if($('unitField').hidden)$('fUnit').value='ml'};$('editDialog').showModal()}
function saveItem(){let code=$('fCode').value.trim().toUpperCase(),name=$('fName').value.trim(),category=$('fCategory').value,unit=category==='Matières premières'?$('fUnit').value:'ml',quantity=Number($('fQty').value),threshold=$('fThreshold').value===''?null:Number($('fThreshold').value);if(!code||!name||!Number.isFinite(quantity)||quantity<0){toast('راجع المعلومات المدخلة');return}if(!editingCode&&items.some(x=>x.code===code)){toast('هاد الكود موجود من قبل');return}if(editingCode){let x=items.find(i=>i.code===editingCode);Object.assign(x,{name,category,quantity,threshold,unit})}else items.push({code,name,category,quantity,threshold,unit});persist();$('editDialog').close();render();toast('تسجل المرجع')}
function removeItem(code){let x=items.find(i=>i.code===code);if(!confirm('واش متأكد بغيتي تحذف '+x.name+'؟'))return;items=items.filter(i=>i.code!==code);persist();render();toast('تم حذف المرجع')}
function move(code,type){movingCode=code;movingType=type;let x=items.find(i=>i.code===code);$('moveTitle').textContent=(type==='in'?'دخول مخزون: ':'خروج مخزون: ')+x.name;$('moveQty').value='';$('moveNote').value='';$('moveQtyLabel').textContent='الكمية ('+unitOf(x)+')';$('moveDialog').showModal()}
function confirmMove(){let amount=Number($('moveQty').value),x=items.find(i=>i.code===movingCode);if(!amount||amount<=0){toast('دخل كمية صحيحة');return}if(movingType==='out'&&amount>Number(x.quantity)){toast('الكمية غير كافية فالمخزون');return}x.quantity=Number((Number(x.quantity)+(movingType==='in'?amount:-amount)).toFixed(2));history.push({code:x.code,name:x.name,type:movingType,amount,unit:unitOf(x),date:new Date().toLocaleString('fr-MA'),note:$('moveNote').value.trim()});persist();$('moveDialog').close();render();toast('تسجلات العملية بنجاح')}
function switchView(v){currentView=v;document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$('stockView').hidden=v!=='stock';$('historyView').hidden=v!=='history';$('alertsView').hidden=v!=='alerts';render()}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
$('search').addEventListener('input',render);$('category').addEventListener('change',render);$('sort').addEventListener('change',render);
$('addBtn').addEventListener('click',()=>edit(null));$('saveItem').addEventListener('click',saveItem);$('confirmMove').addEventListener('click',confirmMove);
function exportBackup(){
 const backup={items,history,exported:new Date().toISOString(),app:'Parfum Stock - Parfumerie 51'};
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='Parfumerie51-backup.json';document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);
 toast('وجدنا النسخة الاحتياطية، قلب عليها فالتنزيلات');
}
function importBackup(file){
 if(!file)return;
 const r=new FileReader();
 r.onload=()=>{try{
  const d=JSON.parse(r.result);
  if(!Array.isArray(d.items)||!Array.isArray(d.history))throw new Error('invalid backup');
  if(!confirm('استرجاع النسخة غادي يعوض البيانات الحالية. واش متأكد؟'))return;
  items=d.items;history=d.history;persist();render();toast('ترجعات النسخة بنجاح');
 }catch(e){toast('ملف النسخة غير صالح')}};
 r.readAsText(file);
}
$('exportBtn').addEventListener('click',exportBackup);
$('importBtn').addEventListener('click',()=>$('backupFile').click());
$('backupFile').addEventListener('change',e=>{importBackup(e.target.files[0]);e.target.value=''});
// Keep the old header shortcut available for compatibility.
document.querySelector('.brand').addEventListener('click',e=>{if(e.target.closest('#loginBtn'))return;let choice=prompt('1 = تصدير نسخة احتياطية\n2 = استرجاع نسخة احتياطية');if(choice==='1')exportBackup();else if(choice==='2')$('backupFile').click()});
render();
initCloudSync();
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
