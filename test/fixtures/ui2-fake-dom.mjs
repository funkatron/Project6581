// Small DOM stand-in for UI v2 component tests: real EventTarget dispatch, a
// node tree, classList, attributes, style properties, <select> options and
// counted layout reads. Enough for src/ui2/*.js; not a general DOM.

class FakeClassList{
 constructor(){this.set=new Set()}
 add(...names){for(const n of names)this.set.add(n)}
 remove(...names){for(const n of names)this.set.delete(n)}
 contains(name){return this.set.has(name)}
 toggle(name,force){const on=force===undefined?!this.set.has(name):Boolean(force);if(on)this.set.add(name);else this.set.delete(name);return on}
 toString(){return [...this.set].join(' ')}
}

class FakeStyle{
 constructor(){this.props={}}
 setProperty(name,value){this.props[name]=String(value)}
 getPropertyValue(name){return this.props[name]??''}
 removeProperty(name){delete this.props[name]}
}

export class FakeElement extends globalThis.EventTarget{
 constructor(tag,doc){
  super();
  this.tagName=tag.toUpperCase();
  this.ownerDocument=doc;
  this.children=[];this.parentNode=null;
  this.classList=new FakeClassList();
  this.attributes={};this.dataset={};this.style=new FakeStyle();
  this.textContent='';this.hidden=false;this.disabled=false;this.tabIndex=0;
  this.id='';this.type='';this.value='';this.checked=false;this.min='';this.max='';this.step='';
  this.rect={top:0,left:0,bottom:0,right:0,width:0,height:0};
  this.layoutReads=0;this.captured=new Set();
 }
 get className(){return this.classList.toString()}
 set className(text){this.classList=new FakeClassList();this.classList.add(...String(text).split(/\s+/).filter(Boolean))}
 setAttribute(name,value){this.attributes[name]=String(value)}
 getAttribute(name){return name in this.attributes?this.attributes[name]:null}
 hasAttribute(name){return name in this.attributes}
 removeAttribute(name){delete this.attributes[name]}
 append(...nodes){for(const node of nodes)this.appendChild(node)}
 appendChild(node){node.parentNode?.removeChild(node);node.parentNode=this;this.children.push(node);return node}
 insertBefore(node,ref){
  node.parentNode?.removeChild(node);
  const at=this.children.indexOf(ref);
  node.parentNode=this;
  if(at<0)this.children.push(node);else this.children.splice(at,0,node);
  return node;
 }
 removeChild(node){const at=this.children.indexOf(node);if(at>=0)this.children.splice(at,1);node.parentNode=null;return node}
 remove(){this.parentNode?.removeChild(this)}
 replaceChildren(...nodes){for(const child of [...this.children])this.removeChild(child);this.append(...nodes)}
 contains(node){for(let n=node;n;n=n.parentNode)if(n===this)return true;return false}
 focus(){this.ownerDocument.activeElement=this}
 getBoundingClientRect(){this.layoutReads++;return {...this.rect}}
 setPointerCapture(id){this.captured.add(id)}
 releasePointerCapture(id){this.captured.delete(id)}
 /** Depth-first search by predicate. */
 find(test){for(const child of this.children){if(test(child))return child;const hit=child.find(test);if(hit)return hit}return null}
 findAll(test,out=[]){for(const child of this.children){if(test(child))out.push(child);child.findAll(test,out)}return out}
}

export class FakeSelect extends FakeElement{
 constructor(doc){super('select',doc);this._value=''}
 /** Options in document order, including those inside <optgroup> (as in a browser). */
 get options(){return this.children.flatMap(child=>child.tagName==='OPTGROUP'?child.children.filter(o=>o.tagName==='OPTION'):child.tagName==='OPTION'?[child]:[])}
 get value(){return this._value}
 set value(v){this._value=String(v)}
 get selectedIndex(){return this.options.findIndex(o=>o.value===this._value)}
}

export function createFakeDocument(){
 const doc=new globalThis.EventTarget();
 doc.activeElement=null;
 doc.createElement=tag=>tag==='select'?new FakeSelect(doc):new FakeElement(tag,doc);
 doc.documentElement=new FakeElement('html',doc);
 doc.head=new FakeElement('head',doc);
 doc.body=new FakeElement('body',doc);
 doc.documentElement.append(doc.head,doc.body);
 doc.getElementById=id=>doc.documentElement.find(el=>el.id===id);
 return doc;
}

export function rangeInput(doc,{min=0,max=100,step=1,value=0}={}){
 const input=doc.createElement('input');
 Object.assign(input,{type:'range',min:String(min),max:String(max),step:String(step),value:String(value)});
 return input;
}

export function selectWith(doc,values,value=values[0]){
 const select=doc.createElement('select');
 for(const v of values){
  const option=doc.createElement('option');
  option.value=v;option.textContent=v.toUpperCase();
  select.append(option);
 }
 select.value=value;
 return select;
}

/** Records every event of the given types that reaches `target`. */
export function recordEvents(target,types){
 const seen=[];
 for(const type of types)target.addEventListener(type,()=>seen.push(type+':'+target.value));
 return seen;
}

export function fire(target,type,props={}){
 const event=new Event(type,{bubbles:true,cancelable:true});
 Object.assign(event,props);
 target.dispatchEvent(event);
 return event;
}
