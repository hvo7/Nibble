import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, existsSync } from 'node:fs';
import os from 'node:os';import path from 'node:path';import sharp from 'sharp';
const mocked=vi.hoisted(()=>({recognize:vi.fn(),terminate:vi.fn().mockResolvedValue(undefined)}));
vi.mock('electron',()=>({nativeImage:{},app:{isPackaged:false,getAppPath:()=>process.cwd()}}));
vi.mock('../electron/ocr-model',()=>({localOcrOptions:()=>({})}));
vi.mock('tesseract.js',()=>({createWorker:vi.fn(async()=>mocked)}));
import { Store } from '../electron/database';import { MediaStore } from '../electron/media';import { ReceiptService } from '../electron/receipts';import { uid } from '../src/shared/model';
let store:Store,media:MediaStore,service:ReceiptService,owner:string,bytes:Buffer;
beforeEach(async()=>{vi.clearAllMocks();store=new Store(mkdtempSync(path.join(os.tmpdir(),'receipt-service-')));await store.open();owner=uid();store.saveProfile({id:owner,name:'Kitchen',units:'metric',avatar:'',createdAt:''});media=new MediaStore(store);service=new ReceiptService(store,media,()=>{});bytes=await sharp({create:{width:500,height:1000,channels:3,background:'white'}}).png().toBuffer();});
afterEach(async()=>{service.cancelAll();await vi.waitFor(()=>expect(service.busy).toBe(false));store.close();});
describe('receipt lifecycle with real persistence and substituted OCR worker',()=>{
 it('retains the source through OCR failure, retries the same receipt, and adds only after review',async()=>{
  mocked.recognize.mockRejectedValueOnce(new Error('OCR unavailable')).mockResolvedValue({data:{text:'MARKET\n2026-01-31\nMILK 1 L 3.49',confidence:91}});
  const id=await service.start(owner,'receipt.png',bytes);await vi.waitFor(()=>expect(store.pantry(owner).receipts[0].status).toBe('failed'));await vi.waitFor(()=>expect(service.busy).toBe(false));
  const first=store.pantry(owner).receipts[0];expect(existsSync(media.file(first.assetId))).toBe(true);expect(store.pantry(owner).items).toEqual([]);
  service.retry(owner,id);await vi.waitFor(()=>expect(store.pantry(owner).receipts[0].status).toBe('review'));const p=store.pantry(owner);expect(p.receipts).toHaveLength(1);expect(p.receipts[0].assetId).toBe(first.assetId);expect(p.items).toHaveLength(0);
  const result=store.changePantry(owner,p.revision,{type:'receiptEdit',receipt:p.receipts[0],confirm:true});expect(result.items[0]).toMatchObject({shop:'MARKET',purchased:'2026-01-31',amount:1,unit:'l'});
 });
 it('cancels pending OCR without adding stock and ignores late results',async()=>{
  let finish!:(x:unknown)=>void;mocked.recognize.mockReturnValue(new Promise(r=>finish=r));
  const id=await service.start(owner,'receipt.png',bytes);await vi.waitFor(()=>expect(mocked.recognize).toHaveBeenCalled());
  const p=store.pantry(owner);store.changePantry(owner,p.revision,{type:'cancelReceipt',id});service.cancel(id);await vi.waitFor(()=>expect(service.busy).toBe(false));
  finish({data:{text:'MARKET\n2026-01-31\nEGGS 12 CT 3.99',confidence:90}});await Promise.resolve();expect(store.pantry(owner).receipts[0].status).toBe('canceled');expect(store.pantry(owner).items).toEqual([]);expect(mocked.terminate).toHaveBeenCalled();
 });
 it('serializes simultaneous uploads and refuses cross-profile retry',async()=>{
  mocked.recognize.mockReturnValue(new Promise(()=>{}));const first=service.start(owner,'one.png',bytes);await expect(service.start(owner,'two.png',bytes)).rejects.toThrow(/Finish or cancel/);const id=await first;service.cancel(id);await vi.waitFor(()=>expect(service.busy).toBe(false));
  const other=uid();store.saveProfile({id:other,name:'Other',units:'metric',avatar:'',createdAt:''});expect(()=>service.retry(other,id)).toThrow();expect(store.pantry(other).receipts).toEqual([]);
 });
});
