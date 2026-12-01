// Pure PK/content verifier; never connects or writes. Additional fixture rows cannot hide baseline drift.
import{product010FixtureCaps}from'./product-fulfillment-profile.mjs';
const key=r=>r.table+'\0'+r.canonical_key;
export function verifyProduct010Protection(snapshot,protectedRows,fixtureRows=[]){
 if(!Array.isArray(snapshot?.rowHashes)||!Array.isArray(protectedRows)||protectedRows.length!==352||!Array.isArray(fixtureRows))throw Error('PRODUCT010_PROTECTION_INPUT_INVALID');
 const expected=new Map(protectedRows.map(r=>[key(r),r.sha256])),actual=new Map(snapshot.rowHashes.map(r=>[key(r),r.sha256])),owned=new Map(fixtureRows.map(r=>[key(r),r]));
 if(expected.size!==352||actual.size!==snapshot.rowHashes.length||owned.size!==fixtureRows.length)throw Error('PRODUCT010_DUPLICATE_ROW_IDENTITY');
 if([...expected].some(([k,sha])=>!/^[a-f0-9]{64}$/.test(sha)||actual.get(k)!==sha))throw Error('PRODUCT010_PROTECTED_PK_OR_CONTENT_CHANGED');
 const counts={};for(const[k,r]of owned){if(expected.has(k)||!Object.hasOwn(product010FixtureCaps,r.table)||typeof r.canonical_key!=='string'||!r.canonical_key)throw Error('PRODUCT010_FIXTURE_IDENTITY_OUTSIDE_SCOPE');counts[r.table]=(counts[r.table]??0)+1;}
 if(fixtureRows.length>38||Object.entries(counts).some(([t,n])=>n>product010FixtureCaps[t]))throw Error('PRODUCT010_FIXTURE_CAP_EXCEEDED');
 const extras=[...actual].filter(([k])=>!expected.has(k));if(extras.some(([k])=>!owned.has(k)))throw Error('PRODUCT010_UNMANIFESTED_ROW');
 return{status:'PROTECTED_PK_SHA256_MATCH',matched:352,fixtureRowsObserved:extras.length,fixtureRowsRegistered:fixtureRows.length,actualRows:actual.size,maximumRows:390};
}
export function product010RetentionPlan(rows){if(!Array.isArray(rows)||rows.length>38)throw Error('PRODUCT010_FIXTURE_CAP_EXCEEDED');const immutable=['payment_audit','payment_confirmations','product_fulfillment_commands','product_stock_operations'];return{physicalDeletes:[],retained:rows.map(r=>({table:r.table,canonical_key:r.canonical_key,reason:immutable.includes(r.table)?'IMMUTABLE_EVIDENCE':'FK_DEPENDENCY_GRAPH'})),uncommittedNegative:'ROLLBACK_ONLY_VERIFY_ABSENCE',dropAllowed:false,clearActiveOperationAllowed:false};}
