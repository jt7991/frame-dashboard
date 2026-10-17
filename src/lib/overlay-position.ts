import type {OverlayPosition} from './layout';
export interface Rect {left:number;top:number;right:number;bottom:number;width:number;height:number}
// Offsets are percentages of the whole frame, not of the movable region.
export function moveOverlay(start:OverlayPosition,dx:number,dy:number,region:Rect,frame:Rect):OverlayPosition {
  if(frame.width<=0||frame.height<=0)return {...start};
  const clamp=(value:number,min:number,max:number)=>min>max?0:Math.max(min,Math.min(max,value));
  const x=clamp(dx,frame.left-region.left,frame.right-region.right);
  const y=clamp(dy,frame.top-region.top,frame.bottom-region.bottom);
  return {...start,x:Math.round((start.x+x/frame.width*100)*100)/100,y:Math.round((start.y+y/frame.height*100)*100)/100};
}
export function resizeOverlay(start:OverlayPosition,dx:number,dy:number,region:Rect,frame:Rect,anchorRight=false,anchorBottom=false):OverlayPosition {
  if(region.width<=0||region.height<=0||frame.width<=0||frame.height<=0)return {...start};
  const current=start.scale ?? 1;
  const factor=1+(dx*region.width+dy*region.height)/(region.width**2+region.height**2);
  const limit=Math.min(2,current*(frame.right-region.left)/region.width,current*(frame.bottom-region.top)/region.height);
  const scale=Math.round(Math.max(.35,Math.min(limit,current*factor))*1000)/1000;
  const growth=scale/current-1;
  // Counter the surrounding flex layout's right/bottom anchoring so the resize
  // gesture keeps its top-left corner stationary.
  return {...start,scale,
    x:Math.round((start.x+(anchorRight?region.width*growth/frame.width*100:0))*100)/100,
    y:Math.round((start.y+(anchorBottom?region.height*growth/frame.height*100:0))*100)/100};
}
