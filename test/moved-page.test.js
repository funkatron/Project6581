// pages/moved.html, the page at the GitHub Pages address: it sends browsers to app.project6581.com, but
// first tells one that saved sounds at the old address where they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../pages/moved.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];

function open({saved={},search='',hash='',blocked=false}={}){
 const store=new Map(Object.entries(saved));
 const localStorage={get length(){return store.size},key:i=>[...store.keys()][i]??null,
  getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)};
 const page={hidden:true},link={href:'',addEventListener:(type,fn)=>{link[type]=fn}};
 const visited=[];
 const scope={location:{search,hash,replace:url=>visited.push(url)},
  document:{getElementById:id=>({moved:page,openNew:link})[id]}};
 Object.defineProperty(scope,'localStorage',{get(){if(blocked)throw new Error('blocked');return localStorage}});
 vm.runInNewContext(script,scope);
 return {page,link,visited,store};
}

test('a browser with nothing saved goes straight to the new address, with its query and hash',()=>{
 assert.deepEqual(open({search:'?a=1',hash:'#x'}).visited,['https://app.project6581.com/?a=1#x']);
 assert.equal(open({saved:{'project6581.midi':'{}'}}).visited.length,1,'settings alone are not saved sounds');
 assert.equal(open({blocked:true}).visited.length,1);
});

test('a browser with saved sounds is told first, and goes straight on once it has opened the new address',()=>{
 for(const key of ['drafts.v1','user-presets.v9','user-drum-kits.v1','user-grooves.v1','user-sequences.v1']){
  const {page,visited}=open({saved:{['project6581.'+key]:'[]'}});
  assert.equal(page.hidden,false,key);
  assert.equal(visited.length,0,key);
 }
 const first=open({saved:{'project6581.user-presets.v9':'[]'}});
 first.link.click();
 assert.equal(first.link.href,'https://app.project6581.com/');
 assert.equal(first.store.get('project6581.user-presets.v9'),'[]','the saved sounds are untouched');
 assert.equal(open({saved:Object.fromEntries(first.store)}).visited.length,1);
});
