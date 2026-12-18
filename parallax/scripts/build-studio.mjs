import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { cp, mkdir } from 'node:fs/promises'

const root=fileURLToPath(new URL('..',import.meta.url))
const outDir=join(root,'.cache/motion-lab')
const site=join(outDir,'site')
const publicDir=join(root,'.cache/studio-static')
for(const file of ['vision','mark.svg','fonts/space-grotesk-latin.woff2','fonts/ibm-plex-mono-medium.woff2',
  'fonts/SpaceGrotesk-OFL.txt','fonts/IBMPlexMono-OFL.txt']){
  await cp(join(root,'public',file),join(publicDir,file),{recursive:true})
}
await build({
  root,configFile:false,publicDir,worker:{format:'es'},
  build:{
    outDir:site,target:'es2022',chunkSizeWarningLimit:900,
    rollupOptions:{input:join(root,'studio.html')}
  }
})
await mkdir(join(outDir,'licenses'),{recursive:true})
for(const [pkg,name] of [['three','Three'],['@mediapipe/tasks-vision','MediaPipe']]){
  await cp(join(root,'node_modules',pkg,'LICENSE'),join(outDir,'licenses',name+'.txt'))
}
await cp(join(root,'scripts/serve-studio.mjs'),join(outDir,'serve.mjs'))
