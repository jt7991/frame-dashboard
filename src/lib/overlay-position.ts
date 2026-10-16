import type {OverlayPosition} from './layout';
export interface Rect {left:number;top:number;right:number;bottom:number;width:number;height:number}
// Offsets are percentages of the whole frame, not of the movable region.
export function moveOverlay(start:OverlayPosition,dx:number,dy:number,region:Rect,frame:Rect):OverlayPosition {
  if(frame.width<=0||frame.height<=0)return {...start};
  const clamp=(value:number,min:number,max:number)=>min>max?0:Math.max(min,Math.min(max,value));
  const x=clamp(dx,frame.left-region.left,frame.right-region.right);
  const y=clamp(dy,frame.top-region.top,frame.bottom-region.bottom);
  return {x:Math.round((start.x+x/frame.width*100)*100)/100,y:Math.round((start.y+y/frame.height*100)*100)/100};
}
