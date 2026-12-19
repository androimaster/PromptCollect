import { bindPicture } from './image-viewer.js';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';
import { config } from './config.js';
import { GalleryPager, cursorFilter, validPrompt } from './gallery.js';
const db=createClient(config.url,config.publishableKey,{auth:{flowType:'pkce',storageKey:'prompt-collect-auth'}});
const $=s=>document.querySelector(s);
let user=null,filter='전체',mine=false,query='',ascending=false,editing=null,file=null,previewUrl=null,saving=false,visible=0;
const allowed=new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif']);
function notify(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('#toast').classList.remove('show'),5000)}
function errorText(error){console.error(error);return error?.message||'잠시 후 다시 시도해주세요.'}
function needLogin(){if(user)return false;notify('Google 로그인 후 이용할 수 있습니다.');return true}
function imageUrl(path){return db.storage.from(config.bucket).getPublicUrl(path).data.publicUrl}
const pager=new GalleryPager(async(cursor,take)=>{
 let req=db.from('prompts').select('id,user_id,title,image_path,kind,created_at,link_url').order('created_at',{ascending}).order('id',{ascending}).limit(take);
 if(filter!=='전체')req=req.eq('kind',filter);
 if(mine)req=req.eq('user_id',user?.id||'00000000-0000-0000-0000-000000000000');
 if(query)req=req.ilike('title','%'+query.replace(/[\\%_]/g,'\\$&')+'%');
 if(cursor)req=req.or(cursorFilter(cursor,ascending));
 const {data,error}=await req;
 if(error)throw error;
 if(!data.length)return data;
 const counts=await getEngagement(data.map(item=>item.id));
 return data.map(item=>({...item,...counts.get(item.id)}));
},rows=>{for(const row of rows)appendCard(row);visible+=rows.length;},(state,error)=>{
 $('#cards').setAttribute('aria-busy',String(state==='loading'));
 $('#load-status').textContent=state==='loading'?'영감을 불러오는 중…':state==='error'?'목록을 불러오지 못했습니다. 다시 시도해주세요.':state==='done'?(visible?'모든 프롬프트를 확인했습니다.':'아직 프롬프트가 없습니다.'):`${visible}개의 프롬프트`;
 $('#load-more').hidden=state==='loading'||state==='done';$('#load-more').textContent=state==='error'?'다시 시도':'더 불러오기';
 if(error)console.error(error);
 if(state==='ready')requestAnimationFrame(()=>{if($('#sentinel').getBoundingClientRect().top<innerHeight+300)pager.load()});
},config.pageSize);
async function getEngagement(ids){
 const {data,error}=await db.rpc('get_prompt_engagement',{p_ids:ids});
 if(error)throw error;
 return new Map(data.map(row=>[row.prompt_id,row]));
}
function renderEngagement(card,item){
 const copies=Number(item.copy_count||0),likes=Number(item.like_count||0);
 card.querySelector('.copy-count').textContent=`복사 ${copies.toLocaleString('ko-KR')}회`;
 const like=card.querySelector('.like');
 const liked=!!user&&!!item.liked;
 like.querySelector('.like-value').textContent=likes.toLocaleString('ko-KR');
 like.setAttribute('aria-pressed',String(liked));
 like.setAttribute('aria-label',`좋아요 ${likes.toLocaleString('ko-KR')}개 · ${liked?'취소하기':'누르기'}`);
 like.title=liked?'좋아요 취소':'좋아요';
}
async function refreshEngagement(promptId){
 const accountId=user?.id;
 const counts=await getEngagement([promptId]);
 if(accountId!==user?.id)return;
 const updated=counts.get(promptId);
 if(!updated)return;
 for(const card of $('#cards').children){
  if(card.dataset.promptId!==promptId)continue;
  Object.assign(card.promptItem,updated);
  renderEngagement(card,card.promptItem);
 }
}
async function toggleLike(item,card){
 if(needLogin())return;
 const button=card.querySelector('.like');
 if(button.disabled)return;
 button.disabled=true;
 const owner=user.id,desired=!item.liked;
 try{
  const {error}=desired
   ? await db.from('prompt_likes').insert({prompt_id:item.id})
   : await db.from('prompt_likes').delete().eq('prompt_id',item.id).eq('user_id',owner);
  if(error&&!(desired&&error.code==='23505'))throw error;
  await refreshEngagement(item.id);
 }catch(error){notify('좋아요 정보를 갱신하지 못했습니다. 다시 시도해주세요.');console.error(error)}
 finally{button.disabled=false;}
}
function reload(){visible=0;$('#cards').replaceChildren();return pager.reset()}
function appendCard(item){const card=document.createElement('article');card.className='card';card.dataset.promptId=item.id;card.promptItem=item;card.innerHTML='<div class="picture"><img loading="lazy"><span class="tag"></span></div><div class="cardbody"><h3></h3><div class="meta"><span></span><span></span></div><div class="engagement"><span class="copy-count"></span><button class="like" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v10H3V10h4Zm0 0 5-7c2 0 3 2 2 4l-1 3h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 1H7"/></svg><span class="like-value"></span></button></div><div class="cardbottom"><button class="copy"></button></div></div>';
 const img=card.querySelector('img');img.src=imageUrl(item.image_path);img.alt=item.title;img.onerror=()=>{img.hidden=true;card.querySelector('.picture').classList.add('missing-image')};
 bindPicture(card.querySelector('.picture'),{image:imageUrl(item.image_path),title:item.title,link:item.link_url});
 card.querySelector('.tag').textContent=item.kind==='동영상'?'▶ VIDEO PROMPT':'IMAGE PROMPT';card.querySelector('h3').textContent=item.title;
 card.querySelector('.meta span').textContent=new Date(item.created_at).toLocaleDateString('ko-KR');card.querySelector('.meta span:last-child').textContent=item.kind;
 renderEngagement(card,item);
 card.querySelector('.like').onclick=()=>toggleLike(item,card);
 const copy=card.querySelector('.copy');copy.textContent=user?'▣ 프롬프트 복사':'♙ 로그인 후 복사';copy.onclick=()=>copyPrompt(item,copy);
 if(user?.id===item.user_id){const button=document.createElement('button');button.className='edit';button.textContent='수정';button.onclick=()=>openForm(item);card.querySelector('.cardbottom').append(button)}$('#cards').append(card);
}
$('#load-more').onclick=()=>pager.load();new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))pager.load()},{rootMargin:'300px'}).observe($('#sentinel'));
async function body(id){const {data,error}=await db.from('prompt_bodies').select('body').eq('prompt_id',id).single();if(error)throw error;return data.body}
// A UUID is reused for audit retries: duplicate requests never create duplicate history rows.
const pendingKey='frame-copy-events';let pending=[];try{pending=JSON.parse(sessionStorage.getItem(pendingKey)||'[]')}catch{pending=[]}if(!Array.isArray(pending))pending=[];
function persistPending(){try{sessionStorage.setItem(pendingKey,JSON.stringify(pending))}catch{notify('이력 재시도 정보는 이 탭을 닫기 전까지 유지됩니다.')}}
const retryBox=document.createElement('div');retryBox.className='audit-pending';retryBox.hidden=true;retryBox.innerHTML='<span>복사는 완료됐지만 저장 대기 중인 이력이 있습니다.</span><button>이력 저장 재시도</button>';document.body.append(retryBox);
function showPending(){retryBox.hidden=!user||!pending.some(e=>e.userId===user.id)}
async function saveCopy(event){const {error}=await db.from('copy_history').insert({id:event.id,prompt_id:event.promptId});if(error&&error.code!=='23505')throw error;pending=pending.filter(e=>e.id!==event.id);persistPending();showPending();
 try{await refreshEngagement(event.promptId)}catch(error){console.error('카운트 갱신 실패',error);notify('복사 이력을 저장했습니다. 새로고침하면 카운트가 갱신됩니다.')}
}
let retrying=false;async function retryPending(){if(!user||retrying)return;retrying=true;try{for(const event of [...pending].filter(e=>e.userId===user.id))await saveCopy(event);showPending()}catch(error){console.error(error);showPending()}finally{retrying=false}}retryBox.querySelector('button').onclick=retryPending;window.addEventListener('online',retryPending);
async function copyPrompt(item,button){if(needLogin())return;const owner=user.id;button.disabled=true;try{
 // ClipboardItem keeps the write tied to the click even while the protected body is fetched.
 if(navigator.clipboard?.write&&window.ClipboardItem){const text=body(item.id).then(value=>new Blob([value],{type:'text/plain'}));await navigator.clipboard.write([new ClipboardItem({'text/plain':text})]);}
 else {const text=await body(item.id);await navigator.clipboard.writeText(text)}
 const event={id:crypto.randomUUID(),promptId:item.id,userId:owner};pending.push(event);persistPending();showPending();
 try{if(user?.id!==owner)throw new Error('로그인 사용자가 변경되었습니다.');await saveCopy(event);notify('프롬프트를 복사하고 이력을 저장했습니다.')}catch(error){console.error(error);notify('복사 완료 · 이력 저장에 실패했습니다. 하단에서 재시도해주세요.');showPending()}
 }catch(error){notify('복사하지 못했습니다. 로그인 및 클립보드 권한을 확인해주세요.');console.error(error)}finally{button.disabled=false}}
