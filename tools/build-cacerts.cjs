// Verifies downloaded roots (documented SHA-256 AND Node's bundled Mozilla store) and writes Android cacerts files.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),tls=require('tls'),cp=require('child_process');
const dir=process.argv[2], out=path.join(dir,'out'); fs.mkdirSync(out,{recursive:true});
const want={
 'gtsr1.pem':['f013ecaf.0','d947432abde7b7fa90fc2e6b59101b1280e0e1c7e4e40fa3c6887fff57a7f4cf'],
 'gtsr4.pem':['5acf816d.0','349dfa4058c5e263123b398ae795573c4e1313c83fe68f93556cd5e8031b3c7d'],
 'isrgrootx1.pem':['6187b673.0','96bcec06264976f37460779acf28c5a7cfe8a3c0aae11a8ffcee05c0bddf08c6']};
const bundled=new Set(tls.rootCertificates.map(p=>new crypto.X509Certificate(p).fingerprint256));
const ssl=(...a)=>cp.execFileSync('openssl',a).toString();
for(const [file,[name,sha]] of Object.entries(want)){
  const src=path.join(dir,file), x=new crypto.X509Certificate(fs.readFileSync(src));
  const got=x.fingerprint256.replace(/:/g,'').toLowerCase();
  const hash=ssl('x509','-in',src,'-noout','-subject_hash_old').trim()+'.0';
  if(got!==sha||!bundled.has(x.fingerprint256)||hash!==name) throw new Error('verification failed: '+file+' '+got+' '+hash);
  const body=(ssl('x509','-in',src,'-outform','PEM')+ssl('x509','-in',src,'-noout','-text','-fingerprint','-sha1')).replace(/\r/g,'');
  fs.writeFileSync(path.join(out,name),body);
  console.log('OK',file,'->',name,'expires',x.validTo);
}
