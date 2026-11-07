// One deployment-wide budget covers every editor, display, route and failed
// upstream attempt. Reserve durably and atomically BEFORE contacting Google.
const DAILY_LIMIT=150, MONTHLY_LIMIT=4500;
function periods(now) {
  const date=new Date(now).toISOString();
  return [{period:'day:'+date.slice(0,10),limit:DAILY_LIMIT},{period:'month:'+date.slice(0,7),limit:MONTHLY_LIMIT}];
}
function entry(app,period) {
  let record=null;
  try { record=app.findFirstRecordByFilter('route_usage','period = {:period}',{period}); } catch { /* Missing record is initialized inside the transaction. */ }
  const count=record?record.getFloat('count'):0;
  if(!Number.isInteger(count)||count<0)throw new Error('Drive-time request counter is unavailable. No Google request was sent.');
  return {record,count};
}
function reserve(app,now=Date.now()) {
  app.runInTransaction(tx=>{
    const counters=periods(now).map(period=>({...period,...entry(tx,period.period)}));
    for(const counter of counters)if(counter.count>=counter.limit)throw new Error('Drive-time request budget reached. Checks are paused until the budget resets.');
    for(const counter of counters){
      const record=counter.record || new Record(tx.findCollectionByNameOrId('route_usage'));
      record.set('period',counter.period);record.set('count',counter.count+1);tx.save(record);
    }
  });
}
module.exports={DAILY_LIMIT,MONTHLY_LIMIT,periods,reserve};
