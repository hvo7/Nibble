import type { Stock } from './pantry';
// Curated offline guidance, checked 2026-10-26. Exact names avoid unsafe substitutions.
export const storageSources = {
 cold:'https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts',
 produce:'https://extension.umaine.edu/food-health/2025/05/29/storing-and-washing-fresh-fruits-and-vegetables/',
 dairy:'https://ask.fsis.usda.gov/article/How-long-can-you-keep-dairy-products-like-yogurt-milk-and-cheese-in-the-refrigerator',
 cupboard:'https://extension.usu.edu/tooele/files/Cupboard_Storage-KSU_Ext.pdf',
};
type Rule={min:number;max:number;period:'days'|'months';basis:'purchased'|'opened'|'frozen';source:string;quality:boolean;condition:string};
export function storageRule(item:Stock,name:string):Rule|null {
 const days=(min:number,max:number,source=storageSources.cold,basis:Rule['basis']='purchased',quality=false):Rule=>({min,max,period:'days',basis,source,quality,condition:'Refrigerated continuously at 4°C / 40°F or below.'});
 const months=(min:number,max:number,source:string,basis:Rule['basis'],condition:string):Rule=>({min,max,period:'months',basis,source,quality:true,condition});
 if(item.storage==='freezer'){
  const ranges:Partial<Record<Stock['category'],[number,number]>>={'raw poultry':[9,12],'ground meat':[3,4],'fresh meat':[4,12],fish:[2,3],leftovers:[2,6],bacon:[1,1],'raw sausage':[1,2],'deli meat':[1,2],'hot dogs':[1,2]};
  const range=ranges[item.category];return range?months(...range,storageSources.cold,'frozen','Quality only, continuously frozen at -18°C / 0°F. Freezing does not rescue spoiled food.'):null;
 }
 if(item.storage==='pantry'){
  if(item.category==='dry goods'){
   const ranges:Record<string,[number,number]>={flour:[6,8],'white flour':[6,8],'white rice':[12,24],'brown rice':[6,6],'dry pasta':[12,24],pasta:[12,24],spaghetti:[12,24],macaroni:[12,24],'egg noodles':[6,6],oats:[6,6],oatmeal:[6,6],cornmeal:[6,8],'dried beans':[12,12],'dry beans':[12,12],'dried peas':[12,12]};
   const range=ranges[name];return range?months(...range,storageSources.cupboard,'purchased','Quality reminder for dry food in a cool, dry cupboard; seal tightly after opening. Follow earlier package instructions.'):null;
  }
  if(item.category==='produce'&&!item.opened){const ranges:Record<string,[number,number]>={onion:[14,14],potato:[14,28],'sweet potato':[7,14]};const range=ranges[name];return range?{...days(...range,storageSources.cupboard,'purchased',true),condition:'Whole, uncut produce in a cool, dry, dark place.'}:null;}
  return null;
 }
 const ranges:Partial<Record<Stock['category'],[number,number]>>={'raw poultry':[1,2],'ground meat':[1,2],'fresh meat':[3,5],fish:[1,3],eggs:[21,35],'hard-cooked eggs':[7,7],leftovers:[3,4],bacon:[7,7],'raw sausage':[1,2]};
 if(item.category==='eggs'&&item.opened)return days(2,4,storageSources.cold,'opened');
 if(ranges[item.category])return days(...ranges[item.category]!,storageSources.cold,['leftovers','hard-cooked eggs'].includes(item.category)?'opened':'purchased');
 if(item.category==='deli meat')return item.opened?days(3,5,storageSources.cold,'opened'):days(14,14);
 if(item.category==='hot dogs')return item.opened?days(7,7,storageSources.cold,'opened'):days(14,14);
 if(item.category==='dairy'){
  const ranges:Record<string,[number,number]>={milk:[7,7],'whole milk':[7,7],'skim milk':[7,7],'2 milk':[7,7],'2 percent milk':[7,7],buttermilk:[14,14],yogurt:[7,14],'greek yogurt':[7,14],'sour cream':[7,21],'cottage cheese':[7,7],ricotta:[7,7],brie:[7,7]};
  if(['cheddar','cheddar cheese','swiss cheese','parmesan','parmesan cheese'].includes(name))return item.opened?days(21,28,storageSources.dairy,'opened'):months(6,6,storageSources.dairy,'purchased','Unopened hard cheese, refrigerated at 4°C / 40°F or below.');
  return ranges[name]?days(...ranges[name],storageSources.dairy):null;
 }
 if(item.category==='produce'){
  if(item.opened)return days(3,4,storageSources.produce,'opened');
  const ranges:Record<string,[number,number]>={carrot:[7,14],beet:[7,14],parsnip:[7,14],radish:[7,14],turnip:[7,14],broccoli:[3,5],strawberry:[2,3],blueberry:[2,3],raspberry:[2,3],blackberry:[2,3],lettuce:[5,7],spinach:[1,2],chard:[2,3],collard:[4,5],corn:[1,2],cucumber:[7,7],eggplant:[1,2],parsley:[2,3],cilantro:[2,3],'green beans':[3,3],peas:[2,3],'bell pepper':[14,14],zucchini:[2,3],'summer squash':[2,3]};
  return ranges[name]?days(...ranges[name],storageSources.produce,'purchased',true):null;
 }
 return null;
}
export function addPeriod(date:string,count:number,unit:Rule['period']){
 const value=new Date(date+'T12:00:00Z');
 if(unit==='days')value.setUTCDate(value.getUTCDate()+count);
 else{const day=value.getUTCDate();value.setUTCDate(1);value.setUTCMonth(value.getUTCMonth()+count);const last=new Date(Date.UTC(value.getUTCFullYear(),value.getUTCMonth()+1,0)).getUTCDate();value.setUTCDate(Math.min(day,last));}
 return value.toISOString().slice(0,10);
}
