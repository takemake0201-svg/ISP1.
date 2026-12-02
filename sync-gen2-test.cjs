const assert=require('node:assert/strict'),G=require('../sync-gen2.js');
const d=(todos=[],memos=[])=>({todos,memos,schedules:[],routines:[],classes:[],history:[],notices:[],memoLabels:[],enabledExtensions:[]});const a={id:'a',title:'A',note:'N'},b={id:'b',title:'B'};let n=0;function test(name,f){f();n++;console.log('PASS '+name)}
test('independent adds',()=>assert.equal(G.merge(d(),d([a]),d([b])).server.todos.length,2));
test('independent types',()=>{let x=G.merge(d(),d([a]),d([],[b]));assert.equal(x.server.todos.length+x.server.memos.length,2)});
test('independent fields',()=>{let x=G.merge(d([a]),d([{...a,title:'L'}]),d([{...a,note:'R'}]));assert.deepEqual(x.server.todos[0],{...a,title:'L',note:'R'});assert.equal(x.conflicts.length,0)});
test('same field conflict keeps both',()=>{let x=G.merge(d([a]),d([{...a,title:'L'}]),d([{...a,title:'R'}]));assert.equal(x.conflicts.length,1);assert.equal(x.device.todos[0].title,'L');assert.equal(x.server.todos[0].title,'R');assert.equal(x.nextBase.todos[0].title,'A')});
test('same edit no conflict',()=>assert.equal(G.merge(d([a]),d([b]),d([b])).conflicts.length,0));
test('delete-edit conflict',()=>assert.equal(G.merge(d([a]),d(),d([{...a,title:'R'}])).conflicts.length,1));
test('delete vs unchanged',()=>assert.equal(G.merge(d([a]),d(),d([a])).server.todos.length,0));
test('both delete',()=>assert.equal(G.merge(d([a]),d(),d()).conflicts.length,0));
test('order and revision ignored',()=>assert(G.eq(G.normalized({...d([a,b]),_revision:1}),G.normalized({...d([b,a]),_revision:2}))));
test('three devices sequential merge',()=>{let x=G.merge(d(),d([a]),d([b]));let y=G.merge(d(),d([{id:'c'}]),x.server);assert.equal(y.server.todos.length,3)});
test('unrelated record sync despite conflict',()=>{let x=G.merge(d([a]),d([{...a,title:'L'},b]),d([{...a,title:'R'}]));assert.equal(x.conflicts.length,1);assert(x.server.todos.some(v=>v.id==='b'));assert.equal(G.merge(x.nextBase,x.device,x.server).conflicts.length,1)});
test('duplicate ID rejected',()=>assert.throws(()=>G.merge(d(),d([a,a]),d())));
test('set merge',()=>{let x=G.merge(d(),{...d(),memoLabels:['a']},{...d(),memoLabels:['b']});assert.deepEqual(x.server.memoLabels,['a','b'])});
test('conflict resolution preserves independent change',()=>{let x=G.merge(d([a]),d([{...a,title:'L'}]),d([{...a,title:'R'}]));G.replace(x.nextBase,x.conflicts[0],x.conflicts[0].remote);assert.equal(G.merge(x.nextBase,x.device,x.server).server.todos[0].title,'L')});
console.log(n+' tests passed');
