// The app's theme: light, dark, or as the device is set (the default). A device setting, never saved in
// patches. src/ui-theme-early.js sets the same attribute before the first paint; tokens.css has the colours.

export const THEME_KEY='project6581.theme';
/** What the setting can be; the first is the default. */
export const THEME_CHOICES=Object.freeze(['system','light','dark']);
export const DARK_QUERY='(prefers-color-scheme: dark)';
/** The colour Safari and Android give the area around the page: --case of each theme. */
const PAGE_COLOURS=Object.freeze({light:'#c9c0b0',dark:'#151311'});

const listeners=new Set();
/** Calls `listener(theme)` when the shown theme changes, for what is drawn on a canvas. Returns a stop function. */
export function onThemeChange(listener){
 listeners.add(listener);
 return ()=>listeners.delete(listener);
}

/** The theme to show, 'light' or 'dark', for a choice on a device that is or is not dark. */
export function shownTheme(choice,deviceIsDark){
 if(choice==='light'||choice==='dark')return choice;
 return deviceIsDark?'dark':'light';
}

export function readThemeChoice(storage=globalThis.localStorage){
 let saved=null;
 try{saved=storage?.getItem(THEME_KEY)}catch{/* storage blocked: the default */}
 return THEME_CHOICES.includes(saved)?saved:THEME_CHOICES[0];
}

function show(theme,doc){
 const root=doc.documentElement;
 const before=root.dataset.uiTheme??'light';
 root.dataset.uiTheme=theme;
 doc.querySelector('meta[name="theme-color"]')?.setAttribute('content',PAGE_COLOURS[theme]);
 if(theme!==before)for(const listener of listeners)listener(theme);
}

/**
 * Prefs: Theme. Shows the saved choice, applies a new one at once and, with 'system', follows the device
 * while the app is open.
 */
export function mountThemePref($,{storage,doc=globalThis.document,win=globalThis.window}={}){
 // Read here, not as a default value: reading localStorage throws where storage is blocked.
 const store=()=>storage??win.localStorage;
 const select=$('uiTheme');
 const device=win.matchMedia?.(DARK_QUERY);
 let choice=THEME_CHOICES[0];
 try{choice=readThemeChoice(store())}catch{/* storage blocked: the default */}
 const apply=()=>show(shownTheme(choice,device?.matches===true),doc);
 device?.addEventListener?.('change',apply);
 if(select){
  select.value=choice;
  select.addEventListener('change',()=>{
   choice=THEME_CHOICES.includes(select.value)?select.value:THEME_CHOICES[0];
   try{store().setItem(THEME_KEY,choice)}catch{/* private mode: keep for this session */}
   apply();
  });
 }
 apply();
 return {get choice(){return choice}};
}
