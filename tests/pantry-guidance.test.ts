import { describe, expect, it } from 'vitest';
import { ReceiptCameraPermission } from '../electron/camera-permission';
import { addPeriod } from '../src/shared/storage-guidance';
import { newStock, shelfLife, foodKey, matchRecipe, emptyPantry, applyPantryCommand } from '../src/shared/pantry';
import { parseReceipt, guessCategory } from '../src/shared/receipt-parser';
import { blankRecipe, uid } from '../src/shared/model';
import { parseIngredient } from '../src/shared/recipe';

describe('food-specific storage guidance',()=>{
 const item=(name:string)=>({...newStock(name),purchased:'2026-01-31',...guessCategory(name)});
 it('handles calendar months without rolling January 31 into March',()=>{expect(addPeriod('2026-01-31',1,'months')).toBe('2026-02-28');expect(addPeriod('2024-01-31',1,'months')).toBe('2024-02-29');});
 it('estimates dairy without applying milk guidance to plant milk',()=>{expect(shelfLife(item('Milk')).estimated).toBe('2026-02-07');expect(shelfLife(item('Greek yogurt')).estimated).toBe('2026-02-07');expect(shelfLife(item('Coconut milk')).estimated).toBeNull();});
 it('keeps dry and cooked foods distinct',()=>{expect(shelfLife(item('White rice')).estimated).toBe('2027-01-31');expect(shelfLife(item('Cooked rice')).estimated).toBeNull();expect(shelfLife({...item('Cooked rice'),opened:'2026-02-01'}).estimated).toBe('2026-02-04');expect(guessCategory('Chicken broth').category).toBe('other');expect(guessCategory('Egg noodles').category).not.toBe('eggs');});
 it('requires freezing date and labels freezer guidance as quality',()=>{expect(shelfLife({...item('Chicken breast'),storage:'freezer'}).estimated).toBeNull();const life=shelfLife({...item('Chicken breast'),storage:'freezer',frozen:'2026-01-31'});expect(life.estimated).toBe('2026-10-31');expect(life.quality).toBe(true);expect(life.explanation).toContain('Quality');});
 it('does not extend the purchase reminder when produce is cut later',()=>{const life=shelfLife({...item('Spinach'),opened:'2026-02-02'});expect(life.estimated).toBe('2026-02-01');expect(life.explanation).toContain('original');});
 it('uses the shorter cracked-egg window without calling it a new shell-egg lifetime',()=>{expect(shelfLife({...item('Eggs'),opened:'2026-02-01'}).estimated).toBe('2026-02-03');});
 it('keeps package date type and manual reminder separate',()=>{const life=shelfLife({...item('Milk'),labelDate:'2026-02-03',labelKind:'best before',reminder:'2026-03-01'});expect(life.date).toBe('2026-02-03');expect(life.reason).toBe('Package best before');expect(life.estimated).toBe('2026-02-07');});
 it('warns about room-temperature perishables and never estimates their lifetime',()=>{const life=shelfLife({...item('Chicken breast'),storage:'pantry'});expect(life.estimated).toBeNull();expect(life.explanation).toContain('Check storage now');});
});
describe('receipt and ingredient edge cases',()=>{
 it('finds weighed groceries whose price is on the following line and retains both lines',()=>{const r=parseReceipt('ALDI #123\n2026-01-31\nBANANAS\n1.25 lb @ 0.59 0.74\nTOTAL 0.74');expect(r.shop).toBe('ALDI #123');expect(r.rows).toHaveLength(1);expect(r.rows[0].amount).toBe(1.25);expect(r.rows[0].sourceLine).toContain('1.25 lb');});
 it('keeps package counts unknown as mass and preserves food-name qualifiers',()=>{const r=parseReceipt('MARKET\n2 x MILK 6.00');expect(r.rows[0].unit).toBe('pack');expect(foodKey('milk (coconut)')).not.toBe(foodKey('milk'));expect(foodKey('flour, almond')).not.toBe(foodKey('flour'));expect(foodKey('Carrots, peeled and diced')).toBe('carrot');});
 it('leaves invalid OCR quantities unknown instead of dropping the whole receipt',()=>{expect(parseReceipt('MARKET\nMILK 0 L 3.49').rows[0].amount).toBeNull();expect(parseReceipt('MARKET\n2 x RICE 999999 kg 6.00').rows[0].amount).toBeNull();});
 it('does not match unsafe ingredient substitutions or double-spend one batch',()=>{const recipe={...blankRecipe(uid()),ingredients:['100 ml milk','100 ml milk'].map(line=>parseIngredient(line))};const stock={...newStock('milk'),amount:150,unit:'ml' as const};const rows=matchRecipe(recipe,[stock]);expect(rows[1].missing).toBe(50);expect(matchRecipe(recipe,[{...stock,name:'milk (coconut)'}])[0].status).toBe('buy');});
 it('validates dates before mutating inventory',()=>{const pantry=emptyPantry(uid());expect(()=>applyPantryCommand(pantry,{type:'save',item:{...newStock('Rice'),purchased:'2026-01-02',opened:'2026-01-01'}},[])).toThrow(/earlier/);expect(pantry.items).toHaveLength(0);});
});
describe('camera permission boundaries',()=>{
 it('denies media by default and limits explicit access to video in the app main frame',()=>{let now=100;const p=new ReceiptCameraPermission(false,()=>now);expect(p.allows('media',true,true,'nibble://app/',['video'])).toBe(false);p.arm(true);expect(p.allows('media',true,true,'nibble://app/index.html',['video'])).toBe(true);for(const kinds of [['audio'],['video','audio'],[],['unknown']])expect(p.allows('media',true,true,'nibble://app/',kinds)).toBe(false);expect(p.allows('media',true,false,'nibble://app/',['video'])).toBe(false);expect(p.allows('media',false,true,'nibble://app/',['video'])).toBe(false);expect(p.allows('media',true,true,'https://example.com',['video'])).toBe(false);expect(p.allows('media',true,true,'nibble://app.evil/',['video'])).toBe(false);now+=60001;expect(p.allows('media',true,true,'nibble://app/',['video'])).toBe(false);});
 it('revokes access immediately and only permits the exact development origin when configured',()=>{const p=new ReceiptCameraPermission(true);p.arm(true);expect(p.allows('media',true,true,'http://127.0.0.1:5173/',['video'])).toBe(true);expect(p.allows('media',true,true,'http://127.0.0.1:5174/',['video'])).toBe(false);p.arm(false);expect(p.allows('media',true,true,'nibble://app/',['video'])).toBe(false);});
});
