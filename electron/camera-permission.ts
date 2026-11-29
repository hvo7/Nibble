/** Short-lived, explicit video-only access in the application's own main frame. */
export class ReceiptCameraPermission {
 private until=0;
 constructor(private dev=false,private now=()=>Date.now()){}
 arm(enabled:boolean){this.until=enabled?this.now()+60000:0;}
 allows(permission:string,ownWindow:boolean,mainFrame:boolean,url:string,media:string[]){
  if(!ownWindow||!mainFrame||this.now()>=this.until||permission!=='media'||media.length!==1||media[0]!=='video')return false;
  try{const u=new URL(url);return u.protocol==='nibble:'&&u.hostname==='app'&&!u.port || this.dev&&u.origin==='http://127.0.0.1:5173';}catch{return false;}
 }
}
