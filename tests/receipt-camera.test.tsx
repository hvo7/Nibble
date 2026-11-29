// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ReceiptCameraDialog } from '../src/components/ReceiptCameraDialog';
let root:Root,stop:Mock<()=>void>,getUserMedia:Mock<(...args:unknown[])=>Promise<unknown>>,permission:Mock<(enabled:boolean)=>Promise<void>>,capture:Mock<(file:File)=>Promise<void>>,close:Mock<()=>void>;
const click=async(text:string)=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===text)!;expect(b).toBeTruthy();await act(async()=>b.click());};
beforeEach(async()=>{
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});document.body.innerHTML='<div id="test"></div>';
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){};
 stop=vi.fn();getUserMedia=vi.fn().mockResolvedValue({getTracks:()=>[{stop}]});Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia}});
 vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();Object.defineProperties(HTMLVideoElement.prototype,{videoWidth:{get:()=>1920,configurable:true},videoHeight:{get:()=>1080,configurable:true}});
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:vi.fn()} as unknown as CanvasRenderingContext2D);
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(fn=>fn(new Blob(['jpeg'],{type:'image/jpeg'})));
 URL.createObjectURL=vi.fn(()=> 'blob:receipt');URL.revokeObjectURL=vi.fn();permission=vi.fn().mockResolvedValue(undefined);capture=vi.fn().mockResolvedValue(undefined);close=vi.fn();
 window.nibble={receiptCamera:permission} as unknown as typeof window.nibble;
 root=createRoot(document.getElementById('test')!);await act(async()=>root.render(<ReceiptCameraDialog onClose={close} onCapture={capture}/>));
});
afterEach(async()=>{await act(async()=>root.unmount());vi.restoreAllMocks();});
describe('receipt camera lifecycle',()=>{
 it('starts only after a click, captures silently and requires confirmation before OCR',async()=>{
  expect(getUserMedia).not.toHaveBeenCalled();await click('Start camera');expect(permission).toHaveBeenCalledWith(true);expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({audio:false}));
  await click('Take photo');expect(stop).toHaveBeenCalled();expect(permission).toHaveBeenLastCalledWith(false);expect(capture).not.toHaveBeenCalled();expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:receipt');
  await click('Use this receipt photo');expect(capture).toHaveBeenCalledTimes(1);expect(capture.mock.calls[0][0].type).toBe('image/jpeg');expect(close).toHaveBeenCalled();
 });
 it('retains the photo when saving fails and permits retry',async()=>{await click('Start camera');await click('Take photo');capture.mockRejectedValueOnce(new Error('Disk full'));await click('Use this receipt photo');expect(document.body.textContent).toContain('Disk full');expect(close).not.toHaveBeenCalled();expect(document.querySelector('img')).not.toBeNull();await click('Use this receipt photo');expect(close).toHaveBeenCalledTimes(1);});
 it('explains denied permission without reading or uploading anything',async()=>{getUserMedia.mockRejectedValue(new DOMException('Denied','NotAllowedError'));await click('Start camera');expect(document.body.textContent).toContain('Camera permission was declined');expect(capture).not.toHaveBeenCalled();expect(permission).toHaveBeenLastCalledWith(false);});
 it('stops a late camera grant after the dialog has unmounted',async()=>{let resolve!:(v:unknown)=>void;getUserMedia.mockReturnValue(new Promise(r=>resolve=r));await click('Start camera');await act(async()=>root.unmount());await act(async()=>resolve({getTracks:()=>[{stop}]}));expect(stop).toHaveBeenCalledTimes(1);expect(capture).not.toHaveBeenCalled();});
});
