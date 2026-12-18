/**
 * What device the studio runs on, for Diagnostics. Safari on an iPad reports itself as a Mac
 * by default ("Macintosh" in the user agent), so a "Mac" with a touch screen is an iPad.
 * Everything is read defensively: a field the browser does not give is null.
 */
const number=value=>Number.isFinite(Number(value))&&value!==null&&value!==''?Number(value):null;

/** 'iPad', 'iPhone', 'Mac', 'Android', 'Windows', 'Linux', 'ChromeOS' or 'unknown'. */
export function deviceKind(userAgent='',touchPoints=0){
 const ua=String(userAgent);
 if(/iPad/.test(ua))return 'iPad';
 if(/iPhone|iPod/.test(ua))return 'iPhone';
 if(/Macintosh/.test(ua))return touchPoints>1?'iPad':'Mac';
 if(/Android/.test(ua))return 'Android';
 if(/CrOS/.test(ua))return 'ChromeOS';
 if(/Windows/.test(ua))return 'Windows';
 if(/Linux/.test(ua))return 'Linux';
 return 'unknown';
}

/** 'Safari 27.0.1', 'Chrome 140.0.1', 'Firefox 140.0', 'Edge 140.0' or null. */
export function browserName(userAgent=''){
 const ua=String(userAgent);
 const match=(name,pattern)=>{const found=ua.match(pattern);return found?name+' '+found[1]:null};
 return match('Edge',/Edg\/([\d.]+)/)??match('Firefox',/(?:Firefox|FxiOS)\/([\d.]+)/)??
  match('Chrome',/(?:Chrome|CriOS)\/([\d.]+)/)??match('Safari',/Version\/([\d.]+).*Safari/)??null;
}

/** A plain snapshot of the device, safe to put in the diagnostics bundle. */
export function deviceInfo(nav=globalThis.navigator,win=globalThis.window){
 const ua=nav?.userAgent??'';
 const touchPoints=number(nav?.maxTouchPoints)??0;
 const kind=deviceKind(ua,touchPoints);
 let standalone=null;
 try{standalone=nav?.standalone===true||win?.matchMedia?.('(display-mode: standalone)')?.matches===true}catch{standalone=null}
 return {
  kind,
  // The user agent of an iPad in desktop mode carries a frozen Mac OS version, not the iPadOS one.
  reportsAsMac:kind==='iPad'&&/Macintosh/.test(ua),
  browser:browserName(ua),
  platform:nav?.userAgentData?.platform||nav?.platform||null,
  touchPoints,
  cores:number(nav?.hardwareConcurrency),
  memoryGb:number(nav?.deviceMemory),
  screen:win?.screen?{width:number(win.screen.width),height:number(win.screen.height),pixelRatio:number(win.devicePixelRatio)}:null,
  viewport:win?{width:number(win.innerWidth),height:number(win.innerHeight)}:null,
  standalone,
  language:nav?.language??null
 };
}

/** One line for read-outs: 'iPad · Safari 27.0.1 · 8 cores · 1366×1024 @2x'. */
export function deviceSummary(info){
 if(!info)return 'unknown device';
 const parts=[info.kind==='unknown'?'unknown device':info.kind];
 if(info.browser)parts.push(info.browser);
 if(info.cores)parts.push(info.cores+' cores');
 if(info.memoryGb)parts.push(info.memoryGb+' GB');
 if(info.screen?.width&&info.screen?.height)parts.push(info.screen.width+'×'+info.screen.height+(info.screen.pixelRatio?' @'+info.screen.pixelRatio+'x':''));
 if(info.standalone)parts.push('Home Screen app');
 return parts.join(' · ');
}
