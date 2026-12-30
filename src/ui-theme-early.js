// Sets the theme before the first paint, so that a dark device never sees the light page. A plain script in
// <head>, because modules run after the page is drawn. src/ui-theme.js owns the setting and does the rest;
// test/ui-theme.test.js checks that the two agree.
(function(){
 var choice=null;
 try{choice=localStorage.getItem('project6581.theme')}catch(error){/* storage blocked: follow the device */}
 var dark=choice==='dark'||choice!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches;
 document.documentElement.dataset.uiTheme=dark?'dark':'light';
})();
