// ▲ ▼ stepping through a library list (kits, grooves): pure, so it can be tested alone.

/** Previous (-1) or next (+1) id in `ids`, wrapping; with no current id, next is the first and previous the last. */
export function stepLibraryId(ids,current,delta){
 if(!ids.length)return null;
 const at=current==null?-1:ids.indexOf(current);
 if(at<0)return delta<0?ids[ids.length-1]:ids[0];
 return ids[(at+delta+ids.length)%ids.length];
}
