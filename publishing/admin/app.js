const SUPABASE_URL="https://xhjtvtnhimqjgdmrxbzf.supabase.co";
const SUPABASE_KEY="sb_publishable_aNNnBlHcl-GMv3Mh5_UnCw";
const API="https://orbital-publishing-api-main.onrender.com";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let db,session,products=[],editing=null;
function message(id,text){$(id).textContent=text||"";}
function coverUrl(path){return path?SUPABASE_URL+"/storage/v1/object/public/orbital-book-covers/"+path.split("/").map(encodeURIComponent).join("/"):"";}
function showCover(path,label="Current cover"){const url=coverUrl(path);$("coverPreviewWrap").classList.toggle("hidden",!url);if(url){$("coverPreview").src=url;$("coverState").textContent=label;}else{$("coverPreview").removeAttribute("src");$("coverState").textContent="No cover uploaded yet.";}}
async function api(path,options={}){const response=await fetch(API+path,{...options,headers:{Authorization:"Bearer "+session.access_token,...(options.headers||{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Request failed ("+response.status+")");return data;}
function showApp(){ $("gate").classList.add("hidden");$("app").classList.remove("hidden");}
async function boot(){
 try{
  if(!window.supabase?.createClient){message("gateMessage","Secure sign-in library did not load. Refresh this page and try again.");return;}
  db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const {data,error}=await db.auth.getSession();if(error)throw error;if(!data.session){message("gateMessage","No active founder session. Sign in through Founder Admin first.");return;}
  session=data.session;
  const {data:level,error:levelError}=await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if(levelError)throw levelError;if(level?.currentLevel!=="aal2"){message("gateMessage","Complete authenticator verification in Founder Admin, then return here.");return;}
  await api("/api/admin/products");showApp();await Promise.all([loadProducts(),loadOrders()]);
  db.auth.onAuthStateChange((event,next)=>{if(event==="SIGNED_OUT"||!next){$("app").classList.add("hidden");$("gate").classList.remove("hidden");message("gateMessage","Your founder session ended. Sign in again.");}});
 }catch(error){message("gateMessage","Admin could not initialise: "+(error.message||"Please refresh and sign in again."));}
}
function resetEditor(){editing=null;$("bookForm").reset();$("editor").classList.add("hidden");$("fileState").textContent="A PDF is required before a publication can be saved.";$("coverPreviewWrap").classList.add("hidden");$("coverPreview").removeAttribute("src");}
function editBook(p){editing=p;$("editorTitle").textContent="Edit publication";$("title").value=p.title||"";$("slug").value=p.slug||"";$("subtitle").value=p.subtitle||"";$("description").value=p.description||"";$("price").value=p.price??"";$("currency").value=p.currency||"USD";$("status").value=p.status||"draft";$("pdf").value="";$("cover").value="";showCover(p.cover_path);$("fileState").textContent=p.file_path?"Current PDF: "+p.file_path+" (choose a replacement if needed).":"No PDF attached yet.";$("editor").classList.remove("hidden");$("editor").scrollIntoView({behavior:"smooth"});}
async function loadProducts(){const data=await api("/api/admin/products");products=data.products||[];$("productsList").innerHTML=products.length?products.map(p=>'<article class="item"><strong>'+esc(p.title)+'</strong><div class="meta">'+esc(p.slug)+' · '+esc(p.currency)+' '+Number(p.price).toFixed(2)+' · <span class="pill">'+esc(p.status)+'</span> · '+(p.file_path?"PDF attached":"No PDF")+'</div><div class="actions"><button type="button" class="secondary" data-edit="'+esc(p.id)+'">Edit</button></div></article>').join(""):'<p>No publications yet. Add your first book above.</p>';$("productsList").querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>{const p=products.find(x=>x.id===b.dataset.edit);if(p)editBook(p);}));}
async function loadOrders(){const data=await api("/api/admin/orders");const rows=data.orders||[];$("ordersList").innerHTML=rows.length?'<table><thead><tr><th>Date</th><th>Publication</th><th>Buyer</th><th>Amount</th><th>Status</th><th>Downloads</th></tr></thead><tbody>'+rows.map(o=>'<tr><td>'+esc(new Date(o.created_at).toLocaleString())+'</td><td>'+esc(o.orbital_products?.title||o.product_id)+'</td><td>'+esc(o.buyer_email)+'</td><td>'+esc(o.currency)+' '+Number(o.amount).toFixed(2)+'</td><td class="'+(o.status==="paid"?"status-paid":"")+'">'+esc(o.status)+'</td><td>'+esc(o.download_count)+' / '+esc(o.download_limit)+'</td></tr>').join("")+'</tbody></table>':'<p>No orders recorded yet.</p>';}
$("newBook").addEventListener("click",()=>{resetEditor();$("editorTitle").textContent="Add publication";$("editor").classList.remove("hidden");$("editor").scrollIntoView({behavior:"smooth"});});
$("cancelEdit").addEventListener("click",resetEditor);
$("cover").addEventListener("change",()=>{const file=$("cover").files[0];if(!file){showCover(editing?.cover_path);return;}if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){message("formMessage","Choose a JPG, PNG or WebP image no larger than 5 MB.");$("cover").value="";return;}const preview=URL.createObjectURL(file);$("coverPreview").src=preview;$("coverPreviewWrap").classList.remove("hidden");$("coverState").textContent="New cover preview — save publication to apply.";});
$("title").addEventListener("input",()=>{if(!editing)$("slug").value=$("title").value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");});
$("bookForm").addEventListener("submit",async e=>{e.preventDefault();$("saveBook").disabled=true;message("formMessage","Saving publication…");try{
 let filePath=editing?.file_path||null;const file=$("pdf").files[0];
 if(file){if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf"))throw new Error("Choose a PDF file.");if(file.size>35*1024*1024)throw new Error("PDF must be 35 MB or smaller.");const filename=$("slug").value.trim()+".pdf";message("formMessage","Uploading book PDF…");const uploaded=await api("/api/admin/upload?name="+encodeURIComponent(filename),{method:"POST",headers:{"Content-Type":"application/pdf"},body:file});filePath=uploaded.file_path;}
 let coverPath=editing?.cover_path||null;const coverFile=$("cover").files[0];if(coverFile){if(!["image/jpeg","image/png","image/webp"].includes(coverFile.type))throw new Error("Choose a JPG, PNG or WebP cover image.");if(coverFile.size>5*1024*1024)throw new Error("Cover image must be 5 MB or smaller.");const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[coverFile.type];message("formMessage","Uploading cover image…");const uploadedCover=await api("/api/admin/cover-upload?name="+encodeURIComponent($("slug").value.trim()+"."+ext),{method:"POST",headers:{"Content-Type":coverFile.type},body:coverFile});coverPath=uploadedCover.cover_path;}
 const body={title:$("title").value.trim(),slug:$("slug").value.trim(),subtitle:$("subtitle").value.trim(),description:$("description").value.trim(),price:Number($("price").value),currency:$("currency").value,status:$("status").value,file_path:filePath,cover_path:coverPath};
 if(!filePath)throw new Error("Upload the final PDF before saving.");
 await api(editing?"/api/admin/products/"+editing.id:"/api/admin/products",{method:editing?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 message("formMessage","Publication saved successfully.");await loadProducts();resetEditor();
 }catch(error){message("formMessage",error.message);}finally{$("saveBook").disabled=false;}});
$("refreshOrders").addEventListener("click",()=>loadOrders().catch(e=>message("gateMessage",e.message)));
$("signOut").addEventListener("click",async()=>{await db.auth.signOut();location.reload();});
boot();