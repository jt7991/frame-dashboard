function validateSchedule(schedule, extraScreens) {
  const fail=message=>{throw new Error(message);};
  if(!schedule || typeof schedule!=='object' || Array.isArray(schedule) || Object.keys(schedule).some(k=>!['version','enabled','interval','rotation','windows'].includes(k)))fail('Invalid screen schedule.');
  if(schedule.version!==undefined&&schedule.version!==2)fail('Invalid schedule version.');
  if(typeof schedule.enabled!=='boolean')fail('Schedule must be on or off.');
  if(!Number.isInteger(schedule.interval)||schedule.interval<15||schedule.interval>3600)fail('Schedule rotation must be between 15 and 3600 seconds.');
  const allowed=new Set(['dashboard','everyday','forecast','calendar']);
  if(Array.isArray(extraScreens))for(const id of extraScreens)if(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,50}$/.test(id))allowed.add(id);
  const screens=value=>Array.isArray(value)&&value.length>=1&&value.length<=12&&new Set(value).size===value.length&&value.every(s=>allowed.has(s));
  if(!screens(schedule.rotation))fail('Choose at least one unique screen for the usual rotation.');
  if(!Array.isArray(schedule.windows)||schedule.windows.length>32)fail('Use at most 32 scheduled blocks.');
  const ids=new Set(),spans=[];
  const minutes=value=>{const parts=value.split(':').map(Number);return parts[0]*60+parts[1];};
  for(const w of schedule.windows){
    if(!w||typeof w!=='object'||Array.isArray(w)||Object.keys(w).some(k=>!['id','days','start','end','screens','interval'].includes(k))||typeof w.id!=='string'||!/^[a-zA-Z0-9_-]{1,50}$/.test(w.id)||ids.has(w.id))fail('Schedule blocks must have unique identifiers.');
    ids.add(w.id);
    if(w.interval!==undefined&&(!Number.isInteger(w.interval)||w.interval<15||w.interval>3600))fail('Block loop interval must be between 15 and 3600 seconds.');
    if(!Array.isArray(w.days)||!w.days.length||w.days.length>7||new Set(w.days).size!==w.days.length||!w.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6))fail('Choose valid days for each schedule block.');
    if(![w.start,w.end].every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))||w.start===w.end)fail('Schedule blocks need different, valid start and end times.');
    if(!screens(w.screens))fail('Choose at least one unique screen for each schedule block.');
    if(schedule.version===2&&w.screens.length>1&&w.interval===undefined)fail('Choose a loop interval for each multi-screen block.');
    const start=minutes(w.start),end=minutes(w.end),length=end>start?end-start:1440-start+end;
    for(const day of w.days){
      const from=day*1440+start,to=from+length;
      const pieces=to>10080?[[from,10080],[0,to-10080]]:[[from,to]];
      for(const [a,b] of pieces){
        if(spans.some(s=>a<s[1]&&s[0]<b))fail('Scheduled blocks overlap. Adjust their days or times.');
        spans.push([a,b]);
      }
    }
  }
}
module.exports={validateSchedule};