const googleMark=$('#login .google-mark').outerHTML;
function renderLoginButton(busy=false){
 const button=$('#login');button.replaceChildren();
 if(user){const initial=document.createElement('span');initial.className='account-initial';initial.textContent=(user.email||'G')[0].toUpperCase();initial.setAttribute('aria-hidden','true');button.append(initial)}
 else button.insertAdjacentHTML('beforeend',googleMark);
 const label=document.createElement('span');label.className='login-label';label.textContent=busy?(user?'로그아웃 중…':'Google로 연결 중…'):(user?'로그아웃':'Google로 로그인');button.append(label);
 button.disabled=busy;button.classList.toggle('is-loading',busy);button.classList.toggle('is-signed-in',!!user);button.setAttribute('aria-busy',String(busy));button.title=user?.email||'Google 계정으로 로그인';
}
function authError(message){$('#auth-notice').textContent=message;$('#auth-notice').hidden=false;notify(message)}
$('#login').onclick=async()=>{
 renderLoginButton(true);$('#auth-notice').hidden=true;
 try{
  if(user){const {error}=await db.auth.signOut();if(error)throw error;return}
  const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:new URL('./',location.href).href}});if(error)throw error;
 }catch(error){authError('로그인 연결에 실패했습니다. '+errorText(error))}
 finally{renderLoginButton(false)}
};
const callbackParams=new URLSearchParams(location.hash.slice(1));
const callbackQuery=new URLSearchParams(location.search);
const callbackError=callbackParams.get('error_description')||callbackQuery.get('error_description');
if(callbackError){authError('Google 로그인을 완료하지 못했습니다. '+callbackError);window.history.replaceState(null,'',location.pathname)}
db.auth.getSession().then(({error})=>{if(error)authError('로그인 세션을 확인하지 못했습니다. 다시 로그인해주세요.');});
async function applyUser(next){user=next?.app_metadata?.provider==='google'?next:null;if(!user){mine=false;$('#modal').close();$('#logs').close();}renderLoginButton();$('#mine').textContent=mine?'전체 둘러보기':'내 컬렉션';await reload();showPending();retryPending()}
db.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>applyUser(session?.user),0)});
$('#mine').onclick=()=>{if(needLogin())return;mine=!mine;$('#mine').textContent=mine?'전체 둘러보기':'내 컬렉션';reload()};document.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{filter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b===button));reload()});let debounce;$('#search').oninput=()=>{clearTimeout(debounce);debounce=setTimeout(()=>{query=$('#search').value.trim();reload()},300)};$('#sort').innerHTML='<option value="new">최신순</option><option value="old">오래된순</option>';$('#sort').onchange=()=>{ascending=$('#sort').value==='old';reload()};
function resetFile(){file=null;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('#preview').hidden=true;$('#filelabel').hidden=false}
async function openForm(item=null){if(needLogin())return;editing=item;resetFile();$('#form').reset();$('#error').textContent='';$('.modalhead h2').textContent=item?'프롬프트 수정':'새로운 영감 등록';$('.submit').textContent=item?'수정 내용 저장 ↗':'등록하기 ↗';
 if(item){try{const text=await body(item.id);if(user?.id!==item.user_id)return;$('#title').value=item.title;$('#link').value=item.link_url||'';$('#prompt').value=text;$('#kind').value=item.kind;$('#preview').src=imageUrl(item.image_path);$('#preview').hidden=false;$('#filelabel').hidden=true}catch(error){notify('수정 내용을 불러오지 못했습니다.');return}}count();$('#modal').showModal()}
