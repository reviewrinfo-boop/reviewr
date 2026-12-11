import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { getStripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase/admin'

const json=(body:unknown,status=200)=>NextResponse.json(body,{status})
const objectId=(value:string|{id:string}|null|undefined)=>typeof value==='string'?value:value?.id

export async function POST(req:NextRequest){
  const priceId=process.env.STRIPE_REVIEWR_TEST_PRICE_ID
  const secret=process.env.STRIPE_WEBHOOK_SECRET
  if(process.env.REVIEWR_BILLING_MODE!=='test'||!priceId||!secret||
    !(process.env.STRIPE_SECRET_KEY??'').startsWith('sk_test_'))
    return json({error:'Sandbox billing disabled'},503)
  const stripe=getStripe()
  const signature=req.headers.get('stripe-signature')
  if(!signature) return json({error:'Missing signature'},400)
  let event:Stripe.Event
  try{event=stripe.webhooks.constructEvent(await req.text(),signature,secret)}
  catch{return json({error:'Invalid signature'},400)}
  if(event.livemode) return json({error:'Live event not allowed'},400)
  try{
    let subscriptionId:string|undefined
    if(event.type==='checkout.session.completed'||event.type==='checkout.session.async_payment_succeeded'){
      const session=event.data.object as Stripe.Checkout.Session
      if(session.mode!=='subscription'||session.metadata?.reviewr_plan!=='reviewr') return json({received:true})
      subscriptionId=objectId(session.subscription)
    }else if(event.type==='customer.subscription.created'||event.type==='customer.subscription.updated'||event.type==='customer.subscription.deleted'){
      subscriptionId=(event.data.object as Stripe.Subscription).id
    }else if(event.type==='invoice.paid'||event.type==='invoice.payment_failed'){
      const invoice=event.data.object as Stripe.Invoice
      subscriptionId=objectId(invoice.parent?.subscription_details?.subscription)
    }
    if(!subscriptionId) return json({received:true})
    // Retrieve current state, not the potentially out-of-order event snapshot.
    const sub=await stripe.subscriptions.retrieve(subscriptionId,{expand:['latest_invoice']})
    const userId=sub.metadata.supabase_user_id
    if(sub.livemode||sub.metadata.reviewr_plan!=='reviewr'||!userId||
      !/^[0-9a-f-]{36}$/i.test(userId)||
      !(process.env.REVIEWR_BETA_USER_IDS??'').split(',').map(s=>s.trim()).includes(userId))
      return json({received:true})
    const customerId=objectId(sub.customer)
    if(!customerId) throw new Error('Missing customer')
    const item=sub.items.data[0]
    const correctPlan=sub.items.data.length===1&&item?.price.id===priceId&&item.quantity===1
    const invoice=sub.latest_invoice
    const paid=!!(correctPlan&&sub.status==='active'&&invoice&&typeof invoice!=='string'&&
      invoice.status==='paid'&&invoice.currency==='eur'&&invoice.amount_paid>=2300)
    const admin=createAdminClient()
    const {data:existing,error:readError}=await admin.from('reviewr_billing_subscriptions')
      .select('stripe_subscription_id,stripe_customer_id').eq('user_id',userId).maybeSingle()
    if(readError) throw readError
    if(existing&&(existing.stripe_subscription_id!==sub.id||existing.stripe_customer_id!==customerId))
      return json({error:'Subscription conflict; support review required'},409)
    const row={user_id:userId,stripe_customer_id:customerId,stripe_subscription_id:sub.id,
      stripe_price_id:item?.price.id??priceId,status:sub.status,paid,livemode:false,updated_at:new Date().toISOString()}
    const saved=existing?await admin.from('reviewr_billing_subscriptions').update(row)
      .eq('user_id',userId).eq('stripe_subscription_id',sub.id)
      :await admin.from('reviewr_billing_subscriptions').insert(row)
    if(saved.error) throw saved.error
    return json({received:true})
  }catch{return json({error:'Subscription verification failed'},503)}
}
