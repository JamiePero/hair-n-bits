import { VerifyEmail } from '../components/AdminTeam'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { deleteDoc, addDoc, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'

function ReviewForm() {
  const { user, loading } = useAuth()
  const [rating, setRating] = useState(0)
  const [status, setStatus] = useState('')
  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = form.get('name').trim()
    const text = form.get('text').trim()
    if (!name || text.length < 10 || !rating) return setStatus('Enter a name, select stars and write at least 10 characters.')
    setStatus('saving')
    try {
      await addDoc(collection(db,'reviews'), { name, rating, text, status:'pending', createdAt:serverTimestamp() })
      setStatus('sent')
    } catch {
      setStatus('We couldn’t save your review. Please try again.')
    }
  }
  return <aside className="surface-card review-panel">
    <h2>Write a review</h2>
    {loading ? <p>Checking sign-in…</p> : !user ? <>
      <p>Sign in to share your experience with Hair 'N' Bits.</p>
      <Link className="btn-primary mt-6" to="/auth" state={{from:'/reviews'}}>Sign in to review</Link>
    </> : !user.emailVerified ? <VerifyEmail user={user} purpose="Writing a review" /> : status === 'sent'  ? <p role="status">Thank you! Your review is awaiting approval.</p> :
      <form onSubmit={submit} className="grid gap-5 mt-6">
        <fieldset><legend>Your rating</legend>
          <div className="flex">{[1,2,3,4,5].map(n =>
            <label key={n} className="cursor-pointer">
              <input type="radio" required name="rating" value={n} checked={rating===n} onChange={()=>setRating(n)} className="sr-only peer" aria-label={n===1?'1 star':n+' stars'} />
              <span aria-hidden="true" className="block p-2 text-2xl peer-focus-visible:outline" style={{color:'var(--accent)'}}>{n<=rating?'★':'☆'}</span>
            </label>)}</div>
        </fieldset>
        <label>Public name<input className="input-field mt-2" required maxLength={50} name="name" /></label>
        <label>Your review<textarea className="input-field mt-2" required minLength={10} maxLength={800} rows={4} name="text" placeholder="What did you buy? How did it work for you?" /></label>
        <small>Your name and review will be public after approval.</small>
        {status && status!=='saving' && <div role="alert">{status}</div>}
        <button className="btn-primary" disabled={status==='saving'}>{status==='saving'?'Sending…':'Submit review'}</button>
      </form>}
  </aside>
}

function Moderation({id,status}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState(false)
  const [removing,setRemoving] = useState(false)
  const published = status==='published'
  async function change(remove=false) {
    setBusy(true)
    setError(false)
    try {
      if (remove) await deleteDoc(doc(db,'reviews',id))
      else await updateDoc(doc(db,'reviews',id), { status:published?'pending':'published' })
    } catch { setError(true) }
    finally { setBusy(false) }
  }
  return <div className="mt-4 flex flex-wrap gap-4 items-center">
    <span className="capitalize">{status}</span>
    <button className="btn-outline" disabled={busy} onClick={()=>change()}>{published?'Unpublish':'Publish'}</button>
    {removing ? <>
      <button disabled={busy} className="btn-primary" onClick={()=>change(true)}>Permanently delete review</button>
      <button disabled={busy} onClick={()=>setRemoving(false)}>Cancel</button>
    </> : <button disabled={busy} onClick={()=>setRemoving(true)}>Delete review</button>}
    {error && <span role="alert">Couldn’t update review. Try again.</span>}
  </div>
}

export function ReviewList({moderate=false, preview=false}) {
  const [rows,setRows] = useState(null)
  const [attempt,retry] = useState(0)
  useEffect(()=>{
    const ref = collection(db,'reviews')
    return onSnapshot(moderate ? ref : query(ref,where('status','==','published')), snap=>{
      const data = snap.docs.map(d=>({...d.data(),id:d.id})).filter(r=>
        typeof r.name==='string' && typeof r.text==='string' && Number.isInteger(r.rating) &&
        r.rating>=1 && r.rating<=5 && ['pending','published'].includes(r.status))
      setRows(data.sort((a,b)=> (moderate && a.status!==b.status ? a.status.localeCompare(b.status) :
        (b.createdAt?.seconds||0)-(a.createdAt?.seconds||0))))
    },()=>setRows(false))
  },[moderate,attempt])
  if (preview && !rows?.length) return null
  if (rows===null) return <p role="status">Loading reviews…</p>
  if (!rows) return <div role="alert">Reviews are unavailable right now. <button className="underline" onClick={()=>{setRows(null);retry(attempt+1)}}>Try again</button></div>
  if (!rows.length) return <div className="review-panel surface-card"><h2>{moderate?'No reviews yet':'Be the first to review us'}</h2>
    {!moderate && <p>Have you shopped with us? Tell other shoppers about the fit, finish or feel of your purchase.</p>}</div>
  const cards = (preview ? rows.slice(0,3) : rows).map(r=><article className="surface-card review-panel" key={r.id}>
      <strong>{r.name}</strong>
      <div role="img" aria-label={r.rating+' out of 5 stars'} style={{color:'var(--accent)'}}>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</div>
      <p className="whitespace-pre-wrap">{r.text}</p>
      {moderate && <Moderation id={r.id} status={r.status} />}
    </article>)
  if (preview) return <section className="home-reviews" aria-label="Published customer reviews">
    <div className="edit-heading"><h2>Latest <em>reviews</em></h2></div>
    <div className="grid gap-5 md:grid-cols-3">{cards}</div>
  </section>
  return <div className="grid gap-5 min-w-0">
    {!moderate && <h2>{(rows.reduce((sum,r)=>sum+r.rating,0)/rows.length).toFixed(1)} / 5 · {rows.length} {rows.length===1?'review':'reviews'}</h2>}
    {cards}
  </div>
}

export function ReviewQueue() { return <ReviewList moderate /> }

export default function ReviewsPage() {
  const {user} = useAuth()
  return <main className="boutique-page">
    <p className="campaign-kicker">Hair 'N' Bits</p>
    <h1>Customer <em>reviews</em></h1>
    <div className="boutique-grid items-start mt-10">
      <ReviewList />
      <ReviewForm key={user?.uid} />
    </div>
  </main>
}
