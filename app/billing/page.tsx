import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { CheckoutButton } from './checkout-button'

export const dynamic='force-dynamic'

export default async function BillingPage({searchParams}:{searchParams:{checkout?:string}}){
  const supabase=await createClient()
  const {data:{user}}=await supabase.auth.getUser()
  const enabled=!!user && process.env.REVIEWR_BILLING_MODE==='test' &&
    (process.env.STRIPE_SECRET_KEY??'').startsWith('sk_test_') &&
    !!process.env.STRIPE_REVIEWR_TEST_PRICE_ID &&
    (process.env.REVIEWR_BETA_USER_IDS??'').split(',').map(s=>s.trim()).includes(user.id)
  return <main className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] px-5 py-20 flex justify-center">
    <div className="max-w-md w-full">
      <Link href="/" className="font-semibold tracking-tight text-xl">reviewr.</Link>
      <h1 className="text-4xl font-semibold tracking-tight mt-8">Vaša naročnina.</h1>
      <p className="text-[#6e6e73] mt-3 mb-8">En paket. Ena poslovna lokacija.</p>
      <section className="bg-white rounded-3xl p-8">
        <p className="text-sm font-semibold">Reviewr</p>
        <p className="text-5xl font-semibold tracking-tight mt-3">23 € <span className="text-base font-normal text-[#6e6e73]">/ mesec</span></p>
        <ul className="text-sm space-y-3 my-7"><li>Google Business ocene</li><li>AI osnutki odgovorov</li><li>Urejanje in potrditev pred objavo</li></ul>
        {searchParams.checkout==='success'&&<p className="text-sm mb-4">Vrnili ste se s plačilne strani. Naročnina še ni potrjena; preveriti moramo stanje plačila.</p>}
        {searchParams.checkout==='cancel'&&<p className="text-sm mb-4">Plačilo je bilo prekinjeno.</p>}
        {user?<CheckoutButton enabled={enabled}/>:<div className="space-y-3">
          <Link href="/signup" className="block text-center rounded-full bg-[#1d1d1f] py-3 text-white font-medium">Ustvari račun</Link>
          <Link href="/login" className="block text-center text-sm text-[#0071e3]">Že imate račun? Prijavite se.</Link>
        </div>}
      </section>
      {enabled&&<p className="text-sm text-[#6e6e73] mt-4">Testno okolje. Brez dejanskih plačil.</p>}
    </div>
  </main>
}
