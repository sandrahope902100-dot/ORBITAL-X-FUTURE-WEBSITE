const SUPABASE_URL="https://xhjtvtnhimqjgdmrxbzf.supabase.co";
const SUPABASE_KEY="sb_publishable_aNNnBlHcl-GMv3Mh5_UncA_hZ7jUkxw";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let db,session,products=[],editing=null;
function message(id,text){$(id).textContent=text||"";}
function coverUrl(path){return path?SUPABASE_URL+"/storage/v1/object/public/orbital-book-covers/"+path.split("/").map(encodeURIComponent).join("/"):"";}
function showCover(path,label="Current cover"){const url=coverUrl(path);$("coverPreviewWrap").classList.toggle("hidden",!url);if(url){$("coverPreview").src=url;$("coverState").textContent=label;}else{$("coverPreview").removeAttribute("src");$("coverState").textContent="No cover uploaded yet.";}}
function showApp(){$("gate").classList.add("hidden");$("app").classList.remove("hidden");}
async function boot(){
 try{
  if(!window.supabase?.createClient){message("gateMessage","Secure sign-in library did not load. Refresh this page and try again.");return;}
  db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const {data,error}=await db.auth.getSession();if(error)throw error;if(!data.session){message("gateMessage","No active founder session. Sign in through Founder Admin first.");return;}
  session=data.session;
  const {data:level,error:levelError}=await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if(levelError)throw levelError;if(level?.currentLevel!=="aal2"){message("gateMessage","Complete authenticator verification in Founder Admin, then return here.");return;}
  const {data:founderCheck,error:founderError}=await db.rpc("is_orbital_founder");
  if(founderError||founderCheck!==true)throw new Error("Founder access could not be verified. Complete two-factor verification in Founder Admin.");
  showApp();
  await Promise.all([loadProducts(),loadOrders(),loadAnalytics(),loadReviews()]);
  db.auth.onAuthStateChange((event,next)=>{if(event==="SIGNED_OUT"||!next){$("app").classList.add("hidden");$("gate").classList.remove("hidden");message("gateMessage","Your founder session ended. Sign in again.");}});
 }catch(error){message("gateMessage","Admin could not initialise: "+(error.message||"Please refresh and sign in again."));}
}
function resetEditor(){editing=null;$("bookForm").reset();$("editor").classList.add("hidden");$("fileState").textContent="A final PDF is required to publish. You can save a draft while preparing the cover.";$("coverPreviewWrap").classList.add("hidden");$("coverPreview").removeAttribute("src");}
function editBook(p){editing=p;$("editorTitle").textContent="Edit publication";$("title").value=p.title||"";$("slug").value=p.slug||"";$("subtitle").value=p.subtitle||"";$("description").value=p.description||"";$("price").value=p.price??"";$("currency").value=p.currency||"USD";$("status").value=p.status||"draft";$("pdf").value="";$("cover").value="";showCover(p.cover_path);$("fileState").textContent=p.file_path?"Current PDF: "+p.file_path+" (choose a replacement if needed).":"No PDF attached yet.";$("editor").classList.remove("hidden");$("editor").scrollIntoView({behavior:"smooth"});}
async function loadProducts(){
 const {data,error}=await db.from("orbital_products").select("*").order("created_at",{ascending:false});if(error)throw error;products=data||[];
 $("productsList").innerHTML=products.length?products.map(p=>'<article class="item"><strong>'+esc(p.title)+'</strong><div class="meta">'+esc(p.slug)+' · '+esc(p.currency)+' '+Number(p.price).toFixed(2)+' · <span class="pill">'+esc(p.status)+'</span> · '+(p.file_path?"PDF attached":"No PDF")+' · '+(p.cover_path?"Cover attached":"No cover")+'</div><div class="actions"><button type="button" class="secondary" data-edit="'+esc(p.id)+'">Edit</button></div></article>').join(""):'<p>No publications yet. Add your first book above.</p>';
 $("productsList").querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>{const p=products.find(x=>x.id===b.dataset.edit);if(p)editBook(p);}));
}
async function loadOrders(){
 const {data,error}=await db.from("orbital_orders").select("*,orbital_products(title)").order("created_at",{ascending:false}).limit(200);if(error)throw error;const rows=data||[];
 $("ordersList").innerHTML=rows.length?'<table><thead><tr><th>Date</th><th>Publication</th><th>Buyer</th><th>Amount</th><th>Status</th><th>Downloads</th></tr></thead><tbody>'+rows.map(o=>'<tr><td>'+esc(new Date(o.created_at).toLocaleString())+'</td><td>'+esc(o.orbital_products?.title||o.product_id)+'</td><td>'+esc(o.buyer_email)+'</td><td>'+esc(o.currency)+' '+Number(o.amount).toFixed(2)+'</td><td class="'+(o.status==="paid"?"status-paid":"")+'">'+esc(o.status)+'</td><td>'+esc(o.download_count)+' / '+esc(o.download_limit)+'</td></tr>').join("")+'</tbody></table>':'<p>No orders recorded yet.</p>';
}
async function loadAnalytics(){
 const since=new Date(Date.now()-30*86400000).toISOString();
 const {data,error}=await db.from("orbital_site_visits").select("created_at,path,referrer_host").gte("created_at",since).order("created_at",{ascending:false}).limit(1000);if(error)throw error;
 const rows=data||[];const sources={};rows.forEach(r=>{const s=r.referrer_host||"Direct / unknown";sources[s]=(sources[s]||0)+1;});
 const top=Object.entries(sources).sort((a,b)=>b[1]-a[1]).slice(0,8);
 $("analyticsSummary").innerHTML='<div class="stats"><div><strong>'+rows.length+'</strong><span>Visitor-days · last 30 days</span></div><div><strong>'+new Set(rows.map(r=>r.path)).size+'</strong><span>Tracked storefront paths</span></div></div><p class="note">Privacy-friendly counts only. No visitor names, email addresses or IP addresses are collected. Counts are capped at 1,000 recent records.</p><h3>Traffic sources</h3>'+(top.length?'<ul>'+top.map(([s,n])=>'<li>'+esc(s)+' — '+n+'</li>').join("")+'</ul>':'<p>No visits recorded yet. Open the storefront to start counting visits.</p>');
}
async function loadReviews(){
 const {data,error}=await db.from("orbital_book_reviews").select("id,reviewer_name,rating,review_text,status,created_at,orbital_products(title)").order("created_at",{ascending:false}).limit(100);if(error)throw error;const rows=data||[];
 $("reviewsList").innerHTML=rows.length?rows.map(r=>'<article class="item"><strong>'+esc(r.orbital_products?.title||"Publication")+' · '+("★".repeat(r.rating))+'</strong><div class="meta">'+esc(r.reviewer_name)+' · '+esc(new Date(r.created_at).toLocaleString())+' · <span class="pill">'+esc(r.status)+'</span></div><p>'+esc(r.review_text)+'</p><div class="actions">'+(r.status!=="approved"?'<button type="button" data-approve="'+esc(r.id)+'">Approve</button>':'')+(r.status!=="rejected"?'<button type="button" class="secondary" data-reject="'+esc(r.id)+'">Reject</button>':'')+'</div></article>').join(""):'<p>No reader reviews submitted yet.</p>';
 $("reviewsList").querySelectorAll("[data-approve]").forEach(b=>b.addEventListener("click",()=>moderateReview(b.dataset.approve,"approved")));
 $("reviewsList").querySelectorAll("[data-reject]").forEach(b=>b.addEventListener("click",()=>moderateReview(b.dataset.reject,"rejected")));
}
async function moderateReview(id,status){
 const {error}=await db.from("orbital_book_reviews").update({status,moderated_at:new Date().toISOString(),moderated_by:session.user.id}).eq("id",id);if(error){message("reviewMessage",error.message);return;}message("reviewMessage","Review "+status+".");await loadReviews();
}
$("newBook").addEventListener("click",()=>{resetEditor();$("editorTitle").textContent="Add publication";$("editor").classList.remove("hidden");$("editor").scrollIntoView({behavior:"smooth"});});
$("cancelEdit").addEventListener("click",resetEditor);
$("cover").addEventListener("change",()=>{const file=$("cover").files[0];if(!file){showCover(editing?.cover_path);return;}if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){message("formMessage","Choose a JPG, PNG or WebP image no larger than 5 MB.");$("cover").value="";return;}const preview=URL.createObjectURL(file);$("coverPreview").src=preview;$("coverPreviewWrap").classList.remove("hidden");$("coverState").textContent="New cover preview — save publication to apply.";});
$("title").addEventListener("input",()=>{if(!editing)$("slug").value=$("title").value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");});
$("bookForm").addEventListener("submit",async e=>{e.preventDefault();$("saveBook").disabled=true;message("formMessage","Saving publication…");try{
 const slug=$("slug").value.trim();if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw new Error("Use a valid lowercase URL slug.");
 let filePath=editing?.file_path||null;const file=$("pdf").files[0];
 if(file){if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf"))throw new Error("Choose a PDF file.");if(file.size>35*1024*1024)throw new Error("PDF must be 35 MB or smaller.");message("formMessage","Uploading book PDF…");const {error}=await db.storage.from("orbital-publications").upload(slug+".pdf",file,{upsert:true,contentType:"application/pdf"});if(error)throw error;filePath=slug+".pdf";}
 let coverPath=editing?.cover_path||null;const coverFile=$("cover").files[0];
 if(coverFile){if(!["image/jpeg","image/png","image/webp"].includes(coverFile.type))throw new Error("Choose a JPG, PNG or WebP cover image.");if(coverFile.size>5*1024*1024)throw new Error("Cover image must be 5 MB or smaller.");const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[coverFile.type];coverPath=slug+"."+ext;message("formMessage","Uploading cover image…");const {error}=await db.storage.from("orbital-book-covers").upload(coverPath,coverFile,{upsert:true,contentType:coverFile.type});if(error)throw error;}
 const body={title:$("title").value.trim(),slug,subtitle:$("subtitle").value.trim(),description:$("description").value.trim(),price:Number($("price").value),currency:$("currency").value,status:$("status").value,file_path:filePath,cover_path:coverPath,file_bucket:"orbital-publications",updated_at:new Date().toISOString()};
 if(!filePath && body.status==="published")throw new Error("Upload the final PDF before publishing. You can save this book as a draft while preparing its cover.");
 const result=editing?await db.from("orbital_products").update(body).eq("id",editing.id):await db.from("orbital_products").insert(body);if(result.error)throw result.error;
 message("formMessage","Publication saved successfully.");await loadProducts();resetEditor();
 }catch(error){message("formMessage",error.message||"The publication could not be saved.");}finally{$("saveBook").disabled=false;}});
$("refreshOrders").addEventListener("click",()=>loadOrders().catch(e=>message("gateMessage",e.message)));
$("refreshAnalytics").addEventListener("click",()=>loadAnalytics().catch(e=>message("analyticsMessage",e.message)));
$("refreshReviews").addEventListener("click",()=>loadReviews().catch(e=>message("reviewMessage",e.message)));
$("signOut").addEventListener("click",async()=>{await db.auth.signOut();location.reload();});
async function saveComingSoonCover(slug,inputId,messageId){
 const input=$(inputId),file=input.files?.[0];
 if(!file){message(messageId,"Choose a cover image first.");return;}
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){message(messageId,"Choose a JPG, PNG or WebP image no larger than 5 MB.");input.value="";return;}
 const buttonId={ "the-woman-who-rose-again":"saveWomanCover","the-secrets-we-keep":"saveSecretsCover","one-more-chance":"saveChanceCover"}[slug];
 const button=$(buttonId);button.disabled=true;message(messageId,"Preparing cover image…");
 try{
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext("2d");if(!context)throw new Error("Image editor could not start on this device.");
  context.fillStyle="#ffffff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const jpg=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not convert this image.")),"image/jpeg",0.88));
  message(messageId,"Uploading cover photo…");
  const path="coming-soon/"+slug+".jpg";
  const {error}=await db.storage.from("orbital-book-covers").upload(path,jpg,{upsert:true,contentType:"image/jpeg",cacheControl:"0"});
  if(error)throw error;
  message(messageId,"Cover photo saved. Refresh the storefront to see the change.");
  input.value="";
 }catch(error){message(messageId,error.message||"Cover photo could not be saved.");}
 finally{button.disabled=false;}
}
$("saveWomanCover").addEventListener("click",()=>saveComingSoonCover("the-woman-who-rose-again","comingWomanCover","womanCoverMessage"));
$("saveSecretsCover").addEventListener("click",()=>saveComingSoonCover("the-secrets-we-keep","comingSecretsCover","secretsCoverMessage"));
$("saveChanceCover").addEventListener("click",()=>saveComingSoonCover("one-more-chance","comingChanceCover","chanceCoverMessage"));
boot();
