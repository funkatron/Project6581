/**
 * Lenient reading for the studio's own state. The validators are strict so a bad
 * patch or file is refused, but a stray value read from the page (a control the
 * browser restored wrongly, say) must not stop the studio: keep every field that
 * passes and put the default back in the rest.
 *
 * Returns {value, repaired}: the validated value and the paths ('distortion.voice')
 * that fell back to their defaults. Throws only if the defaults themselves fail.
 */
export function repairWithDefaults(value,defaults,validate){
 try{return {value:validate(value),repaired:[]};}
 catch{/* fall through to field-by-field repair */}
 let candidate=validate(defaults);
 const accept=(path,leaf)=>{
  const next=withPath(candidate,path,leaf);
  try{validate(next);}
  catch{return false;}
  candidate=next;
  return true;
 };
 // Two passes, so a field checked against another (unison against voice count)
 // gets a second chance once the field it depends on is in.
 let pending=leaves(value,candidate,[]);
 for(let pass=0;pass<2&&pending.length;pass++)pending=pending.filter(([path,leaf])=>!accept(path,leaf));
 return {value:validate(candidate),repaired:pending.map(([path])=>path.join('.'))};
}

function plainObject(value){
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

/** Leaf paths of value, walking into objects and into arrays that match the defaults' length. */
function leaves(value,shape,path){
 const nested=plainObject(value)&&plainObject(shape)
  ||Array.isArray(value)&&Array.isArray(shape)&&value.length===shape.length;
 if(!nested)return value===undefined?[]:[[path,value]];
 const out=[];
 for(const key of Object.keys(value))out.push(...leaves(value[key],shape[key],[...path,key]));
 return out;
}

/** A copy of root with path set to leaf; only the objects along the path are copied. */
function withPath(root,path,leaf){
 if(!path.length)return leaf;
 const [key,...rest]=path;
 const copy=Array.isArray(root)?[...root]:{...(plainObject(root)?root:{})};
 copy[key]=withPath(copy[key],rest,leaf);
 return copy;
}
