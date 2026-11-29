import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '../shared/model';
import { amountText, categories, emptyPantry, newStock, shelfLife, stockSchema, receiptSchema, today, units, type PantryCommand, type Receipt, type Stock } from '../shared/pantry';
import { Empty, Field, Icon, Modal, mediaUrl } from './ui';
import './pantry.css';
import { guessCategory } from '../shared/receipt-parser';
import { ReceiptCameraDialog } from './ReceiptCameraDialog';

function ErrorMessage({error}:{error:string}){return error?<p className="notice pantry-error" role="alert">{error}</p>:null;}
export function StockFields({item,onChange,compact=false}:{item:Stock;onChange:(item:Stock)=>void;compact?:boolean}){
 const set=<K extends keyof Stock>(key:K,value:Stock[K])=>onChange({...item,[key]:value});
 const info=shelfLife(item);
 return <div className="stock-fields">
  <Field label="Ingredient"><input required maxLength={160} value={item.name} onChange={e=>set('name',e.target.value)} onBlur={()=>{if(item.category==='other'&&item.storage==='pantry')onChange({...item,...guessCategory(item.name)});}}/></Field>
  {!compact&&<Field label="Store" hint={item.receiptId?"From the original receipt":"Optional for manually added groceries"}><input maxLength={160} readOnly={!!item.receiptId} value={item.shop} onChange={e=>set('shop',e.target.value)}/></Field>}
  <div className="pantry-form-grid"><Field label="Quantity" hint="Leave blank if unknown"><input type="number" min="0.001" max="1000000" step="any" value={item.amount??''} onChange={e=>set('amount',e.target.value===''?null:Number(e.target.value))}/></Field>
  <Field label="Unit"><select value={item.unit} onChange={e=>set('unit',e.target.value as Stock['unit'])}>{units.map(u=><option key={u}>{u}</option>)}</select></Field>
  <Field label="Stored in"><select value={item.storage} onChange={e=>set('storage',e.target.value as Stock['storage'])}><option value="pantry">Pantry / cupboard</option><option value="fridge">Fridge</option><option value="freezer">Freezer</option></select></Field>
  <Field label="Food category" hint="Confirm this for date estimates"><select value={item.category} onChange={e=>set('category',e.target.value as Stock['category'])}>{categories.map(c=><option key={c}>{c}</option>)}</select></Field></div>
  <details open={!compact}><summary>Dates, freshness & notes</summary><div className="pantry-form-grid">
  <Field label="Purchased"><input type="date" max={today()} value={item.purchased??''} onChange={e=>set('purchased',e.target.value||null)}/></Field>
  <Field label={['leftovers','hard-cooked eggs'].includes(item.category)?'Prepared on':item.category==='produce'?'Cut / peeled on':item.category==='eggs'?'Cracked / separated on':'Opened on'}><input type="date" max={today()} value={item.opened??''} onChange={e=>set('opened',e.target.value||null)}/></Field>
  {item.storage==='freezer'&&<Field label="Frozen on"><input type="date" max={today()} value={item.frozen??''} onChange={e=>set('frozen',e.target.value||null)}/></Field>}
  <Field label="Package date"><input type="date" value={item.labelDate??''} onChange={e=>set('labelDate',e.target.value||null)}/></Field>
  <Field label="Package date means"><select value={item.labelKind} onChange={e=>set('labelKind',e.target.value as Stock['labelKind'])}><option>use by</option><option>best before</option><option>sell by</option></select></Field>
  <Field label="My check reminder"><input type="date" value={item.reminder??''} onChange={e=>set('reminder',e.target.value||null)}/></Field>
  </div><p className="freshness-note">{info.date?<strong>{info.reason}: {info.date}. </strong>:<strong>Date unknown. </strong>}{info.explanation}{info.source&&<button type="button" className="text-button" onClick={()=>void window.nibble.openLink(info.source!).catch(()=>{})}>Storage guidance source</button>}</p><Field label="Notes"><textarea maxLength={2000} value={item.notes} onChange={e=>set('notes',e.target.value)}/></Field></details>
 </div>;
}
function useCloseGuard(dirty:boolean,busy:boolean,onClose:()=>void){
 const [confirm,setConfirm]=useState(false);
 return {close:()=>{if(busy)return;if(dirty)setConfirm(true);else onClose();},guard:confirm?<div className="notice"><p>Discard your unsaved changes?</p><div className="row"><button type="button" className="secondary" onClick={()=>setConfirm(false)}>Keep editing</button><button type="button" className="secondary" onClick={onClose}>Discard changes</button></div></div>:null};
}
export function PantryPage({snapshot,profileId,onDirty,onBusy}:{snapshot:Snapshot;profileId:string;onDirty:(v:boolean)=>void;onBusy:(v:boolean)=>void}){
 const state=snapshot.pantries?.find(p=>p.profileId===profileId)??emptyPantry(profileId);
 const [camera,setCamera]=useState(false),[day,setDay]=useState(today),[freshness,setFreshness]=useState('all'),[visible,setVisible]=useState(48);
 const [tab,setTab]=useState('stock'),[query,setQuery]=useState(''),[filter,setFilter]=useState('available'),[storage,setStorage]=useState('all');
 const [edit,setEdit]=useState<Stock|null>(null),[receiptId,setReceiptId]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const deferredQuery=useDeferredValue(query);
 useEffect(()=>{const update=()=>setDay(today());const timer=setInterval(update,60000);document.addEventListener('visibilitychange',update);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};},[]);
 useEffect(()=>setVisible(48),[deferredQuery,filter,storage,freshness,tab]);
 const fileInput=useRef<HTMLInputElement>(null),lock=useRef(false);
 useEffect(()=>()=>{onDirty(false);onBusy(false);},[onDirty,onBusy]);
 async function act(command:PantryCommand){if(lock.current)throw new Error('Please wait for the current save.');lock.current=true;setBusy(true);onBusy(true);setError('');try{return await window.nibble.pantryChange(profileId,state.revision,command);}catch(e){setError(e instanceof Error?e.message:'Could not save. Your edits are still here.');throw e;}finally{lock.current=false;setBusy(false);onBusy(false);}}
 async function upload(file?:File,propagate=false){
  if(!file||lock.current)return;setError('');setNotice('');
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024){setError('Choose a JPG, PNG or WebP receipt under 12 MB.');if(propagate)throw new Error('Choose a JPG, PNG or WebP receipt under 12 MB.');return;}
  lock.current=true;setBusy(true);onBusy(true);
  try{const id=await window.nibble.readReceipt(profileId,file.name,await file.arrayBuffer());setTab('receipts');setReceiptId(id);}
  catch(e){setError(e instanceof Error?e.message:'Could not open receipt.');if(propagate)throw e;}
  finally{lock.current=false;setBusy(false);onBusy(false);if(fileInput.current)fileInput.current.value='';}
 }
 const close=()=>{setEdit(null);setReceiptId(null);onDirty(false);};
 const receipt=state.receipts.find(r=>r.id===receiptId);
 const lifeById=useMemo(()=>new Map(state.items.map(i=>[i.id,shelfLife(i)])),[state.items]);
 const active=state.items.filter(i=>i.status==='available'),due=active.filter(i=>{const d=lifeById.get(i.id)!.date;return d&&d<=day;});
 const soonDate=new Date(day+'T12:00:00Z');soonDate.setUTCDate(soonDate.getUTCDate()+7);const soon=soonDate.toISOString().slice(0,10);
 const items=useMemo(()=>state.items.filter(i=>i.status===filter&&(storage==='all'||i.storage===storage)&&i.name.toLowerCase().includes(deferredQuery.toLowerCase())&&(freshness==='all'||(freshness==='unknown'?!lifeById.get(i.id)!.date:!!lifeById.get(i.id)!.date&&lifeById.get(i.id)!.date!<=(freshness==='due'?day:soon)))).sort((a,b)=>(lifeById.get(a.id)!.date??'9999').localeCompare(lifeById.get(b.id)!.date??'9999')||a.name.localeCompare(b.name)),[state.items,filter,storage,deferredQuery,freshness,lifeById,day,soon]);
 return <section className="pantry-page" onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!edit&&!receiptId&&!camera)void upload(e.dataTransfer.files[0]);}} onPaste={e=>{const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));if(file){e.preventDefault();e.stopPropagation();if(!edit&&!receiptId&&!camera)void upload(file);}}}>
  <div className="pantry-hero"><div><span className="eyebrow">KNOW WHAT YOU HAVE</span><h2>Good meals start here.</h2><p>Keep your kitchen stocked. Use what you have. Buy what you need.</p></div><div className="pantry-stats"><span><strong>{active.length}</strong>in stock</span><span><strong>{due.length}</strong>to check</span><span><strong>{state.shopping.filter(i=>!i.bought).length}</strong>to buy</span></div></div>
  <div className="pantry-toolbar"><div className="pantry-tabs" role="group" aria-label="Pantry views">{[['stock','My pantry'],['receipts','Receipts'],['shopping','Shopping list'],['history','Cooking history']].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>{setTab(id);setError('');}}>{label}</button>)}</div><div className="row"><button className="secondary" disabled={busy} onClick={()=>setCamera(true)}><Icon name="camera" size={17}/>Take receipt photo</button><button className="secondary" disabled={busy} onClick={()=>fileInput.current?.click()}><Icon name="upload" size={17}/>Scan receipt</button><button className="primary" disabled={busy} onClick={()=>setEdit(newStock())}><Icon name="plus" size={17}/>Add ingredient</button></div><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Receipt photo" hidden onChange={e=>void upload(e.target.files?.[0])}/></div>
  {!edit&&!receipt&&<ErrorMessage error={error}/>}
  {notice&&<p role="status" className="notice">{notice}</p>}
  {busy&&!edit&&!receipt&&<p role="status" className="pantry-loading">Saving to your kitchen…</p>}
  {tab==='stock'&&<>
   <div className="pantry-toolbar"><input type="search" aria-label="Search pantry" placeholder="Find an ingredient…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Pantry status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="available">In stock</option><option value="used">Used up</option><option value="discarded">Discarded</option></select><select aria-label="Storage filter" value={storage} onChange={e=>setStorage(e.target.value)}><option value="all">All storage</option><option value="pantry">Pantry</option><option value="fridge">Fridge</option><option value="freezer">Freezer</option></select><select aria-label="Freshness filter" value={freshness} onChange={e=>setFreshness(e.target.value)}><option value="all">All dates</option><option value="due">Check before use</option><option value="soon">Next 7 days</option><option value="unknown">Date unknown</option></select></div>
   <p className="muted small-copy">Each purchase stays a separate batch. Dates are check reminders, not a guarantee that food is safe. Always follow package storage instructions.</p>
   {items.length?<div className="pantry-grid">{items.slice(0,visible).map(item=>{const life=lifeById.get(item.id)!,due=life.date&&life.date<=day;return <article className={'stock-card '+(due?'needs-check':'')} key={item.id}><div className="row"><span className="chip">{item.storage}</span>{item.receiptId&&<span className="muted small-copy">From receipt</span>}</div><h3>{item.name}</h3><p className="stock-quantity">{item.status==='used'&&item.amount===null?'Used up':amountText(item.amount,item.unit)}</p><p className={'freshness-badge '+(due?'due':'')}>{life.date?(due?'Check before use · ':'Check by ')+life.date:'Freshness date unknown'}</p>{item.labelDate&&<small>Package {item.labelKind}: {item.labelDate}</small>}<small>Purchased {item.purchased??'date unknown'}</small>{item.shop&&<small>From {item.shop}</small>}{life.date&&<small>{life.reason} · {Math.abs(Math.ceil((Date.parse(life.date)-Date.parse(day))/86400000))} {life.date<day?'days past reminder':'days remaining'}</small>}<button className="text-button" onClick={()=>{setError('');setEdit(item);}}>Manage {item.name}<Icon name="arrow" size={16}/></button></article>;})}</div>:<Empty title={query?'No matching ingredients':'A little room for good food'} action={<button className="primary" onClick={()=>setEdit(newStock())}>Add your first ingredient</button>}>Add ingredients by hand or scan a grocery receipt. Your pantry belongs to this kitchen profile.</Empty>}
  </>}
  {tab==='stock'&&items.length>visible&&<button className="secondary" onClick={()=>setVisible(v=>v+48)}>Show more ingredients ({items.length-visible} remaining)</button>}
  {tab==='receipts'&&<><p className="muted">Photograph the whole receipt, flat and well lit. JPG, PNG or WebP, up to 12 MB. You can also paste a receipt image here with Ctrl+V. English text is read locally; nothing is sent to a service.</p>{state.receipts.length?<div className="receipt-list">{[...state.receipts].reverse().map(r=><article className="receipt-card" key={r.id}><div><strong>{r.shop||'Grocery receipt'}</strong><p>{r.date??'Date needs review'} · {r.status==='added'?r.rows.filter(i=>i.included).length+' items added':r.status==='reading'?'Reading image…':r.status==='review'?'Ready to review':r.status}</p></div><button className="secondary" onClick={()=>{setError('');setReceiptId(r.id);}}>{r.status==='added'?'View receipt':r.status==='reading'?'View progress':'Review receipt'}</button></article>)}</div>:<Empty title="From shopping bag to pantry" action={<button className="primary" onClick={()=>fileInput.current?.click()}>Upload receipt photo</button>}>We read the shop, date and grocery lines. You check the results, then add them together.</Empty>}</>}
  {tab==='shopping'&&<><p className="muted">Use Cook recipe on a recipe card to add missing ingredients. Checking an item off here does not add stock; scan the receipt or add the ingredient when it arrives.</p>{state.shopping.length?<><div className="shopping-list">{state.shopping.map(i=><label className={'shopping-row '+(i.bought?'done':'')} key={i.id}><input type="checkbox" checked={i.bought} disabled={busy} onChange={e=>void act({type:'shoppingCheck',id:i.id,bought:e.target.checked}).catch(()=>{})}/><span><strong>{i.name}</strong><small>{amountText(i.amount,i.unit)} · {i.recipeTitle}</small><small>{i.note}</small></span></label>)}</div><button className="secondary" disabled={busy||!state.shopping.some(i=>i.bought)} onClick={()=>void act({type:'clearBought'}).catch(()=>{})}>Clear purchased items</button></>:<Empty title="Your next shop, made simpler">Open a recipe and choose Cook recipe to compare its ingredients with your pantry.</Empty>}</>}
  {tab==='history'&&<><p className="muted">Meals confirmed with a pantry update. Starting or canceling cooking never changes stock.</p>{state.cooked.length?<div className="pantry-history">{[...state.cooked].reverse().slice(0,visible).map(c=><article key={c.id}><strong>{snapshot.recipes.find(r=>r.id===c.recipeId)?.title??'Saved recipe'}</strong><small>{new Date(c.date).toLocaleString()} · {c.factor} recipe {c.factor===1?'batch':'batches'}</small></article>)}{state.cooked.length>visible&&<button className="secondary" onClick={()=>setVisible(v=>v+48)}>Show more meals</button>}</div>:<Empty title="Your kitchen story starts here">Choose Cook recipe, then Finish &amp; update pantry to record your meal.</Empty>}</>}
  {camera&&<ReceiptCameraDialog onClose={()=>setCamera(false)} onCapture={file=>upload(file,true)}/>}
  {edit&&<StockEditor key={edit.id} initial={edit} busy={busy} error={error} onDirty={onDirty} onClose={close} onSave={async item=>{await act({type:'save',item});close();setNotice('Pantry updated.');}}/>}
  {receipt&&!camera&&<ReceiptDialog key={receipt.id} initial={receipt} busy={busy} error={error} otherReceipts={state.receipts} onDirty={onDirty} onClose={close} onChange={act} onRetry={async()=>{try{await window.nibble.retryReceipt(profileId,receipt.id);}catch(e){setError(String(e));}}}/>}
 </section>;
}
function StockEditor({initial,busy,error,onClose,onSave,onDirty}:{initial:Stock;busy:boolean;error:string;onClose:()=>void;onSave:(s:Stock)=>Promise<void>;onDirty:(v:boolean)=>void}){
 const [item,setItem]=useState(initial),[dirty,setDirty]=useState(false),[validation,setValidation]=useState('');
 const update=(s:Stock)=>{setItem(s);setDirty(true);onDirty(true);};
 const guard=useCloseGuard(dirty,busy,onClose);
 return <Modal title={initial.name?'Manage ingredient':'Add ingredient'} onClose={guard.close}><form onSubmit={e=>{e.preventDefault();const result=stockSchema.safeParse(item);if(!result.success){setValidation(result.error.issues[0].message);return;}setValidation('');void onSave(result.data).catch(()=>{});}}>
  {guard.guard}<fieldset disabled={busy}><StockFields item={item} onChange={update}/><Field label="Stock status"><select value={item.status} onChange={e=>update({...item,status:e.target.value as Stock['status']})}><option value="available">In stock</option><option value="used">Used up</option><option value="discarded">Discarded</option></select></Field></fieldset><ErrorMessage error={validation||error}/><div className="dialog-footer"><button type="button" className="secondary" disabled={busy} onClick={guard.close}>Cancel</button><button className="primary" disabled={busy}>{busy?'Saving…':'Save ingredient'}</button></div></form></Modal>;
}
function ReceiptDialog({initial,busy,error,otherReceipts,onClose,onChange,onRetry,onDirty}:{initial:Receipt;busy:boolean;error:string;otherReceipts:Receipt[];onClose:()=>void;onChange:(c:PantryCommand)=>Promise<unknown>;onRetry:()=>Promise<void>;onDirty:(v:boolean)=>void}){
 const [draft,setDraft]=useState(initial),[dirty,setDirty]=useState(false),[confirmed,setConfirmed]=useState(false),[validation,setValidation]=useState('');
 useEffect(()=>{if(!dirty)setDraft(initial);},[initial,dirty]);
 const update=(r:Receipt)=>{setDraft(r);setDirty(true);setConfirmed(false);onDirty(true);};
 const guard=useCloseGuard(dirty,busy,onClose);
 const reading=initial.status==='reading',added=initial.status==='added';
 const similar=otherReceipts.some(r=>r.id!==draft.id&&r.status==='added'&&r.date===draft.date&&r.shop.trim().toLowerCase()===draft.shop.trim().toLowerCase());
 async function save(confirm:boolean){
  if(confirm&&!confirmed){setValidation('Check the review confirmation before adding ingredients.');return;}
  const valid=receiptSchema.safeParse(draft);if(!valid.success){setValidation('Check '+valid.error.issues[0].path.join(' → ')+': '+valid.error.issues[0].message);return;}
  try{await onChange({type:'receiptEdit',receipt:valid.data,confirm});setDirty(false);onDirty(false);onClose();}catch{}
 }
 return <Modal title={added?'Receipt saved':'Review grocery receipt'} onClose={guard.close} wide><div className="receipt-review">
  <aside><img className="receipt-image" src={mediaUrl(initial.assetId)} alt="Original grocery receipt"/><details><summary>Detected text {initial.confidence!==null?'· '+Math.round(initial.confidence)+'% OCR confidence':''}</summary><pre>{initial.text||'No text yet.'}</pre></details><p className="small-copy muted">Original image and text stay with this receipt. OCR confidence is not a guarantee of correct items or dates.</p></aside>
  <section>{guard.guard}{reading?<div className="pantry-reading" role="status"><span className="receipt-scan"/><h3>Reading your receipt</h3><p>Finding grocery lines, shop and date on this device. Large receipts can take up to two minutes.</p><button className="secondary" disabled={busy} onClick={()=>void onChange({type:'cancelReceipt',id:initial.id}).catch(()=>{})}>Cancel reading</button></div>:<>
   {initial.error&&<p className="notice">{initial.error}</p>}{['failed','canceled'].includes(initial.status)&&<button className="secondary" disabled={busy} onClick={()=>void onRetry()}>Retry reading</button>}
   {added&&<p role="status" className="notice">This receipt has already been added. Uploading the same image opens this record without adding stock again.</p>}
   {similar&&!added&&<p className="notice pantry-error">Another receipt from this shop on this date was already added. Check the original to avoid counting the same purchase twice.</p>}
   <fieldset disabled={busy||added}><div className="pantry-form-grid"><Field label="Shop"><input required maxLength={160} value={draft.shop} onChange={e=>update({...draft,shop:e.target.value})}/></Field><Field label="Receipt date"><input type="date" required max={today()} value={draft.date??''} onChange={e=>update({...draft,date:e.target.value||null,rows:draft.rows.map(r=>({...r,purchased:e.target.value||null}))})}/></Field></div>
   {draft.dateOptions.length>1&&<p className="notice">Ambiguous date: {draft.dateOptions.join(' or ')}. Choose the purchase date above.</p>}
   {!draft.date&&<p className="muted">No confirmed purchase date yet. We will not assume today.</p>}
   <p className="small-copy muted">Check names, quantities, food categories and storage. A price is not a quantity. Non-grocery lines can be unchecked.</p>
   <div className="receipt-rows">{draft.rows.map((row,index)=><article className={'receipt-line '+(!row.included?'excluded':'')} key={row.id}><label className="row"><input type="checkbox" aria-label={'Include '+row.name} checked={row.included} onChange={e=>update({...draft,rows:draft.rows.map((r,i)=>i===index?{...r,included:e.target.checked}:r)})}/><strong>Item {index+1}</strong></label><StockFields compact item={row} onChange={item=>update({...draft,rows:draft.rows.map((r,i)=>i===index?{...item,included:row.included}:r)})}/>{row.sourceLine&&<small className="receipt-evidence">Receipt: {row.sourceLine}</small>}</article>)}</div>
   {!added&&<button type="button" className="secondary" onClick={()=>update({...draft,rows:[...draft.rows,{...newStock('Grocery item'),purchased:draft.date,included:true}]})}>Add missing grocery line</button>}
   {!added&&<label className="receipt-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I checked the shop, date, selected groceries, quantities and storage. Estimated dates are reminders, not safety guarantees.</label>}</fieldset>
   <ErrorMessage error={validation||error}/>
   <div className="dialog-footer">{!added&&<><button className="secondary" disabled={busy} onClick={()=>void save(false)}>Save review for later</button><button className="primary" disabled={busy||!confirmed||!draft.rows.some(r=>r.included)} onClick={()=>void save(true)}>{busy?'Adding…':'Add '+draft.rows.filter(r=>r.included).length+' items to pantry'}</button></>}{added&&<button className="primary" onClick={onClose}>Done</button>}</div>
  </>}</section></div></Modal>;
}
