import { newStock, dateSchema, type Receipt, type Stock } from './pantry';
export function guessCategory(name:string): Pick<Stock,'category'|'storage'> {
 const n=name.toLowerCase();
 if(/\b(canned|dried|powder|stock|broth|sauce|noodles|vegan|plant based)\b/.test(n))return {category:'other',storage:'pantry'};
 if(/\b(hard boiled|hard cooked) eggs?\b/.test(n))return {category:'hard-cooked eggs',storage:'fridge'};
 if(/\b(cooked|roasted|rotisserie|leftover)\b/.test(n))return {category:'leftovers',storage:'fridge'};
 if(/\bbacon\b/.test(n))return {category:'bacon',storage:'fridge'};
 if(/\bhot dogs?\b/.test(n))return {category:'hot dogs',storage:'fridge'};
 if(/\b(deli|luncheon)\b/.test(n))return {category:'deli meat',storage:'fridge'};
 if(/\b(ground|mince|hamburger)\b/.test(n))return {category:'ground meat',storage:'fridge'};
 if(/\b(chicken|turkey|poultry)\b/.test(n))return {category:'raw poultry',storage:'fridge'};
 if(/\b(beef|steak|pork|lamb)\b/.test(n))return {category:'fresh meat',storage:'fridge'};
 if(/\b(salmon|fish|cod|tilapia|trout)\b/.test(n))return {category:'fish',storage:'fridge'};
 if(/\beggs?\b/.test(n))return {category:'eggs',storage:'fridge'};
 if(/\b(milk|yogurt|cheese|butter|buttermilk|ricotta|brie|parmesan|cheddar|sour cream)\b/.test(n))return {category:'dairy',storage:'fridge'};
 if(/\b(onions?|potatoes?|sweet potatoes?|tomatoes?|bananas?)\b/.test(n))return {category:'produce',storage:'pantry'};
 if(/\b(carrots?|lettuce|spinach|strawberries|blueberries|raspberries|blackberries|berries|broccoli|celery|beets?|radishes?|parsnips?|turnips?|corn|cucumbers?|eggplant|chard|collards?|parsley|cilantro|peas|peppers?|zucchini)\b/.test(n))return {category:'produce',storage:'fridge'};
 if(/\b(rice|pasta|flour|sugar|beans|oil|oats|oatmeal|cornmeal|salt|spaghetti|macaroni)\b/.test(n))return {category:'dry goods',storage:'pantry'};
 return {category:'other',storage:'pantry'};
}
const cleanDate=(y:number,m:number,d:number)=>{if(y<100)y+=2000; const s=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;return dateSchema.safeParse(s).success?s:null;};
export function receiptDates(text:string): string[] {
 const dates=new Set<string>();
 for(const m of text.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)){const d=cleanDate(+m[1],+m[2],+m[3]);if(d)dates.add(d);}
 for(const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/g)){
   for(const [month,day] of [[+m[1],+m[2]],[+m[2],+m[1]]]){const d=cleanDate(+m[3],month,day);if(d)dates.add(d);}
 }
 const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
 for(const m of text.matchAll(/\b([a-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2})\b/gi)){const i=months.indexOf(m[1].toLowerCase().slice(0,3));const d=i<0?null:cleanDate(+m[3],i+1,+m[2]);if(d)dates.add(d);}
 for(const m of text.matchAll(/\b(\d{1,2})\s+([a-z]{3,9})\s+(20\d{2})\b/gi)){const i=months.indexOf(m[2].toLowerCase().slice(0,3));const d=i<0?null:cleanDate(+m[3],i+1,+m[1]);if(d)dates.add(d);}
 return [...dates].slice(0,10);
}
export function parseReceipt(text:string): Pick<Receipt,'shop'|'date'|'dateOptions'|'rows'> {
 const lines=text.slice(0,100000).split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
 const dateOptions=receiptDates(text),date=dateOptions.length===1?dateOptions[0]:null;
 const shop=lines.slice(0,6).find(l=>/[a-z]{3}/i.test(l)&&!/[@:/]|\b(receipt|welcome|thank|tel|phone|www|cashier|register|street|road|avenue)\b|\d[.,]\d{2}|\d{4}-\d{2}-\d{2}|\d{3}[- ]\d{3}/i.test(l))?.slice(0,160)??'';
 const rows:Receipt['rows']=[];
 const skip=/\b(sub\s*total|total|tax|gst|hst|vat|change|cash|credit|debit|visa|mastercard|payment|balance|discount|coupon|savings|tender|refund|return|void|deposit|loyalty|member|points|phone|tel|cashier|register|transaction|auth|terminal|receipt|thank|welcome|address)\b/i;
 for(let index=0;index<lines.length;index++){
   const line=lines[index];
   if(skip.test(line)||/^-|\s-\s*\d/.test(line)||!/[a-z]{2}/i.test(line))continue;
   const next=lines[index+1]??'';
   const weight=next.match(/^(\d+(?:\.\d+)?)\s*(kg|g|lb|oz)\s*[@xX]/i);
   const price=line.match(/\s+[$£€]?\s*(\d+[.,]\d{2})\s*[A-Z*]?$/);
   if(!price&&!weight)continue;
   let name=(price?line.slice(0,price.index):line).replace(/^\d{5,}\s+/,'').replace(/\s+/g,' ').trim();
   if(name.length<2 || name===shop || /\b(street|road|avenue|www|http)\b/i.test(name))continue;
   let amount:number|null=null,unit:Stock['unit']='item';
   const size=name.match(/\b(\d+(?:\.\d+)?)\s*(kg|g|oz|lb|ml|l|ct|count)\b/i);
   if(size){amount=+size[1];const u=size[2].toLowerCase();unit=u==='ct'||u==='count'?'item':u as Stock['unit'];name=name.replace(size[0],'').trim();}
   const count=name.match(/^(\d+)\s*[xX]\s+/);if(count){if(amount!==null)amount*=+count[1];else{amount=+count[1];unit='pack';}name=name.slice(count[0].length);}
   if(weight){amount=+weight[1];unit=weight[2].toLowerCase() as Stock['unit'];index++;}
   const counts=next.match(/^(\d+)\s*[@xX]\s*[$£€]?\d/);if(counts&&!weight){if(amount!==null)amount*=+counts[1];else{amount=+counts[1];unit='pack';}index++;}
   const aliases:Record<string,string>={'BNLS CHKN BRST':'Chicken breast','CHKN BRST':'Chicken breast','GRND BEEF':'Ground beef','ORG CARROTS':'Carrots','BANANAS':'Bananas','EGGS':'Eggs'};
   name=aliases[name.toUpperCase()]??name.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
   if(!/[a-z]{2}/i.test(name))continue;
   if(amount!==null&&(!Number.isFinite(amount)||amount<=0||amount>1000000))amount=null;
   const nonfood=/^(shopping |paper |plastic )?bag$/i.test(name)||/\b(soap|detergent|shampoo|bleach|towel|tissue|toilet|battery|batteries|pet|dog|cat|foil|cleaner)\b/i.test(name);
   const base=newStock(name.slice(0,160));
   rows.push({...base,...guessCategory(name),amount,unit,purchased:date,sourceLine:(line+(weight||counts?' / '+next:'')).slice(0,1000),shop,notes:amount===null?'Receipt did not establish a quantity. Check the package.':'Check the detected quantity and package size.',included:!nonfood});
   if(rows.length>=300)break;
 }
 return {shop,date,dateOptions,rows};
}
