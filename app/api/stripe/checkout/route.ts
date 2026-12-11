import { NextRequest, NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const LIVE_PRICE_ID = 'price_1UjQX8LWyO44nyA6qRMgvqU4'
const json = (body:unknown,status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}})

// Legacy links must not create Checkout sessions or select archived prices.
export async function GET(req:NextRequest) {
  return NextResponse.redirect(new URL('/billing',req.url))
}

export async function POST(req:NextRequest) {
  if(req.headers.get('origin')!==req.nextUrl.origin) return json({error:'Invalid origin'},403)
  const supabase = await createClient()
  const {data:{user}} = await supabase.auth.getUser()
  if(!user) return json({error:'Prijavite se.'},401)
  const mode=process.env.REVIEWR_BILLING_MODE
  const secret=process.env.STRIPE_SECRET_KEY ?? ''
  const priceId=mode==='live'?LIVE_PRICE_ID:process.env.STRIPE_REVIEWR_TEST_PRICE_ID
  // Only test-mode checkout for explicitly approved beta users until production sign-off.
  if(mode!=='test' || !secret.startsWith('sk_test_') || !priceId ||
    !(process.env.REVIEWR_BETA_USER_IDS ?? '').split(',').map(s=>s.trim()).includes(user.id))
    return json({error:'Plačila še niso omogočena.'},503)
  try {
    const stripe=getStripe()
    const price=await stripe.prices.retrieve(priceId,{expand:['product']})
    if(price.livemode || !price.active || price.currency!=='eur' || price.unit_amount!==2300 ||
      price.recurring?.interval!=='month' || price.recurring.interval_count!==1 ||
      typeof price.product==='string' || price.product.deleted || !price.product.active)
      return json({error:'Cena ni pravilno nastavljena.'},503)
    const admin=createAdminClient()
    const {data:profile,error}=await admin.from('profiles').select('stripe_customer_id,stripe_subscription_id').eq('id',user.id).maybeSingle()
    if(error) throw error
    if(profile?.stripe_subscription_id || profile?.stripe_customer_id)
      return json({error:'Račun že ima povezavo s Stripe. Obrnite se na podporo.'},409)
    const session=await stripe.checkout.sessions.create({
      mode:'subscription',line_items:[{price:price.id,quantity:1}],
      payment_method_collection:'always',
      customer_email:user.email,
      client_reference_id:user.id,
      subscription_data:{metadata:{supabase_user_id:user.id,reviewr_plan:'reviewr'}},
      metadata:{supabase_user_id:user.id,reviewr_plan:'reviewr'},
      success_url:req.nextUrl.origin+'/billing?checkout=success',
      cancel_url:req.nextUrl.origin+'/billing?checkout=cancel',
    },{idempotencyKey:'reviewr-test-checkout:'+user.id+':'+new Date().toISOString().slice(0,10)})
    if(!session.url) throw new Error('Missing checkout URL')
    return json({url:session.url})
  }catch{
    return json({error:'Plačilne strani ni mogoče odpreti.'},503)
  }
}
