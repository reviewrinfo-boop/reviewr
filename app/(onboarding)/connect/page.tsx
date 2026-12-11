'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogoWithText } from '@/components/logo'

type State = { connected?: boolean; ready?: boolean; placements?: {id:string;name:string}[]; error?: string }
export default function ConnectPage() {
  const router = useRouter()
  const [state, setState] = useState<State | null>(null)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function load() {
    try {
      const response = await fetch('/api/postproxy/connection', { cache: 'no-store' })
      const data: State = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Povezave ni bilo mogoče naložiti.')
      if (data.connected) { router.replace('/dashboard'); return }
      setState(data)
      setSelected(data.placements?.length === 1 ? data.placements[0].id : '')
      setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Poskusite znova.') }
  }
  useEffect(() => { void load() }, [])
  async function action(type: 'start' | 'select') {
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/postproxy/connection', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: type, placementId: selected }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Povezava ni uspela.')
      if (data.url) { window.location.assign(data.url); return }
      if (data.connected) { router.replace('/dashboard'); return }
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Poskusite znova.') }
    finally { setBusy(false) }
  }
  return (
    <main className="min-h-screen bg-[#f5f5f7] flex items-center justify-center px-5 py-12 text-[#1d1d1f]">
      <section className="w-full max-w-[480px]">
        <div className="flex justify-center mb-12"><LogoWithText height={32} /></div>
        <div className="bg-white rounded-[28px] p-8 sm:p-10 shadow-[0_8px_40px_rgba(0,0,0,0.06)]">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#6e6e73] mb-4">Nastavitev računa</p>
          <h1 className="text-3xl font-semibold tracking-tight mb-3">{state?.ready ? 'Izberite svojo lokacijo.' : 'Povežite svoje podjetje.'}</h1>
          <p className="text-sm leading-relaxed text-[#6e6e73] mb-8">{state?.ready ? 'Izberite eno poslovno lokacijo za upravljanje Google ocen.' : 'Povežite Google Business Profile. Reviewr ne bo objavil nobenega odgovora brez vaše potrditve.'}</p>
          {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3 mb-4">{error}</p>}
          {!state ? (
            <button type="button" onClick={load} className="w-full rounded-xl border p-3 text-sm">Ponovno naloži</button>
          ) : state.ready ? (
            <>
              <div className="space-y-2 mb-6">
                {state.placements?.map(p => (
                  <label key={p.id} className={'flex items-center gap-3 p-4 border rounded-xl cursor-pointer ' + (selected === p.id ? 'border-[#0071e3] bg-blue-50' : 'border-gray-200')}>
                    <input type="radio" name="location" value={p.id} checked={selected === p.id} onChange={() => setSelected(p.id)} className="accent-[#0071e3]" />
                    <span className="text-sm font-medium">{p.name}</span>
                  </label>
                ))}
                {!state.placements?.length && <p className="text-sm text-[#6e6e73]">Google še ni vrnil lokacij. Poskusite ponovno naložiti.</p>}
              </div>
              <button type="button" disabled={busy || !selected} onClick={() => action('select')} className="w-full bg-[#0071e3] text-white rounded-xl py-3.5 text-sm font-semibold disabled:opacity-50">{busy ? 'Povezovanje …' : 'Potrdi lokacijo'}</button>
              <button type="button" onClick={load} className="w-full text-sm text-[#0071e3] mt-4">Osveži lokacije</button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={() => action('start')} className="w-full bg-[#0071e3] text-white rounded-xl py-3.5 text-sm font-semibold disabled:opacity-50">{busy ? 'Povezovanje …' : 'Poveži Google Business'}</button>
          )}
          <p className="text-xs text-center text-[#86868b] mt-6">Varen dostop prek Google in Postproxy.</p>
        </div>
      </section>
    </main>
  )
}
