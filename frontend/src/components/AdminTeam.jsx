import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { sendEmailVerification } from 'firebase/auth'
import toast from 'react-hot-toast'
import { db } from '../firebase/config'

export function VerifyEmail({user, purpose}) {
  const [sent, setSent] = useState(false)
  async function verify() {
    try {
      await sendEmailVerification(user)
      setSent(true)
    } catch { toast.error('Could not send verification. Please try again later.') }
  }
  return <div className="text-center px-6 py-10">
    <h1 className="font-display text-3xl mb-5">Verify your email</h1>
    <p className="mb-5">{purpose} requires a verified email. After verification, sign out and back in.</p>
    <button className="btn-primary" disabled={sent} onClick={verify}>{sent ? 'Check your inbox' : 'Send verification email'}</button>
  </div>
}

export default function AdminTeam({owner}) {
  const [members, setMembers] = useState(null)
  const [email, setEmail] = useState('')
  const [action, setAction] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => onSnapshot(collection(db,'storeAdmins'), snap =>
    setMembers(snap.docs.map(d => d.id)), () => setError('Could not load admin access. Check owner permissions.')), [])
  async function submit() {
    setBusy(true)
    try {
      const ref = doc(db, 'storeAdmins', action.email)
      if (action.remove) await deleteDoc(ref)
      else await setDoc(ref, {addedBy: owner.uid, createdAt: serverTimestamp()})
      toast.success(action.remove ? 'Admin access removed' : 'Admin access granted')
      setAction(null)
      setEmail('')
    } catch { toast.error('Access change failed. Check your permissions and connection.') }
    finally { setBusy(false) }
  }
  function request(e) {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    if (address === owner.email.toLowerCase() || members.includes(address)) return toast.error('Already on the team')
    if (!/^[^@ /]+@[^@ /]+[.][^@ /]+$/.test(address)) return toast.error('Enter a valid email address')
    setAction({email:address})
  }
  return <section className="surface-card p-6 max-w-3xl mx-auto space-y-5">
    <h2 className="font-display text-3xl">Manage admins</h2>
    <p>Admins manage products, orders and reviews, including customer delivery details. Only the owner can manage this team.</p>
    <p className="text-sm">No invitation is sent. Ask the person to sign in with Google or create an account with this email and visit /admin to verify it.</p>
    <form onSubmit={request} className="flex flex-wrap gap-3">
      <input aria-label="Admin email" className="input-field flex-1 min-w-0" type="email" required maxLength={254} placeholder="Admin email" value={email} onChange={e=>setEmail(e.target.value)} />
      <button disabled={!members || !!action || !!error} className="btn-primary">Add admin</button>
    </form>
    {action && <div className="surface-card p-4 space-y-4 break-words" role="alert">
      <p>{action.remove ? 'Revoke access for ' : 'Grant admin access to '}{action.email}?</p>
      <button className="btn-primary mr-3" disabled={busy} onClick={submit}>{action.remove ? 'Revoke access' : 'Grant access'}</button>
      <button className="btn-outline" disabled={busy} onClick={()=>setAction(null)}>Cancel</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    <p className="break-all">{owner.email} · Owner</p>
    {members?.map(id=><div key={id} className="flex flex-wrap items-center justify-between gap-3">
      <span className="break-all">{id}</span>
      <button disabled={!!action} className="btn-outline" onClick={()=>setAction({email:id, remove:true})}>Remove access</button>
    </div>)}
  </section>
}
