// Created 2026-12-26. Only escaped book strings and trusted UI templates enter the DOM.
import { Plus, BookOpen, Bookmark, Library, Search, Settings2, Ellipsis, ArrowLeft,
  ArrowRight, ChevronRight, ChevronLeft, X, Check, Trash2, Download, Upload, Play, Pause,
  Headphones, List, LayoutGrid, ArrowUpDown, HardDrive, FileText, TextCursorInput, CircleCheck,
  FolderOpen, Volume2, Type, Minus, ShieldCheck, MoreHorizontal, FileUp, Archive, LockKeyhole, BookMarked } from 'lucide'
const icons = {Plus, BookOpen, Bookmark, Library, Search, Settings2, Ellipsis, ArrowLeft, ArrowRight,
  ChevronRight, ChevronLeft, X, Check, Trash2, Download, Upload, Play, Pause, Headphones, List,
  LayoutGrid, ArrowUpDown, HardDrive, FileText, TextCursorInput, CircleCheck, FolderOpen, Volume2, Type, Minus,
  ShieldCheck, MoreHorizontal, FileUp, Archive, LockKeyhole, BookMarked}
export const $ = selector => document.querySelector(selector)
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c])
export function icon(name, size=19) {
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+
    icons[name].map(([tag, attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'
}
export function button(id, glyph, label, attrs='') {
  return '<button class="square" id="'+id+'" title="'+escape(label)+'" aria-label="'+escape(label)+'" '+attrs+'>'+icon(glyph,21)+'</button>'
}
let timer
export function toast(message) {
  clearTimeout(timer)
  $('#toast').textContent=message
  timer=setTimeout(()=>{$('#toast').textContent=''},5000)
}
const dialog = $('#dialog')
export const close = () => dialog.close()
export function modal(title, content, locked=false) {
  dialog.innerHTML='<div class="row spread"><h2 id="dialog-title">'+escape(title)+'</h2>'+
    (locked?'':button('close','X','Close'))+'</div>'+content
  dialog.oncancel=e=>{if(locked)e.preventDefault()}
  dialog.onclick=e=>{if(!locked && e.target===dialog && !dialog.matches(':hover'))close()}
  if(!locked) $('#close').onclick=close
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}
export function showError(e){
  modal('Couldn’t complete this action','<p>'+escape(e.message||'Please try again.')+'</p>')
}
export function download(blob,name) {
  const url=URL.createObjectURL(blob), a=document.createElement('a')
  a.href=url
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export function pref(key, fallback) {
  try { return localStorage.getItem('jehu-'+key) ?? fallback } catch { return fallback }
}
export function remember(key,value) {
  try { localStorage.setItem('jehu-'+key,value) } catch { toast('Preferences cannot be saved on this device.') }
}
