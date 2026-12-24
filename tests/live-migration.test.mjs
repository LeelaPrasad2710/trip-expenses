import test from 'node:test';
import assert from 'node:assert/strict';
import {planLiveMigration,argsFor} from '../scripts/live-migrate.mjs';
import {httpsOrigin,firebasePublicConfig} from '../scripts/live-source.mjs';
const trip={trip_id:'TRIP-001',trip_name:'Historical',location:'Mysore',start_date:'2025-05-01',end_date:'2025-05-03',budget:'1000',money_handler:'A',members:['A','B'],expense_types:['Food'],expense_type_options:{}};
const expense={id:'EXP-001',trip_id:'TRIP-001',date:'2025-05-01',expense_type:'Food',description:'Lunch',amount:'10.01',member_amounts:{A:'5.00',B:'5.01'},created_by:'A'};
const snapshot={trips:[trip],expenses:[expense],logs:[{id:'L1',trip_id:'TRIP-001',message:'Added lunch',created_by:'A',timestamp:'2025-05-01T12:00:00Z'}]};
test('live plan maps exact owner, preserves raw split counts and sums',()=>{
 const {records,report}=planLiveMigration(snapshot,'verifiedFirebaseUid');
 assert.equal(report.ready,true);assert.equal(report.importedExpenseRows,1);assert.equal(report.importedLogs,1);assert.equal(report.importedExpenseTotalMinor,1001);
 const record=records['legacy-TRIP-001'];assert.deepEqual(record.acl,{verifiedFirebaseUid:'owner'});assert.equal(record.trip.expenses[0].split.B,501);assert.ok(record.migration.sourceHash);
});
test('live plan blocks any partial migration',()=>{
 assert.equal(planLiveMigration({...snapshot,expenses:[{...expense,member_amounts:{A:2}}]},'verifiedFirebaseUid').report.ready,false);
 assert.equal(planLiveMigration({...snapshot,logs:[...snapshot.logs,{id:'X',trip_id:'unknown'}]},'verifiedFirebaseUid').report.ready,false);
 assert.equal(planLiveMigration({...snapshot,trips:[]},'verifiedFirebaseUid').report.ready,false);
});
test('apply requires explicit owner and cutover confirmation; exact HTTPS origins only',()=>{
 assert.throws(()=>argsFor(['--uid','verifiedFirebaseUid','--apply']));
 assert.doesNotThrow(()=>argsFor(['--uid','verifiedFirebaseUid','--apply','--confirm-owner','--confirm-cutover','--reviewed-report','data/report.json']));
 assert.throws(()=>argsFor(['--uid','__proto__']));
 assert.throws(()=>httpsOrigin('http://example.test'));assert.throws(()=>httpsOrigin('https://example.test/path'));
 assert.equal(httpsOrigin('https://example.test/'),'https://example.test');
 assert.throws(()=>firebasePublicConfig({frontend:{}}));
});

test('snapshot hash changes when a legacy expense changes',()=>{const a=planLiveMigration(snapshot,'verifiedFirebaseUid').report.snapshotHash;const b=planLiveMigration({...snapshot,expenses:[{...expense,description:'Updated'}]},'verifiedFirebaseUid').report.snapshotHash;assert.notEqual(a,b);});
