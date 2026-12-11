'use client'
import { useState } from 'react'
import Link from 'next/link'

export function CheckoutButton({enabled}:{enabled:boolean}) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function checkout(){
    setBusy(true);setError('')
    try{
      const response=await fetch('/api/stripe/checkout',{method:'POST'})
      const data=await response.json()
      if(!response.ok) throw new Error(data.error)
      window.location.assign(data.url)
    }catch(e){setError(e instanceof Error?e.message:'Poskusite znova.');setBusy(false)}
  }
  return <div className="space-y-3">
    <button type="button" disabled={!enabled||busy} onClick={checkout} className="w-full rounded-full bg-[#1d1d1f] py-3 text-white font-medium disabled:opacity-40">{busy?'Odpiram …':'Nadaljuj na varno plačilo'}</button>
    {!enabled&&<p className="text-sm text-[#6e6e73]">Plačila še niso omogočena.</p>}
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    <Link href="/" className="block text-center text-sm text-[#6e6e73]">Nazaj na začetno stran</Link>
  </div>
}
