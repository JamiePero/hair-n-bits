import { createContext, useContext, useEffect, useState } from 'react'
import {
  onIdTokenChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
} from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from '../firebase/config'

const AuthContext = createContext(null)

function watchAccess(account, setAccess) {
  if (!account?.emailVerified || !account.email || account.email.includes('/')) {
    setAccess({ user: account })
    return
  }
  let owner, admin, error = false
  const subscribe = (path, id, update) => onSnapshot(doc(db, path, id), {includeMetadataChanges:true}, snapshot => {
    if (!snapshot.metadata.fromCache) update(snapshot.exists())
  }, () => { error = true; update(false) })
  function publish() {
    if (owner !== undefined && admin !== undefined) {
      setAccess({ user:account, isOwner:owner, isAdmin:owner || admin, accessError:error })
    }
  }
  const stopOwner = subscribe('storeOwners', account.uid, value => { owner = value; publish() })
  const stopAdmin = subscribe('storeAdmins', account.email.toLowerCase(), value => { admin = value; publish() })
  return () => { stopOwner(); stopAdmin() }
}

export function AuthProvider({ children }) {
  const [access, setAccess] = useState({ loading:true })
  useEffect(() => {
    let stop
    const unsubscribe = onIdTokenChanged(auth, account => {
      stop?.()
      setAccess({ user:account, loading:true })
      stop = watchAccess(account, setAccess)
    })
    return () => { unsubscribe(); stop?.() }
  }, [])

  const loginWithEmail = (email, password) =>
    signInWithEmailAndPassword(auth, email, password)

  const signUpWithEmail = async (name, email, password) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password)
    if (name) await updateProfile(cred.user, { displayName: name })
    return cred
  }

  const loginWithGoogle = () =>
    signInWithPopup(auth, new GoogleAuthProvider())

  const logout = () => signOut(auth)

  return (
    <AuthContext.Provider value={{ ...access, loginWithEmail, signUpWithEmail, loginWithGoogle, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
