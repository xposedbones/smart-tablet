// Drives the tablet's WebView over adb-forwarded DevTools: fakes the dashboard clock, screenshots each tab, checks the theme.
const cp=require('child_process'),fs=require('fs');
const adb=(...a)=>cp.execFileSync('adb',a,{env:{...process.env,MSYS_NO_PATHCONV:'1'},maxBuffer:2e7});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const sock=adb('shell','cat /proc/net/unix').toString().match(/@(webview_devtools_remote_\d+)/)[1];
  adb('forward','tcp:9333','localabstract:'+sock);
  const page=(await (await fetch('http://localhost:9333/json')).json()).find(p=>p.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const wait={}; ws.onmessage=(m)=>{const d=JSON.parse(m.data); wait[d.id]?.(d);};
  const ev=(expression)=>new Promise(r=>{wait[++id]=(d)=>r(d.result.exceptionDetails?'ERR '+d.result.exceptionDetails.text:d.result.result.value); ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));});
  const theme='document.documentElement.getAttribute("data-theme")';
  
  for(const t of ['6,59','7,0','19,59','20,0','23,0']) console.log('clock',t,await ev(`App.setTime(${t}); ${theme}`));
  await ev('App.setTime(19,0)');
  for(const v of ['home','calendar','tasks','notes','control']){ await ev(`App.go("${v}")`); await sleep(2500); fs.writeFileSync(require('path').join(require('os').tmpdir(),`dark-${v}.png`),adb('exec-out','screencap','-p')); }
  console.log('rail',await ev('[...document.querySelectorAll(".rail-item span")].map(s=>s.textContent).join(",")'));
  await ev('App.go("home"); App.setTime(null)'); console.log('back to real time',await ev(theme));
  ws.close(); adb('forward','--remove','tcp:9333');
})();
