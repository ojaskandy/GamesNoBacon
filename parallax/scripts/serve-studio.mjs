// This entry travels with the small offline build. Only loopback GETs and
// HEADs for the built studio are served. Camera frames stay in the browser.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { execFile } from 'node:child_process'

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2',
  '.svg':'image/svg+xml','.wasm':'application/wasm','.task':'application/octet-stream','.txt':'text/plain'}
const open=process.argv.includes('--open')
const server=createServer(async(req,res)=>{
  const fail=code=>res.writeHead(code).end()
  const {port}=server.address()
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host))return fail(403)
  if(!['GET','HEAD'].includes(req.method))return fail(405)
  const path=req.url.split('?')[0]
  const file=path==='/'?'/studio.html':path
  if(!/^\/[a-z\d_./-]+$/i.test(file)||file.includes('..')||!types[extname(file)])return fail(404)
  try{
    const data=await readFile(new URL('./site'+file,import.meta.url))
    res.writeHead(200,{
      'Content-Type':types[extname(file)],'Content-Length':data.length,
      'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Permissions-Policy':'camera=(self), microphone=(), geolocation=()',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"
    })
    res.end(data)
  }catch{fail(404)}
})
server.on('error',error=>{
  if(error.code==='EADDRINUSE')server.listen(0,'127.0.0.1')
  else throw error
})
server.listen(4896,'127.0.0.1',()=>{
  const url='http://localhost:'+server.address().port+'/studio.html'
  console.log('Motion Lab · '+url+'\n\nKeep this window open while you play. Press Control-C to exit.')
  if(open&&process.platform==='darwin')execFile('/usr/bin/open',[url],error=>{
    if(error)console.log('Open the link above in your browser.')
  })
})
