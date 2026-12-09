import {t} from "./language.js";

export function setupCamera(importPhoto){
  const get=id=>document.getElementById(id);
  const dialog=get("camera-dialog"),video=get("camera-preview"),capture=get("take-photo");
  let session=0,stream=null;
  function stop(){
    session++;
    if(stream)for(const track of stream.getTracks())track.stop();
    stream=null;video.srcObject=null;video.hidden=true;capture.disabled=true;
  }
  function message(key){get("camera-status").textContent=t(key);}
  get("upload-outline").onclick=async ()=>{
    stop();const request=session;
    message("Allow camera access to photograph your drawing.");dialog.showModal();
    try{
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1600}},audio:false});
      if(request!==session||!dialog.open){media.getTracks().forEach(track=>track.stop());return;}
      stream=media;video.srcObject=media;video.hidden=false;
      await video.play();
      if(request!==session||!dialog.open)return;
      capture.disabled=false;message("");
    }catch{
      if(request!==session||!dialog.open)return;
      stop();message("Camera unavailable. Choose a photo from your device.");
    }
  };
  get("close-camera").onclick=()=>dialog.close();
  dialog.addEventListener("close",stop);
  window.addEventListener("pagehide",stop);
  get("choose-file").onclick=()=>{dialog.close();get("image-file").click();};
  capture.onclick=()=>{
    if(!video.videoWidth||!video.videoHeight)return;
    capture.disabled=true;
    const frame=document.createElement("canvas");
    const scale=Math.min(1,2000/Math.max(video.videoWidth,video.videoHeight));
    frame.width=Math.round(video.videoWidth*scale);frame.height=Math.round(video.videoHeight*scale);
    frame.getContext("2d").drawImage(video,0,0,frame.width,frame.height);
    const request=session;
    frame.toBlob(blob=>{
      if(request!==session||!dialog.open)return;
      if(!blob){capture.disabled=false;message("Camera unavailable. Choose a photo from your device.");return;}
      dialog.close();importPhoto(blob);
    },"image/jpeg",.94);
  };
}
