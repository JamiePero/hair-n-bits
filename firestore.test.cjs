// Only runs against a local demo project. No production credentials required.
const {initializeTestEnvironment, assertFails, assertSucceeds} = require('@firebase/rules-unit-testing')
const {doc, collection, setDoc, updateDoc, getDocs, deleteDoc, query, where, serverTimestamp, setLogLevel} = require('firebase/firestore')
const {test} = require('node:test')
const fs = require('node:fs')
setLogLevel('silent')
test('store permissions', async t => {
  const env = await initializeTestEnvironment({
    projectId:'demo-hair-n-bits',
    firestore:{host:'127.0.0.1', port:8189, rules:fs.readFileSync('firestore.rules','utf8')}
  })
  t.after(()=>env.cleanup())
  await env.clearFirestore()
  const as = (uid, email_verified=true, email=uid+'@example.com') =>
    env.authenticatedContext(uid,{email,email_verified}).firestore()
  const owner=as('owner'), admin=as('staff'), buyer=as('buyer'), guest=env.unauthenticatedContext().firestore()
  const product = db=>doc(db,'products/item')
  const member = db=>doc(db,'storeAdmins/staff@example.com')
  const grant = {addedBy:'owner',createdAt:serverTimestamp()}
  const data = {name:'Sample',stock:3,price:25,category:'wigs',description:'',imageUrl:'',createdAt:serverTimestamp()}
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore()
    await setDoc(doc(db,'storeOwners/owner'),{active:true})
    await setDoc(doc(db,'orders/test'),{status:'paid',paystackRef:'test'})
    await setDoc(doc(db,'orders/unpaid'),{status:'pending'})
  })
  await t.test('only owner manages grants',async()=>{
    await assertFails(setDoc(member(buyer),grant))
    await assertFails(setDoc(doc(owner,'storeOwners/other'),{}))
    await assertSucceeds(setDoc(member(owner),grant))
    await assertSucceeds(getDocs(collection(owner,'storeAdmins')))
    await assertFails(getDocs(collection(admin,'storeAdmins')))
    await assertFails(deleteDoc(member(admin)))
    await assertFails(setDoc(doc(admin,'storeAdmins/other@example.com'),{...grant,addedBy:'staff'}))
  })
  await t.test('catalog CRUD and unverified access',async()=>{
    await assertSucceeds(setDoc(product(owner),data))
    await assertSucceeds(getDocs(collection(guest,'products')))
    await assertFails(updateDoc(product(buyer),{stock:4}))
    await assertFails(deleteDoc(product(guest)))
    await assertFails(deleteDoc(product(as('staff',false))))
    await assertFails(deleteDoc(product(as('owner',false))))
    await assertFails(updateDoc(product(admin),{stock:-1}))
    await assertSucceeds(updateDoc(product(admin),{stock:1}))
    await assertSucceeds(deleteDoc(product(admin)))
    await assertSucceeds(setDoc(product(admin),data))
    await assertSucceeds(deleteDoc(product(owner)))
  })
  await t.test('orders are private, only paid orders progress',async()=>{
    const ref=doc(admin,'orders/test')
    await assertFails(getDocs(collection(buyer,'orders')))
    await assertSucceeds(getDocs(collection(admin,'orders')))
    await assertFails(updateDoc(doc(owner,'orders/unpaid'),{status:'paid'}))
    await assertFails(updateDoc(ref,{status:'delivered'}))
    await assertFails(updateDoc(ref,{status:'shipped',total:0}))
    await assertSucceeds(updateDoc(ref,{status:'shipped'}))
    await assertSucceeds(updateDoc(ref,{status:'delivered'}))
    await assertFails(updateDoc(ref,{status:'paid'}))
  })
  await t.test('review submission, moderation and public query',async()=>{
    const ref=doc(buyer,'reviews/sample')
    const review={name:'Guest',rating:5,status:'pending',text:'Great sample',createdAt:serverTimestamp()}
    await assertFails(setDoc(ref,{...review,status:'published'}))
    await assertFails(setDoc(doc(as('unverified',false),'reviews/invalid'),review))
    await assertSucceeds(setDoc(ref,review))
    await assertFails(getDocs(collection(guest,'reviews')))
    await assertSucceeds(updateDoc(doc(admin,'reviews/sample'),{status:'published'}))
    await assertSucceeds(getDocs(query(collection(guest,'reviews'),where('status','==','published'))))
    await assertFails(deleteDoc(ref))
    await assertSucceeds(deleteDoc(doc(admin,'reviews/sample')))
  })
  await t.test('revocation takes effect without a new login',async()=>{
    await assertSucceeds(deleteDoc(member(owner)))
    await assertFails(setDoc(product(admin),data))
    await assertFails(getDocs(collection(admin,'orders')))
  })
})
