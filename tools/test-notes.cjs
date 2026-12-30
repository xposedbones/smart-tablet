// Exercises /api/notes against a base URL; cleans up what it creates. Key comes from .dev.vars.
const fs=require('fs'),path=require('path');
const key=fs.readFileSync(path.join(__dirname,'..','dashboard','.dev.vars'),'utf8').match(/FRAME_KEY\s*=\s*"?([^"\r\n]+)/)[1];
const base=process.argv[2];
const call=async(body,k=key)=>{const r=await fetch(base+'/api/notes',{method:body===undefined?'GET':'POST',headers:{'X-Frame-Key':k},body:body===undefined?undefined:JSON.stringify(body)});return [r.status,r.ok?await r.json():null];};
(async()=>{
  console.log('no key',(await call(undefined,''))[0]);
  const before=(await call())[1].notes.length;
  console.log('before',before,'| empty',(await call({text:'  '}))[0],'| too long',(await call({text:'x'.repeat(1001)}))[0],'| junk',(await call({nope:1}))[0]);
  const a=(await call({text:'Première note ✓\nligne 2'}))[1].note, b=(await call({text:'Second'}))[1].note;
  const list=(await call())[1].notes;
  console.log('after add',list.length,'newest first:',list[0].id===b.id,'accents/newline kept:',list[1].text===a.text);
  await call({delete:a.id}); await call({delete:b.id});
  console.log('after delete',(await call())[1].notes.length===before?'back to '+before:'MISMATCH');
})();
