// Shared by deadcss.mjs and shots.mjs: drive the app through every visible state; call fn(label) in each.
export async function eachState(p,fn){
 const tab=async id=>{await p.evaluate(i=>document.getElementById(i).click(),id);await p.waitForTimeout(250)};
 for(const t of ['tabVoice','tabPlay','tabDrum','tabFx']){await tab(t);await fn(t)}
 await tab('tabDrum');
 // Drum SID columns: Pitch opens the pitch sheet and the LFO chip its panel on SID 4–6.
 for(const kind of ['penv','lfo'])for(const i of [0,1,2]){
  const chip=p.locator('.ss-dsid [data-chip="'+kind+'"]').nth(i);
  await chip.click();await p.waitForTimeout(300);await fn('drum-'+kind+i);
  await p.keyboard.press('Escape');await p.waitForTimeout(200);
 }
 for(const i of [0,1,2]){await p.locator('.ss-dsid__steps').nth(i).click();await p.waitForTimeout(300);await fn('drum-steps'+i);await p.keyboard.press('Escape');await p.waitForTimeout(200)}
 await p.locator('.ss-dsid[data-drum-bus="2"] .ss-dsid__tab[data-hat=oh]').click().catch(()=>{});await p.waitForTimeout(200);await fn('drum-oh');
 await tab('tabVoice');
 await p.click('#ui2StudioMenu');await p.waitForTimeout(150);await fn('studio-menu');
 await p.click('#preferencesOpen');await p.waitForTimeout(250);await fn('prefs');
 await p.evaluate(()=>{const d=document.getElementById('preferencesDialog');d.scrollTop=d.scrollHeight});await p.waitForTimeout(150);await fn('prefs-bottom');
 await p.evaluate(()=>{const d=document.querySelector('#preferencesDialog details');if(d)d.open=true});await p.waitForTimeout(150);await fn('prefs-details');
 await p.evaluate(()=>document.getElementById('preferencesDialog').close());await p.waitForTimeout(150);
 await p.locator('.ss-module__help').first().click();await p.waitForTimeout(250);await fn('help');
 await p.keyboard.press('Escape');await p.waitForTimeout(150);
 await p.click('#presetOpen');await p.waitForTimeout(300);await fn('presets');
 await p.keyboard.press('Escape');await p.waitForTimeout(150);
 await p.locator('text=PADS').first().click().catch(()=>{});await p.waitForTimeout(250);await fn('pads');
 await p.locator('text=KEYS').first().click().catch(()=>{});await p.waitForTimeout(200);
 await p.locator('#keyboardToggle').click().catch(()=>{});await p.waitForTimeout(250);await fn('kbhidden');
 await p.locator('#keyboardToggle').click().catch(()=>{});await p.waitForTimeout(250);
 // a few readout pickers
 await p.locator('.ss-readout, .ss-picker__current').first().click().catch(()=>{});await p.waitForTimeout(250);await fn('picker');
 await p.keyboard.press('Escape');await p.waitForTimeout(150);
 // Top bar KEY and BPM popovers
 await p.click('#ui2KeyReadout');await p.waitForTimeout(250);await fn('keypop');
 await p.keyboard.press('Escape');await p.waitForTimeout(150);
 await p.click('#ui2BpmReadout');await p.waitForTimeout(250);await fn('bpmpop');
 await p.keyboard.press('Escape');await p.waitForTimeout(150);
 await p.setViewportSize({width:820,height:1180});await p.waitForTimeout(300);await fn('portrait');
 await p.setViewportSize({width:1366,height:1024});await p.waitForTimeout(300);
}
