import { useRef, useState } from 'react';
import type { Profile, Recipe, Snapshot } from '../shared/model';
import { amountText, emptyPantry, matchRecipe, planKey, type MatchRow } from '../shared/pantry';
import { scaleRecipe } from '../shared/recipe';
import { CookingView } from './CookingView';
import { Icon, Modal } from './ui';
import './pantry.css';

export function CookRecipeDialog({recipe,snapshot,units,onClose}:{recipe:Recipe;snapshot:Snapshot;units:Profile['units'];onClose:()=>void}){
 const pantry=snapshot.pantries?.find(p=>p.profileId===recipe.profileId)??emptyPantry(recipe.profileId);
 const [factor,setFactor]=useState(1),[optional,setOptional]=useState(false),[stage,setStage]=useState<'check'|'steps'|'finish'>('check');
 const [frozenRows,setFrozenRows]=useState<MatchRow[]>([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),eventId=useRef(crypto.randomUUID());
 const rows=stage==='check'?matchRecipe(recipe,pantry.items,factor,optional):frozenRows;
 const saved=snapshot.recipes.find(r=>r.id===recipe.id&&!r.deletedAt);
 const currentRecipe=!!saved&&JSON.stringify(saved.ingredients)===JSON.stringify(recipe.ingredients);
 async function act(type:'shopping'|'cook'){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{
   await window.nibble.pantryChange(recipe.profileId,pantry.revision,type==='shopping'?{type,recipeId:recipe.id,factor,optional}:{type,id:eventId.current,recipeId:recipe.id,factor,optional,plan:planKey(frozenRows)});
   if(type==='cook')onClose();else setMessage('Missing and uncertain ingredients added to Pantry → Shopping list. Review amounts marked unknown.');
  }catch(e){setError(e instanceof Error?e.message:'Could not update your pantry. Nothing was deducted.');}
  finally{lock.current=false;setBusy(false);}
 }
 const close=()=>{if(!lock.current)onClose();};
 if(stage==='steps'){
  const scaled=recipe.servings?scaleRecipe(recipe,factor):{...recipe,ingredients:recipe.ingredients.map(i=>({...i,amount:i.amount===null?null:i.amount*factor,amountMax:i.amountMax===null?null:i.amountMax*factor}))};
  return <CookingView recipe={{...scaled,ingredients:scaled.ingredients.filter(i=>optional||!i.optional)}} units={units} onClose={close} onFinish={()=>setStage('finish')}/>;
 }
 return <Modal title={stage==='check'?'Before you cook':'Finish cooking'} onClose={close} wide><div className="cook-preflight">
  <span className="eyebrow">FROM YOUR KITCHEN</span><h2>{recipe.title}</h2>
  {stage==='check'?<><p>Compare this recipe with the stock in this kitchen. Matching uses ingredient names and compatible quantities. Check the actual food before cooking.</p><div className="pantry-toolbar"><label className="field"><span>Recipe batches</span><input type="number" aria-label="Recipe batches" min="0.1" max="100" step="0.1" value={factor} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n)&&n>=0.1&&n<=100)setFactor(n);}}/></label><label className="row"><input type="checkbox" checked={optional} onChange={e=>setOptional(e.target.checked)}/>Include optional ingredients</label><span>{recipe.servings?recipe.servings*factor+' servings':'Servings not provided'}</span></div>
  <div className="cook-summary"><span><strong>{rows.filter(r=>r.status==='have').length}</strong>have enough</span><span><strong>{rows.filter(r=>r.status==='buy').length}</strong>need to buy</span><span><strong>{rows.filter(r=>r.status==='check').length}</strong>need a check</span></div></>:<p>Only the measured amounts listed below will leave your pantry. Missing quantities, incompatible units and batches due for a freshness check are never deducted automatically.</p>}
  {!rows.length&&<p className="notice">This recipe has no ingredient list yet. Add ingredients to compare your pantry.</p>}
  <div className="cook-match-list">{rows.map(row=><article className={'cook-match '+row.status} key={row.id}><div><strong>{row.name}</strong><small>Recipe needs {amountText(row.needed,row.unit)}</small>{row.note&&<small>{row.note}</small>}</div><div><span className={'match-status '+row.status}>{row.status==='have'?'Have enough':row.status==='buy'?'Buy '+amountText(row.missing,row.unit):row.status==='optional'?'Optional':'Check amount / freshness'}</span><small>{stage==='finish'?'Will use ':'Available '}{amountText(row.have,row.unit)}</small></div></article>)}</div>
  <p className="small-copy muted">US cups and spoons. Weight and volume are not interchangeable; packs require a known size. Similar names are not treated as safe substitutes.</p>
  {!currentRecipe&&<p className="notice">Save your recipe edits before updating shopping or pantry. You can still use cooking mode.</p>}
  {error&&<p className="notice pantry-error" role="alert">{error}{stage==='finish'&&<button className="text-button" onClick={()=>setStage('check')}>Check pantry again</button>}</p>}
  {message&&<p className="notice" role="status">{message}</p>}
  <div className="dialog-footer">{stage==='check'?<><button className="secondary" disabled={busy||!currentRecipe||!rows.some(r=>r.status==='buy'||r.status==='check')} onClick={()=>void act('shopping')}>Add missing items to shopping</button><button className="primary" disabled={busy} onClick={()=>{setFrozenRows(rows);setStage(recipe.steps.length?'steps':'finish');setError('');}}>Start cooking<Icon name="chef" size={18}/></button></>:<><button className="secondary" disabled={busy} onClick={close}>Finish without changing pantry</button><button className="primary" disabled={busy||!currentRecipe||!rows.some(r=>r.allocations.length)} onClick={()=>void act('cook')}>{busy?'Updating pantry…':'Finish & update pantry'}</button></>}</div>
 </div></Modal>;
}
