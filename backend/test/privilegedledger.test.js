const test=require('node:test'), assert=require('node:assert/strict');
const {ledger,allocation,accrued,load}=require('../src/utils/privilegedledger');
const row=(date,days,status='approved',end=date,revert_status='none')=>({start_date:date,end_date:end,total_days:days,status,revert_status});
const today='2026-11-26';
test('reported case: current 8, six future approved, four pending, zero available and deficit two',()=>{const rows=[row('2027-01-23',1),row('2027-01-25',1),row('2027-01-27',4,'approved','2027-01-30'),row('2026-11-30',2,'pending','2026-12-01'),row('2026-12-05',1,'pending'),row('2026-12-09',1,'pending')];const x=ledger(rows,3.5,today,2026);assert.deepEqual([x.earned,x.used,x.pending,x.available,x.overcommitted,x.future_approved],[8,6,4,0,2,6]);});
test('future applications cannot spend unearned credits or reuse an existing reservation',()=>{const rows=[row('2027-01-23',3,'pending','2027-01-26')];assert.equal(ledger(rows,0,today,2027).available,1.5);assert.equal(ledger(rows,0,today,2027,row('2027-02-01',2)).allowed,false);assert.equal(ledger(rows,0,today,2027,row('2027-02-01',1)).allowed,true);});
test('upcoming month credit on preceding last date, with no duplicate',()=>{
  const {getPrivilegedEarned}=require('../src/utils/leavepolicy');
  for(const [d,n] of [['2026-08-31',0],['2026-09-01',1.5],['2026-09-29',1.5],['2026-09-30',3],['2026-10-30',3],['2026-10-31',4.5],['2026-11-29',4.5],['2026-11-30',6],['2026-12-01',6],['2026-12-30',6],['2026-12-31',7.5],['2027-01-01',7.5],['2027-01-30',7.5],['2027-01-31',9],['2027-02-01',9],['2027-02-27',9],['2027-02-28',10.5],['2028-02-28',27],['2028-02-29',28.5]]){
    assert.equal(getPrivilegedEarned(d),n,d);assert.equal(getPrivilegedEarned(d),n,d+' repeated');
  }
  assert.equal(accrued(2026,'2026-12-31'),6);
  assert.equal(accrued(2027,'2026-12-30'),0);
  assert.equal(accrued(2027,'2026-12-31'),1.5);
  assert.equal(accrued(2027,'2027-01-01'),1.5);
});
test('nine-day regular carry cap; extra grant remains separate',()=>{const x=ledger([],3,'2028-01-01',2028);assert.equal(x.carry_in,9);assert.equal(x.earned,13.5);assert.equal(x.available,13.5);});
test('extra leave consumed only once',()=>{const x=ledger([row('2026-12-01',8,'approved','2026-12-09')],2,'2027-01-01',2027);assert.equal(x.earned,1.5);assert.equal(x.available,1.5);});
test('reversal request remains reserved; approved reversal restores; rejected application not counted',()=>{const rows=[row('2026-12-01',1,'approved','2026-12-01','pending'),row('2026-12-02',1,'approved','2026-12-02','approved'),row('2026-12-03',1,'rejected')];assert.equal(ledger(rows,0,today,2026).available,3.5);});
test('split cross-year applications by working days excluding Sundays',()=>{assert.deepEqual(allocation(row('2026-12-31',3,'approved','2027-01-02')),[{year:2026,days:1},{year:2027,days:2}]);assert.throws(()=>allocation(row('2026-12-31',4,'approved','2027-01-02')),/reconciliation/);});
test('future carry cap protects reservations even if current balance is larger',()=>{assert.equal(ledger([],0,'2027-12-31',2028).available,10.5);assert.equal(ledger([],0,'2027-12-31',2028,row('2028-01-01',10)).allowed,true);assert.equal(ledger([],0,'2027-12-31',2028,row('2028-01-01',11)).allowed,false);});
test('existing historical deficit is carried, not wiped',()=>{const x=ledger([row('2026-12-01',8)],0,'2027-01-01',2027);assert.equal(x.available,0);assert.equal(x.overcommitted,0.5);});
test('database loader excludes only specified request and reads grants once',async()=>{let calls=[];let db={query:async(sql,args)=>{calls.push({sql,args});return calls.length===1?[[row('2027-01-23',1)]]:[[{extra_days:3.5}]];}};const x=await load(db,42,9,today,2027);assert.equal(x.available,7);assert.deepEqual(calls[0].args,[42,'2026-09-01',9]);assert.match(calls[0].sql,/leave_id<>\?/);assert.equal(calls.length,2);});

test('November 30 dashboard and December 1 application use advance credit once',()=>{
  const rows=[row('2026-11-20',2)];
  assert.equal(ledger(rows,0,'2026-11-29',2026).available,2.5);
  for(const d of ['2026-11-30','2026-12-01']){const x=ledger(rows,0,d,2026);assert.equal(x.earned,6);assert.equal(x.available,4);}
  assert.equal(ledger([row('2026-11-20',4.5)],0,'2026-11-30',2026,row('2026-12-01',1)).allowed,true);
});
test('January advance is visible and spendable before rollover, but not duplicated or capped as carry',()=>{
  const rows=[row('2026-12-20',6)];
  const x=ledger(rows,0,'2026-12-31',2026);assert.equal(x.earned,7.5);assert.equal(x.available,1.5);
  assert.equal(ledger(rows,0,'2026-12-31',2027,row('2027-01-01',1)).allowed,true);
  assert.equal(ledger(rows,0,'2026-12-31',2026,row('2026-12-31',1)).allowed,false);
  assert.equal(ledger(rows,0,'2027-01-01',2027).available,1.5);
  const reserved=[...rows,row('2027-01-01',1,'pending')];
  assert.equal(ledger(reserved,0,'2026-12-31',2026).available,0.5);
  assert.equal(ledger(reserved,0,'2027-01-01',2027).available,0.5);
  assert.equal(ledger([],0,'2028-01-01',2028).available,10.5);
});
