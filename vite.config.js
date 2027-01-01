// Created 2026-12-26; updated 2027-01-01. Exact Supabase origin for local preview only.
import { defineConfig, loadEnv } from 'vite'
import vercel from './vercel.json' with { type: 'json' }

const headers = source => Object.fromEntries(
  vercel.headers.find(rule => rule.source === source).headers.map(({ key, value }) => [key, value])
)
export default defineConfig(({mode})=>{
  const env={...loadEnv(mode,process.cwd(),'VITE_'),...process.env}
  const pageHeaders=headers('/(.*)')
  if(env.VITE_SUPABASE_URL&&env.VITE_LIBRARY_MODE!=='local'){
    const url=new URL(env.VITE_SUPABASE_URL)
    if(url.origin!==env.VITE_SUPABASE_URL.replace(/\/$/,'') || !(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw Error('Invalid Supabase project origin')
    pageHeaders['Content-Security-Policy']=pageHeaders['Content-Security-Policy'].replace("connect-src 'self'","connect-src 'self' "+url.origin)
  }
  return{
    preview:{headers:pageHeaders},
    plugins:[{
      name:'preview-worker-cache-policy',
      configurePreviewServer(server){
        server.middlewares.use('/sw.js',(req,res,next)=>{
          for(const [key,value] of Object.entries(headers('/sw.js')))res.setHeader(key,value)
          next()
        })
      }
    }]
  }
})
