'use client'
import { useEffect, useState } from 'react'
import { StarRating } from '@/components/ui/star-rating'
import { ReplyEditor, type DraftState } from './reply-editor'

type Review = { id:string; rating:number|null; text:string|null; reviewer:string|null; date:string; draftState:DraftState|null; replies:{id:string;text:string|null;status:string}[] }
type Page = { beta:boolean; liveReplies:boolean; total:number; page:number; perPage:number; reviews:Review[] }
export function PostproxyDashboard({ businessName }: {businessName:string}) {
  const [data,setData] = useState<Page|null>(null)
  const [page,setPage] = useState(1)
  const [revision,setRevision] = useState(0)
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    fetch('/api/postproxy/reviews?page='+page,{signal:controller.signal,cache:'no-store'})
      .then(async r => { const body = await r.json(); if (!r.ok) throw new Error(body.error); return body as Page })
      .then(body => { if (!controller.signal.aborted) setData(body) })
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Napaka pri nalaganju.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  },[page,revision])
  return (
    <div className="min-h-screen bg-[#f5f5f7] p-5 md:p-10 text-[#1d1d1f]">
      <div className="max-w-4xl mx-auto">
        <p className="text-sm text-[#6e6e73] mb-2">{businessName}</p>
        <h1 className="text-4xl font-semibold tracking-tight mb-2">Vaše Google ocene.</h1>
        <p className="text-sm text-[#6e6e73] mb-8">Ocene in odgovori povezane poslovne lokacije.</p>
        {error && <p role="alert" className="p-4 rounded-xl bg-red-50 text-red-700">{error}</p>}
        {loading ? <p className="text-sm text-[#6e6e73]">Nalagam ocene …</p> : data && !error && <>
          <div className="bg-white rounded-2xl p-6 mb-6">
            <p className="text-sm text-[#6e6e73]">Vse sinhronizirane ocene</p>
            <p className="text-4xl font-semibold mt-1">{data.total}</p>
          </div>
          <div className="space-y-4">
            {data.reviews.map(review => {
              const published = review.replies.find(r => r.status === 'published' || r.status === 'synced')
              const pending = review.replies.find(r => r.status === 'pending' || r.status === 'failed_waiting_for_retry')
              return <article key={review.id} className="bg-white rounded-2xl p-6 shadow-sm">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div><p className="font-semibold">{review.reviewer ?? 'Google uporabnik'}</p>
                    {review.rating !== null && <StarRating rating={review.rating}/>}</div>
                  <span className="text-xs text-[#6e6e73]">{new Date(review.date).toLocaleDateString('sl-SI')}</span>
                </div>
                <p className="text-sm leading-relaxed">{review.text ?? 'Ocena brez besedila.'}</p>
                {published ? <div className="mt-4 rounded-xl bg-[#f5f5f7] p-4"><p className="text-xs font-semibold text-[#6e6e73] mb-2">Objavljen odgovor</p><p className="text-sm">{published.text}</p></div> :
                  <p className="mt-4 text-xs font-medium text-[#6e6e73]">{pending ? 'Objava v teku' : 'Brez objavljenega odgovora'}</p>}
                {data.beta && !published && !pending && (!review.replies.length || review.draftState) &&
                  <ReplyEditor key={review.id+':'+revision} reviewId={review.id} initial={review.draftState}
                    liveReplies={data.liveReplies} onRefresh={()=>setRevision(n=>n+1)} />}
                {data.beta && pending && <button type="button" onClick={()=>setRevision(n=>n+1)}
                  className="mt-3 text-sm text-[#0071e3]">Osveži stanje</button>}
              </article>
            })}
            {!data.reviews.length && <p className="text-sm text-[#6e6e73]">Ni še sinhroniziranih ocen.</p>}
          </div>
          <div className="flex justify-between items-center mt-6 text-sm">
            <button disabled={page<=1} onClick={()=>setPage(p=>p-1)} className="text-[#0071e3] disabled:opacity-40">Prejšnja</button>
            <span className="text-[#6e6e73]">Stran {page}</span>
            <button disabled={page*data.perPage>=data.total} onClick={()=>setPage(p=>p+1)} className="text-[#0071e3] disabled:opacity-40">Naslednja</button>
          </div>
        </>}
      </div>
    </div>
  )
}