$('#register').onclick=()=>openForm();document.querySelectorAll('.close').forEach(b=>b.onclick=()=>{if(!saving)b.closest('dialog').close()});$('#modal').addEventListener('cancel',e=>{if(saving)e.preventDefault()});$('#modal').addEventListener('close',resetFile);
function attach(f){if(!f)return;if(!allowed.has(f.type)){$('#error').textContent='JPG, PNG, WebP, GIF, AVIF 이미지만 첨부할 수 있습니다.';return}if(f.size>10485760){$('#error').textContent='10MB 이하의 이미지를 선택해주세요.';return}resetFile();file=f;previewUrl=URL.createObjectURL(f);$('#preview').src=previewUrl;$('#preview').hidden=false;$('#filelabel').hidden=true;$('#error').textContent=''}$('#file').onchange=e=>attach(e.target.files[0]);['dragover','dragleave','drop'].forEach(type=>$('#drop').addEventListener(type,e=>{e.preventDefault();$('#drop').classList.toggle('over',type==='dragover');if(type==='drop')attach(e.dataTransfer.files[0])}));function count(){$('#count').textContent=Array.from($('#prompt').value.trim()).length+'자 · 최소 5자'}$('#prompt').oninput=count;
$('#form').onsubmit=async e=>{e.preventDefault();if(saving||needLogin())return;const title=$('#title').value.trim(),prompt=$('#prompt').value.trim();if(!title||!validPrompt(prompt)||(!file&&!editing)){$('#error').textContent='제목, 이미지, 앞뒤 공백 제거 후 5자 이상의 프롬프트를 입력해주세요.';return}saving=true;$('.submit').disabled=true;$('#error').textContent='';let uploaded=null;
 try{let path=editing?.image_path;if(file){const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'}[file.type];path=`${user.id}/${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from(config.bucket).upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;uploaded=path}
 const {error}=await db.rpc('save_prompt',{p_id:editing?.id||null,p_title:title,p_image_path:path,p_kind:$('#kind').value,p_body:prompt,p_link_url:$('#link').value.trim()||null});if(error)throw error;
 // Retain replaced media: avoids deleting an image still referenced after a concurrent edit.
 $('#modal').close();notify(editing?'수정 내용을 저장했습니다.':'새로운 프롬프트를 등록했습니다.');await reload();
 }catch(error){$('#error').textContent='저장하지 못했습니다. '+errorText(error);if(uploaded){/* Keep uncertain uploads: a response can be lost after the DB commit. */}}
 finally{saving=false;$('.submit').disabled=false}};
$('#history').onclick=async()=>{if(needLogin())return;const owner=user.id;$('#logs').showModal();const area=$('#logcontent');area.textContent='최근 활동을 불러오는 중…';const [copies,changes]=await Promise.all([db.from('copy_history').select('id,gmail,prompt_id,prompt_title,copied_at').order('copied_at',{ascending:false}).limit(50),db.from('prompt_history').select('id,gmail,prompt_id,prompt_title,action,occurred_at').order('occurred_at',{ascending:false}).limit(50)]);if(user?.id!==owner)return;if(copies.error||changes.error){area.textContent='기록을 불러오지 못했습니다. 다시 열어주세요.';return}const records=[...copies.data.map(x=>({...x,action:'복사',time:x.copied_at})),...changes.data.map(x=>({...x,time:x.occurred_at}))].sort((a,b)=>b.time.localeCompare(a.time)).slice(0,50);area.replaceChildren();if(!records.length){area.textContent='아직 활동 기록이 없습니다.';return}const note=document.createElement('p');note.textContent='최근 활동 50개 · 시간은 한국 시간 기준';area.append(note);const table=document.createElement('table');const head=document.createElement('tr');for(const label of ['ID','Gmail','프롬프트 ID','제목','활동','일시']){const th=document.createElement('th');th.textContent=label;head.append(th)}table.append(head);for(const row of records){const tr=document.createElement('tr');for(const value of [row.id,row.gmail,row.prompt_id,row.prompt_title,row.action,new Date(row.time).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})]){const td=document.createElement('td');td.textContent=value;tr.append(td)}table.append(tr)}area.append(table)};
