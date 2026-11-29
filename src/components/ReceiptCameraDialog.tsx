import { useEffect, useRef, useState } from 'react';
import { Icon, Modal } from './ui';

export function ReceiptCameraDialog({onClose,onCapture}:{onClose:()=>void;onCapture:(file:File)=>Promise<void>}){
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),alive=useRef(true),generation=useRef(0),lock=useRef(false);
 const [phase,setPhase]=useState<'idle'|'starting'|'live'|'photo'>('idle'),[error,setError]=useState(''),[photo,setPhoto]=useState<Blob|null>(null),[preview,setPreview]=useState(''),[busy,setBusy]=useState(false);
 function stop(){generation.current++;stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;void window.nibble.receiptCamera(false).catch(()=>{});}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop();};},[]);
 useEffect(()=>{if(!photo){setPreview('');return;}const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url);},[photo]);
 async function start(){
  if(lock.current)return;lock.current=true;setError('');setPhoto(null);setPhase('starting');const request=++generation.current;
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('A camera is not available here. Upload a receipt photo instead.');
   await window.nibble.receiptCamera(true);
   if(!alive.current||request!==generation.current){await window.nibble.receiptCamera(false);return;}
   const next=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
   if(!alive.current||request!==generation.current){next.getTracks().forEach(t=>t.stop());return;}
   stream.current=next;if(video.current){video.current.srcObject=next;await video.current.play();}if(alive.current)setPhase('live');
  }catch(e){stop();if(alive.current){setPhase('idle');setError(e&&typeof e==='object'&&'name' in e&&e.name==='NotAllowedError'?'Camera permission was declined. Allow camera access in your device settings, or upload a photo.':e&&typeof e==='object'&&'name' in e&&e.name==='NotFoundError'?'No camera found. Upload a photo taken with your phone.':e instanceof Error?e.message:'Could not open the camera. Upload a photo instead.');}}
  finally{lock.current=false;}
 }
 async function capture(){
  if(lock.current||!video.current)return;lock.current=true;setError('');
  try{
   const v=video.current;if(!v.videoWidth||!v.videoHeight)throw new Error('The camera is still warming up. Try again in a moment.');
   const canvas=document.createElement('canvas'),scale=Math.min(1,2400/Math.max(v.videoWidth,v.videoHeight));canvas.width=Math.round(v.videoWidth*scale);canvas.height=Math.round(v.videoHeight*scale);
   const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not take the photo. Try uploading an image.');ctx.drawImage(v,0,0,canvas.width,canvas.height);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Could not capture the photo.')),'image/jpeg',.92));
   if(!alive.current)return;setPhoto(blob);setPhase('photo');stop();
  }catch(e){setError(e instanceof Error?e.message:'Photo failed.');}finally{lock.current=false;}
 }
 async function usePhoto(){if(!photo||lock.current)return;lock.current=true;setBusy(true);setError('');try{await onCapture(new File([photo],'receipt-camera.jpg',{type:'image/jpeg'}));onClose();}catch(e){setError(e instanceof Error?e.message:'Could not read the photo. Try again.');}finally{lock.current=false;if(alive.current)setBusy(false);}}
 return <Modal title="Photograph a receipt" onClose={()=>{if(!busy){stop();onClose();}}} wide><div className="receipt-camera">
  <p>Fit the full receipt in the frame with clear lighting. The camera is used only here, without audio. Photos are read on your device.</p>
  <div className="camera-stage"><video ref={video} autoPlay muted playsInline hidden={phase==='photo'||phase==='idle'} aria-label="Receipt camera preview"/>{preview&&phase==='photo'&&<img src={preview} alt="Receipt photo to review"/>}{phase==='idle'&&<div className="camera-placeholder"><Icon name="camera" size={46}/><p>Your camera stays off until you start it.</p></div>}</div>
  {phase==='starting'&&<p role="status">Waiting for camera access…</p>}{error&&<p className="notice pantry-error" role="alert">{error}</p>}
  <div className="dialog-footer"><button className="secondary" disabled={busy} onClick={()=>{stop();onClose();}}>Cancel</button>{phase==='idle'&&<button className="primary" onClick={()=>void start()}>Start camera</button>}{phase==='live'&&<button className="primary" onClick={()=>void capture()}>Take photo</button>}{phase==='photo'&&<><button className="secondary" disabled={busy} onClick={()=>void start()}>Retake photo</button><button className="primary" disabled={busy} onClick={()=>void usePhoto()}>{busy?'Preparing receipt…':'Use this receipt photo'}</button></>}</div>
 </div></Modal>;
}
