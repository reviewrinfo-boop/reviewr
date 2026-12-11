'use client'
import { useState } from 'react'

export type DraftState = {status:string;draft:string|null;approvedText:string|null}

export function ReplyEditor({reviewId,initial,liveReplies,onRefresh}:{
  reviewId:string;initial:DraftState|null;liveReplies:boolean;onRefresh:()=>void
}) {
  const [state,setState] = useState(initial)
  const [text,setText] = useState(initial?.draft ?? '')
  const [confirm,setConfirm] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function act(action:'draft'|'approve'|'refresh') {
    setBusy(true);setError('')
    try {
      const response = await fetch('/api/postproxy/reviews/'+encodeURIComponent(reviewId)+'/reply',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,text,confirm:action==='approve' && confirm}),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Poskusite znova.')
      setState(data)
      if (action==='draft') setText(data.draft ?? '')
      setConfirm(false)
      if (data.status==='published') onRefresh()
    } catch(e) {
      setError(e instanceof Error ? e.message : 'Poskusite znova.')
      if (action==='approve') onRefresh()
    } finally {setBusy(false)}
  }
  const button = 'rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-40'
  return <section className="mt-4 rounded-xl bg-[#f5f5f7] p-4">
    <p className="text-xs font-semibold text-[#6e6e73] mb-3">AI odgovor</p>
    {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}
    {!state && <button type="button" disabled={busy} onClick={()=>act('draft')} className={button+' bg-white text-[#0071e3]'}>{busy?'Pripravljam …':'Pripravi odgovor'}</button>}
    {state?.status==='draft' && <>
      <textarea aria-label="Uredi AI odgovor" rows={4} maxLength={2000} value={text} onChange={e=>{setText(e.target.value);setConfirm(false)}} className="w-full rounded-xl bg-white border border-gray-200 p-3 text-sm resize-y"/>
      <p className="text-xs text-[#6e6e73] mt-2">Pred objavo preverite in po potrebi uredite odgovor.</p>
      {liveReplies ? <>
        <label className="flex items-start gap-2 text-sm mt-4"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Potrjujem javno objavo tega odgovora na Googlu.</label>
        <button type="button" disabled={busy||!confirm||!text.trim()} onClick={()=>act('approve')} className={button+' mt-3 bg-[#0071e3] text-white'}>{busy?'Pošiljam …':'Potrdi in objavi'}</button>
      </> : <p className="text-xs text-[#6e6e73] mt-3">Testna različica – javna objava je izključena.</p>}
    </>}
    {state && ['sending','pending','unknown','failed'].includes(state.status) && <>
      <p className="text-sm">{state.approvedText}</p>
      <p className="text-xs mt-2 text-[#6e6e73]">{state.status==='failed'?'Objava ni uspela. Obrnite se na podporo.':state.status==='unknown'?'Objava še ni potrjena. Ne pošiljajte znova.':'Čakamo na potrditev objave.'}</p>
      <button type="button" disabled={busy} onClick={()=>act('refresh')} className={button+' mt-3 bg-white text-[#0071e3]'}>Preveri stanje</button>
    </>}
    {state?.status==='published' && <p className="text-sm">Objava potrjena.</p>}
    {state?.status==='generating' && <><p className="text-sm">Osnutek nastaja.</p><button type="button" onClick={onRefresh} className={button+' bg-white text-[#0071e3]'}>Osveži</button></>}
    {state?.status==='generation_failed' && <p className="text-sm">Priprava osnutka ni uspela. Obrnite se na podporo.</p>}
  </section>
}
