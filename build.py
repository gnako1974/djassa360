from pathlib import Path
import base64,json,mimetypes,shutil
out=Path('dist/server');out.mkdir(parents=True,exist_ok=True)
assets={f.name:[mimetypes.guess_type(f.name)[0],base64.b64encode(f.read_bytes()).decode()] for f in Path('public').iterdir()}
fn="""
function staticAsset(path,method){
  if(!["GET","HEAD"].includes(method))return new Response(null,{status:405});
  const item=assets[path==="/"?"index.html":path.slice(1)];
  if(!Array.isArray(item))return new Response(null,{status:404});
  return new Response(method==="HEAD"?null:Uint8Array.from(atob(item[1]),c=>c.charCodeAt(0)),{headers:{"Content-Type":item[0]}});
}
"""
(out/'index.js').write_text(Path('worker.mjs').read_text().replace('/* LEGAL_MODULE */',Path('legal.mjs').read_text())+'\nconst assets='+json.dumps(assets)+';\n'+fn)
Path('dist/.openai').mkdir(exist_ok=True)
shutil.copy('.openai/hosting.json','dist/.openai/hosting.json')
