import { fmtTime } from '../app/context';

/** Cockpit-only surface. The large values are readable without leaning into the screen. */
export function instruments(c:CanvasRenderingContext2D, d:Record<string,any>, combat:boolean,
  radar:HTMLCanvasElement, message:string, menu:string) {
  const white='#f7feff', ice='#7bf4ff', gold='#ffbf64', mint='#59ffd2';
  const ink=c.createLinearGradient(0,0,0,512);
  ink.addColorStop(0,'#123449'); ink.addColorStop(.6,'#031421'); ink.addColorStop(1,'#071f2d');
  c.fillStyle=ink; c.fillRect(0,0,1024,512);
  const text=(v:string,x:number,y:number,size:number,w:number,col=white)=>{
    c.fillStyle=col; c.font='700 '+size+'px "Saira Condensed",sans-serif';
    c.fillText(v,x,y,w);
  };
  const bar=(x:number,y:number,w:number,h:number,col:string)=>{
    c.fillStyle=col; c.fillRect(x,y,w,h);
  };
  c.save(); c.textBaseline='middle'; c.textAlign='left';
  for (let y=20;y<400;y+=24) bar(0,y,1024,1,'#8feaff13');
  bar(0,0,1024,6,ice); bar(0,500,1024,4,'#397392');
  const speed=String(Math.round(d.speed*3.6)).padStart(3,'0');
  c.save(); c.transform(1,0,-.11,1,0,0);
  text(speed,40,124,220,285); c.restore();
  text('KM/H',306,172,38,90,ice);
  const mode=d.boosting?'SURGE':d.grind?'WALL RIDE':d.drift?'DRIFT':d.draft?'DRAFT':'BOOST';
  text(mode,30,317,45,220,ice);
  text(Math.round(100*d.boost)+'%',280,317,45,110);
  for(let i=0;i<24;i++){
    const h=12+i*1.8;
    bar(32+i*15,275-h,11,h,i<Math.round(24*d.boost)?d.boosting?white:ice:'#214357');
  }
  bar(408,30,3,320,'#326681');
  const number=combat?String(d.rivals):d.solo?fmtTime(d.time):'P'+d.place+' / '+d.field;
  text(combat?'RIVALS':d.solo?'TIME':'POSITION',434,49,38,210,ice);
  text(number,434,124,96,205,gold);
  text(combat?'WALL':d.lapLabel.startsWith('LAP')?'LAP':'PROGRESS',434,222,38,205,ice);
  text(combat?(d.wall<60?Math.round(d.wall)+' M':'CLEAR'):d.lapLabel.replace('LAP ',''),434,297,78,212,combat&&d.wall<20?gold:white);
  c.drawImage(radar,662,14,348,348);
  // Prioritise imminent collision information over normal ability/contract status.
  const warning=d.incoming&&!(combat&&d.wall<12)?d.incoming:combat?(d.wall<12?'TURN NOW':d.wall<28?'WALL AHEAD':d.shrinking?'BOUNDARY CLOSING':'')
    :d.elim!==undefined?'CUT IN '+Math.ceil(d.elim)+'s'+(d.place===d.active?' · LAST':''):d.storm?'STORM CELL':'';
  const ready=d.wallMax&&d.pulse<=0;
  const ability=d.power?String(d.power).toUpperCase():d.integrity!==undefined?'INTEGRITY '+d.integrity:
    d.wallMax?d.abilityKey+' · LIGHT WALL '+(d.wallOn>0?'ACTIVE':ready?'READY':Math.ceil(d.pulse)+'s'):d.abilityName??'';
  const mission=d.contract, goal=mission?(mission.done?'WIN TO BANK +'+mission.goal.bonus:mission.goal.label.toUpperCase()+' '+mission.value+'/'+mission.goal.target):'';
  const line=warning||message||goal;
  bar(0,374,1024,74,warning?'#a7283e':'#10354b');
  c.textAlign='center'; text(line,512,412,54,974);
  text([ability,line===goal?'':goal,menu].filter(Boolean).join('   /   '),512,477,37,971,ready?mint:ice);
  c.restore();
}
