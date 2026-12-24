import {exportLine} from './model.mjs'
export function el(tag, text, cls) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (cls) node.className = cls
  return node
}
export function a(text, url) {
  const link = el('a', text)
  link.href = url
  return link
}
export function btn(label, fn) {
  const control = el('button', label)
  control.type = 'button'
  control.onclick = fn
  return control
}
export const fmt = n => n.toLocaleString('en-CA')
const currency = new Intl.NumberFormat('en-CA', {style:'currency', currency:'CAD', minimumFractionDigits:0, maximumFractionDigits:2})
export const cad = n => n == null ? 'Unavailable' : currency.format(n)
export const charity = (bn,label,period) => a(label,'../#charity='+bn+(period ? '&period='+period : ''))
export const link = (id, fields = {}) => '?' + new URLSearchParams({corp:id,...fields}) + '#profile'
export const federal = id => 'https://ised-isde.canada.ca/cc/lgcy/fdrlCrpDtls.html?corpId='+id+'&lang=eng'
export function csv(name, lines) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', ...lines.map(exportLine)], {type:'text/csv;charset=utf-8'}))
  const download = a(name,url)
  download.download = 'nonprofit-'+name+'.csv'
  document.body.append(download)
  download.click()
  download.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export async function read(path, signal) {
  const response = await fetch(path,{signal})
  if (!response.ok) throw new Error('Could not read '+path)
  return response
}
export async function data(path, signal) {
  if (['./history.json','./directory.json'].includes(path) && typeof DecompressionStream==='function') {
    try {
      const reply = await read(path+'.gz',signal)
      const bytes = new Uint8Array(await reply.arrayBuffer())
      // Some proxies already decode a .gz response.
      if (bytes[0] !== 31 || bytes[1] !== 139) return JSON.parse(new TextDecoder().decode(bytes))
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      return await new Response(stream).json()
    } catch (err) {
      if (signal?.aborted) throw err
    }
  }
  return (await read(path, signal)).json()
}

// Dense time-series controls share a single tab stop. A corresponding
// select gives people on small touch screens another way to pick a bar.
export function chartKeys(plot, label) {
  plot.setAttribute('role','toolbar')
  plot.setAttribute('aria-label',label+'. Use left and right arrows to select a bar.')
  plot.onkeydown = event=>{
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const bars = [...plot.children]
    const i = bars.indexOf(event.target)
    if (i<0) return
    const end = bars.length-1
    const target = {ArrowLeft:Math.max(0,i-1),ArrowRight:Math.min(end,i+1),Home:0,End:end}[event.key]
    if (target == null) return
    event.preventDefault()
    bars[target].focus()
    bars[target].click()
  }
}
export function selectBar(bar, active) {
  bar.tabIndex = active ? 0 : -1
  bar.setAttribute('aria-pressed',String(active))
}
