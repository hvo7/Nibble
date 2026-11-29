import { z } from 'zod';
import type { Recipe } from './model';
import { storageRule, storageSources, addPeriod } from './storage-guidance';

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => !Number.isNaN(Date.parse(s)) && new Date(s + 'T12:00:00Z').toISOString().slice(0,10) === s, 'Use a valid calendar date.');
const id = z.string().uuid();
export const categories = ['other','raw poultry','ground meat','fresh meat','fish','eggs','hard-cooked eggs','deli meat','hot dogs','bacon','raw sausage','leftovers','dry goods','produce','dairy'] as const;
export const units = ['g','kg','oz','lb','ml','l','tsp','tbsp','cup','item','pack'] as const;
export const stockSchema = z.object({
  id, name: z.string().trim().min(1).max(160), shop: z.string().trim().max(160).default(''), amount: z.number().finite().positive().max(1000000).nullable(),
  unit: z.enum(units), category: z.enum(categories), storage: z.enum(['pantry','fridge','freezer']),
  purchased: dateSchema.nullable(), opened: dateSchema.nullable(), frozen: dateSchema.nullable(),
  labelDate: dateSchema.nullable(), labelKind: z.enum(['use by','best before','sell by']),
  reminder: dateSchema.nullable(), notes: z.string().max(2000), status: z.enum(['available','used','discarded']),
  receiptId: id.nullable(), sourceLine: z.string().max(1000), createdAt: z.string().max(40),
});
export type Stock = z.infer<typeof stockSchema>;
export const receiptRowSchema = stockSchema.extend({ included: z.boolean() });
export const receiptSchema = z.object({
  id, assetId: id, hash: z.string().regex(/^[a-f0-9]{64}$/), status: z.enum(['reading','review','failed','canceled','added']),
  shop: z.string().max(160), date: dateSchema.nullable(), dateOptions: z.array(dateSchema).max(10),
  text: z.string().max(100000), confidence: z.number().min(0).max(100).nullable(), error: z.string().max(1000),
  rows: z.array(receiptRowSchema).max(300), createdAt: z.string().max(40), addedAt: z.string().max(40).nullable(),
});
export type Receipt = z.infer<typeof receiptSchema>;
export const shoppingSchema = z.object({ id, key: z.string().max(200), name: z.string().max(160), amount: z.number().finite().positive().nullable(), unit: z.string().max(30), note: z.string().max(500), recipeId: id.nullable(), recipeTitle: z.string().max(300), bought: z.boolean() });
export const pantrySchema = z.object({ profileId: id, revision: z.number().int().nonnegative(), items: z.array(stockSchema).max(10000), receipts: z.array(receiptSchema).max(2000), shopping: z.array(shoppingSchema).max(5000), cooked: z.array(z.object({ id, recipeId: id, date: z.string().max(40), factor: z.number().positive() })).max(10000) });
export function assertPantryIntegrity(p: z.infer<typeof pantrySchema>) {
 for(const rows of [p.items,p.receipts,p.shopping,p.cooked,...p.receipts.map(r=>r.rows)]) if(new Set(rows.map(r=>r.id)).size!==rows.length) throw new Error('Pantry contains duplicate identifiers.');
 if(new Set(p.receipts.map(r=>r.hash)).size!==p.receipts.length)throw new Error('This receipt image is already recorded.');
 for(const item of p.items) if(item.receiptId&&!p.receipts.some(r=>r.id===item.receiptId))throw new Error('Pantry has a missing receipt relationship.');
}
export type Pantry = z.infer<typeof pantrySchema>;
export function emptyPantry(profileId: string): Pantry { return { profileId, revision: 0, items: [], receipts: [], shopping: [], cooked: [] }; }
export function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
export function newStock(name = ''): Stock { return { id: crypto.randomUUID(), name, shop: '', amount: null, unit: 'item', category: 'other', storage: 'pantry', purchased: today(), opened: null, frozen: null, labelDate: null, labelKind: 'use by', reminder: null, notes: '', status: 'available', receiptId: null, sourceLine: '', createdAt: new Date().toISOString() }; }
export const storageSource = storageSources.cold;
/** The earliest supported check date. Never a certification of safety or an automatic discard. */
export function shelfLife(item: Stock) {
 const rule=storageRule(item,foodKey(item.name)),basis=rule?item[rule.basis]:null;
 let estimated=rule&&basis?addPeriod(basis,rule.min,rule.period):null;
 let explanation=rule?(basis?rule.min+(rule.min===rule.max?'':'–'+rule.max)+' '+rule.period+'. '+rule.condition+' Counted from '+(rule.basis==='opened'&&['leftovers','hard-cooked eggs'].includes(item.category)?'preparation':rule.basis)+', using the shorter end.':'Add the '+(rule.basis==='opened'?'opened / prepared':rule.basis)+' date to calculate this reminder.'):'No automatic estimate for this food and storage. Add a package date or your own check reminder.';
 // Opening or cutting does not restart the original storage window.
 if(item.opened&&item.storage==='fridge'&&!['leftovers','hard-cooked eggs'].includes(item.category)){
  const original=storageRule({...item,opened:null},foodKey(item.name));
  if(original&&item.purchased){const prior=addPeriod(item.purchased,original.min,original.period);if(estimated&&prior<estimated){estimated=prior;explanation+=' The original purchase-based reminder is earlier.';}}
 }
 if(item.storage==='freezer'&&!rule)explanation='No automatic freezer date for this food. Continuous freezing at -18°C / 0°F preserves safety but quality changes; freezing cannot rescue spoiled food.';
 if(item.storage==='pantry'&&['raw poultry','ground meat','fresh meat','fish','eggs','hard-cooked eggs','leftovers','dairy','deli meat','hot dogs','bacon','raw sausage'].includes(item.category))explanation='Check storage now: this category normally needs refrigeration. No safe room-temperature lifetime is estimated. Follow package instructions.';
 if(item.category==='produce'&&item.opened&&item.storage==='pantry')explanation='Cut or peeled produce needs refrigeration. No room-temperature lifetime is estimated.';
 const dates=[{date:item.reminder,reason:'Your reminder'},{date:estimated,reason:rule?.quality?'Estimated quality check':'Storage guidance check'},{date:item.labelDate,reason:'Package '+item.labelKind}].filter(v=>v.date).sort((a,b)=>a.date!.localeCompare(b.date!));
 return {date:dates[0]?.date??null,reason:dates[0]?.reason??'Date unknown',estimated,explanation,source:rule?.source??null,quality:rule?.quality??false};
}
export function foodKey(value: string) {
 const prep=/\b(chopped|diced|minced|sliced|peeled|grated|finely|roughly|fresh|large|medium|small)\b/g;
 let s=value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[()]/g,' ').replace(prep,' ').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 s=s.replace(/\b(and|to taste|optional)\b/g,' ').replace(/\s+/g,' ').trim();
 const aliases:Record<string,string>={eggs:'egg',carrots:'carrot',onions:'onion',tomatoes:'tomato',potatoes:'potato',lemons:'lemon',limes:'lime',apples:'apple',bananas:'banana',beets:'beet',parsnips:'parsnip',radishes:'radish',turnips:'turnip',strawberries:'strawberry',blueberries:'blueberry',raspberries:'raspberry',blackberries:'blackberry',cucumbers:'cucumber',collards:'collard','bell peppers':'bell pepper','sweet potatoes':'sweet potato','all purpose flour':'flour','plain flour':'flour',scallions:'green onion','spring onions':'green onion','green onions':'green onion','chicken breasts':'chicken breast'};
 return aliases[s]??s;
}
const conversions: Record<string,[string,number]> = {
 g:['mass',1], gram:['mass',1], grams:['mass',1], kg:['mass',1000], kilogram:['mass',1000], kilograms:['mass',1000], oz:['mass',28.349523125], ounce:['mass',28.349523125], ounces:['mass',28.349523125], lb:['mass',453.59237], lbs:['mass',453.59237], pound:['mass',453.59237], pounds:['mass',453.59237],
 ml:['volume',1], milliliter:['volume',1], milliliters:['volume',1], l:['volume',1000], liter:['volume',1000], liters:['volume',1000], tsp:['volume',4.92892159375], teaspoon:['volume',4.92892159375], teaspoons:['volume',4.92892159375], tbsp:['volume',14.78676478125], tablespoon:['volume',14.78676478125], tablespoons:['volume',14.78676478125], cup:['volume',236.5882365], cups:['volume',236.5882365],
 'fl oz':['volume',29.5735295625], 'fluid ounce':['volume',29.5735295625], 'fluid ounces':['volume',29.5735295625], item:['count',1], items:['count',1], '':['count',1], whole:['count',1],
};
export function convert(amount: number, from: string, to: string): number | null { const a=conversions[from.toLowerCase().replace(/\./g,'').trim()], b=conversions[to.toLowerCase().replace(/\./g,'').trim()]; return a && b && a[0]===b[0] ? amount*a[1]/b[1] : null; }
export type MatchRow = { id: string; name: string; needed: number|null; unit: string; have: number; missing: number|null; status: 'have'|'buy'|'check'|'optional'; note: string; allocations: { id: string; amount: number }[] };
export function matchRecipe(recipe: Recipe, items: Stock[], factor = 1, optional = false, date=today()): MatchRow[] {
  const remaining=new Map(items.filter(i=>i.status==='available').map(i=>[i.id,i.amount]));
  return recipe.ingredients.map(ingredient=>{
    const needed=(ingredient.amountMax ?? ingredient.amount) === null ? null : (ingredient.amountMax ?? ingredient.amount)! * factor;
    const row: MatchRow={id:ingredient.id,name:ingredient.name,needed,unit:ingredient.unit,have:0,missing:needed,status:'buy',note:'',allocations:[]};
    if(ingredient.optional && !optional) return {...row,status:'optional',note:'Not included',missing:null};
    const matches=items.filter(i=>i.status==='available' && foodKey(i.name)===foodKey(ingredient.name)).sort((a,b)=>(shelfLife(a).date??'9999').localeCompare(shelfLife(b).date??'9999') || (a.purchased??'9999').localeCompare(b.purchased??'9999'));
    if(needed===null || needed<=0) return {...row,status:'check',note:'Recipe amount is unknown. Check what you need.',missing:null};
    let uncertain=false, dated=false;
    for(const item of matches) {
      const checkDate=shelfLife(item).date; if(checkDate && checkDate<=date) { dated=true; continue; }
      const amount=remaining.get(item.id); const available=amount==null ? null : convert(amount,item.unit,ingredient.unit);
      if(available===null) { uncertain=true; continue; }
      const take=Math.min(Math.max(0,needed-row.have),available);
      if(take>0) { const deduction=convert(take,ingredient.unit,item.unit)!; row.allocations.push({id:item.id,amount:deduction}); row.have+=take; remaining.set(item.id,amount!-deduction); }
    }
    row.missing=Math.max(0,needed-row.have); if(row.missing<1e-7) row.missing=0;
    row.status=row.missing===0?'have':uncertain||dated?'check':'buy';
    row.note=dated?'A matching batch is due for a freshness check; it is excluded.':uncertain?'Check quantity or units on matching stock.':'';
    return row;
  });
}
export function planKey(rows: MatchRow[]) { return JSON.stringify(rows.map(r=>[r.id,r.status,r.needed,r.allocations])); }
export function amountText(amount: number|null, unit: string) { return amount===null?'Amount unknown':`${Number(amount.toFixed(3))} ${unit || 'item'}`; }
export const pantryCommandSchema=z.discriminatedUnion('type',[
  z.object({type:z.literal('save'),item:stockSchema}),
  z.object({type:z.literal('receiptEdit'),receipt:receiptSchema,confirm:z.boolean()}),
  z.object({type:z.literal('cancelReceipt'),id}),
  z.object({type:z.literal('shopping'),recipeId:id,factor:z.number().positive().max(100),optional:z.boolean()}),
  z.object({type:z.literal('shoppingCheck'),id,bought:z.boolean()}),
  z.object({type:z.literal('clearBought')}),
  z.object({type:z.literal('cook'),id,recipeId:id,factor:z.number().positive().max(100),optional:z.boolean(),plan:z.string().max(200000)}),
]);
export type PantryCommand=z.infer<typeof pantryCommandSchema>;
export function applyPantryCommand(input: Pantry, raw: PantryCommand, recipes: Recipe[]): Pantry {
  const state=structuredClone(input), command=pantryCommandSchema.parse(raw);
  const getRecipe=(id:string)=>{const r=recipes.find(r=>r.id===id && r.profileId===state.profileId && !r.deletedAt); if(!r)throw new Error('Save this recipe before updating pantry or shopping.');return r;};
  if(command.type==='save'){
    const item=command.item, prior=state.items.find(i=>i.id===item.id);
    for(const date of [item.purchased,item.opened,item.frozen]) if(date && date>today())throw new Error('Purchase, preparation and freezing dates cannot be in the future.');
    if(item.purchased&&item.opened&&item.opened<item.purchased)throw new Error('Opened / prepared date cannot be earlier than purchase date.');
    if(item.purchased&&item.frozen&&item.frozen<item.purchased)throw new Error('Frozen date cannot be earlier than purchase date.');
    if(item.receiptId && (!prior || prior.receiptId!==item.receiptId))throw new Error('Receipt links cannot be changed.');
    if(prior) state.items[state.items.indexOf(prior)]={...item,receiptId:prior.receiptId,sourceLine:prior.sourceLine,shop:prior.receiptId?prior.shop:item.shop,createdAt:prior.createdAt}; else state.items.push(item);
  }
  if(command.type==='receiptEdit'){
    const prior=state.receipts.find(r=>r.id===command.receipt.id); if(!prior)throw new Error('Receipt not found.');
    if(prior.status==='added')return input;
    if(prior.status==='reading')throw new Error('Wait for receipt reading to finish.');
    const r:Receipt={...command.receipt,assetId:prior.assetId,hash:prior.hash,text:prior.text,confidence:prior.confidence,createdAt:prior.createdAt,addedAt:null,status:'review' as Receipt['status']};
    if(r.date && r.date>today())throw new Error('Check the receipt date; it cannot be in the future.');
    if(command.confirm){
      if(!r.date || !r.shop.trim())throw new Error('Confirm the shop and purchase date before adding stock.');
      const selected=r.rows.filter(row=>row.included); if(!selected.length)throw new Error('Select at least one grocery item.');
      const ids=new Set(state.items.map(i=>i.id));
      for(const row of selected){if((row.opened&&row.opened<r.date!)||(row.frozen&&row.frozen<r.date!))throw new Error('Preparation and freezing dates cannot be earlier than the receipt date.');if(ids.has(row.id))throw new Error('Duplicate receipt item.');ids.add(row.id);const {included,...item}=row;for(const date of [item.opened,item.frozen])if(date&&date>today())throw new Error('Preparation and freezing dates cannot be in the future.');state.items.push(stockSchema.parse({...item,status:'available',purchased:r.date,shop:r.shop.trim(),receiptId:r.id}));}
      r.status='added';r.addedAt=new Date().toISOString();
    }
    state.receipts[state.receipts.indexOf(prior)]=r;
  }
  if(command.type==='cancelReceipt'){const r=state.receipts.find(r=>r.id===command.id);if(!r || r.status==='added')throw new Error('This receipt cannot be canceled.');r.status='canceled';}
  if(command.type==='shopping'){
    const recipe=getRecipe(command.recipeId), previous=state.shopping.filter(i=>i.recipeId===recipe.id);
    state.shopping=state.shopping.filter(i=>i.recipeId!==recipe.id);
    for(const row of matchRecipe(recipe,state.items,command.factor,command.optional).filter(r=>r.status==='buy'||r.status==='check')){
      const key=recipe.id+':'+row.id, existing=previous.find(i=>i.key===key);
      const value={id:existing?.id??crypto.randomUUID(),key,name:row.name.slice(0,160),amount:row.status==='check'?null:row.missing,unit:row.unit,note:row.status==='check'?row.note||'Check the recipe amount.':'Needed for this recipe',recipeId:recipe.id,recipeTitle:recipe.title,bought:false};
      state.shopping.push(value);
    }
  }
  if(command.type==='shoppingCheck'){const row=state.shopping.find(i=>i.id===command.id);if(!row)throw new Error('Shopping item not found.');row.bought=command.bought;}
  if(command.type==='clearBought')state.shopping=state.shopping.filter(i=>!i.bought);
  if(command.type==='cook'){
    if(state.cooked.some(c=>c.id===command.id))return input;
    const recipe=getRecipe(command.recipeId),rows=matchRecipe(recipe,state.items,command.factor,command.optional);
    if(planKey(rows)!==command.plan)throw new Error('Stock or recipe changed. Reopen Cook recipe to check the latest amounts.');
    for(const row of rows)for(const allocation of row.allocations){
      const item=state.items.find(i=>i.id===allocation.id)!;
      if(item.amount===null||item.amount+1e-7<allocation.amount)throw new Error('Stock changed. Check the pantry again.');
      item.amount=Math.max(0,item.amount-allocation.amount);if(item.amount<1e-7){item.amount=null;item.status='used';}
    }
    state.cooked.push({id:command.id,recipeId:recipe.id,date:new Date().toISOString(),factor:command.factor});
  }
  state.revision++;
  const parsed=pantrySchema.parse(state); assertPantryIntegrity(parsed); return parsed;
}
