import { app } from 'electron';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { localOcrOptions } from './ocr-model';
import { withAbort } from '../src/shared/ocr-result';
import { parseReceipt } from '../src/shared/receipt-parser';
import type { Receipt } from '../src/shared/pantry';
import { Store } from './database';
import { MediaStore } from './media';

export async function normalizeReceipt(bytes: Buffer) {
 if(!bytes.length || bytes.length>12*1024*1024)throw new Error('Choose a JPG, PNG or WebP receipt under 12 MB.');
 const options={limitInputPixels:40000000,failOn:'error' as const};
 const meta=await sharp(bytes,options).metadata();
 if(!['jpeg','png','webp'].includes(meta.format??'') || (meta.pages??1)>1 || !meta.width || !meta.height || meta.width<100 || meta.height<100)throw new Error('Use a readable, single-image JPG, PNG or WebP receipt.');
 return sharp(bytes,options).rotate().resize({width:2200,height:10000,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).png().toBuffer();
}
export async function recognizeReceipt(bytes: Buffer, directory: string, cache: string, signal: AbortSignal) {
 let worker:Worker|undefined;
 const timed=AbortSignal.any([signal,AbortSignal.timeout(120000)]);
 const stop=()=>{void worker?.terminate().catch(()=>{});};timed.addEventListener('abort',stop,{once:true});
 try{
  const loading=createWorker('eng',1,localOcrOptions(directory,cache));
  void loading.then(w=>{if(timed.aborted)return w.terminate();}).catch(()=>{});
  worker=await withAbort(loading,timed);
  const {data}=await withAbort(worker.recognize(bytes),timed);timed.throwIfAborted();
  return {text:data.text.slice(0,100000),confidence:Math.max(0,Math.min(100,data.confidence))};
 } finally {timed.removeEventListener('abort',stop);await worker?.terminate().catch(()=>{});}
}
export class ReceiptService {
 private running=new Map<string,AbortController>();
 private accepting=false;
 constructor(private store:Store,private media:MediaStore,private changed:()=>void){}
 get busy(){return this.accepting||this.running.size>0;}
 private assertIdle(){if(this.busy||this.store.snapshot().jobs.some(j=>j.status==='running'))throw new Error('Finish or cancel the current receipt or recipe import first.');}
 async start(profileId:string,name:string,bytes:Buffer){
  this.store.assertProfile(profileId);this.assertIdle();this.accepting=true;
  try{
   const hash=createHash('sha256').update(bytes).digest('hex');
   const existing=this.store.pantry(profileId).receipts.find(r=>r.hash===hash);if(existing)return existing.id;
   if(this.store.pantry(profileId).receipts.length>=2000)throw new Error('This kitchen has reached the receipt limit. Create a new kitchen profile.');
   const png=await normalizeReceipt(bytes),asset=this.media.saveReceiptPng(png,name,profileId);
   const receipt:Receipt={id:crypto.randomUUID(),assetId:asset.id,hash,status:'reading',shop:'',date:null,dateOptions:[],text:'',confidence:null,error:'',rows:[],createdAt:new Date().toISOString(),addedAt:null};
   this.store.updatePantry(profileId,p=>{p.receipts.push(receipt);return p;});this.changed();this.run(profileId,receipt);return receipt.id;
  }finally{this.accepting=false;}
 }
 retry(profileId:string,id:string){
  this.assertIdle();const receipt=this.store.pantry(profileId).receipts.find(r=>r.id===id);if(!receipt||!['failed','canceled'].includes(receipt.status))throw new Error('Only failed or canceled receipts can be retried.');
  this.store.updatePantry(profileId,p=>{const r=p.receipts.find(r=>r.id===id)!;r.status='reading';r.error='';return p;});this.changed();this.run(profileId,receipt);
 }
 cancel(id:string){this.running.get(id)?.abort();}
 cancelAll(){for(const controller of this.running.values())controller.abort();}
 private run(profileId:string,receipt:Receipt){
  const controller=new AbortController();this.running.set(receipt.id,controller);
  const languageRoot=app.isPackaged?path.join(process.resourcesPath,'ocr'):process.env.NIBBLE_CHANNEL==='staging'?path.resolve(app.getAppPath(),'..','ocr-assets'):path.join(app.getAppPath(),'dist-electron','ocr');
  void (async()=>{
   try{
    const result=await recognizeReceipt(readFileSync(this.media.file(receipt.assetId)),languageRoot,path.join(this.store.directory,'receipt-ocr-cache'),controller.signal);
    const parsed=parseReceipt(result.text);
    this.store.updatePantry(profileId,p=>{const r=p.receipts.find(r=>r.id===receipt.id)!;if(r.status==='reading')Object.assign(r,result,parsed,{status:'review',error:parsed.rows.length?'':'No grocery lines detected. Add rows manually while viewing the original receipt.'});return p;});
   }catch(error){
    this.store.updatePantry(profileId,p=>{const r=p.receipts.find(r=>r.id===receipt.id)!;if(r.status==='reading'){r.status=controller.signal.aborted?'canceled':'failed';r.error=controller.signal.aborted?'Receipt reading canceled. No stock was added.':error instanceof Error?error.message.slice(0,1000):'Could not read this receipt.';}return p;});
   }finally{this.running.delete(receipt.id);this.changed();}
  })();
 }
}
