
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'
import Papa from 'papaparse'

const fmt = (n,cur='PHP') => (cur==='USD'?'$':'₱') + (Number(n||0)).toLocaleString(undefined,{maximumFractionDigits:2})
const today = () => new Date().toISOString().slice(0,10)
const ym = (d)=> (d||today()).slice(0,7)

export default function App(){
  const [fx,setFx] = useState(58.5) // PHP per USD
  const [month,setMonth] = useState(ym())
  const [goal,setGoal] = useState({ id:null, amount:0, currency:'PHP' })
  const [shops,setShops] = useState([]) // {id,name}

  const [sales,setSales] = useState([])
  const [expenses,setExpenses] = useState([])
  const [cash,setCash] = useState([])
  const [loading,setLoading] = useState(true)

  // initial load
  useEffect(()=>{ (async()=>{
    setLoading(true)
    // shops
    let { data: s, error: se } = await supabase.from('shops').select('id,name').order('name')
    if(se){ alert(se.message); return }
    if(!s || s.length===0){
      const defaults = ['Shopify','Shopee','Lazada','TikTok Shop','Etsy'].map(name=>({name}))
      const ins = await supabase.from('shops').insert(defaults).select('id,name')
      s = ins.data || []
    }
    setShops(s)

    await reloadAll(month)
    await loadGoal(month)

    setLoading(false)
  })() },[])

  async function reloadAll(m){
    const from = `${m}-01`, to = `${m}-31`
    const [{ data: sal }, { data: exp }, { data: ca }] = await Promise.all([
      supabase.from('sales').select('*').gte('date',from).lte('date',to).order('date',{ascending:false}),
      supabase.from('expenses').select('*').gte('date',from).lte('date',to).order('date',{ascending:false}),
      supabase.from('cash').select('*').gte('date',from).lte('date',to).order('date',{ascending:false})
    ])
    setSales(sal||[]); setExpenses(exp||[]); setCash(ca||[])
  }

  async function loadGoal(m){
    const [y, mm] = m.split('-').map(Number)
    const { data } = await supabase.from('monthly_goals').select('id,goal_amount,currency').eq('year',y).eq('month',mm).maybeSingle()
    setGoal({ id:data?.id||null, amount:data?.goal_amount||0, currency:data?.currency||'PHP' })
  }

  // derived
  const mtdSalesPHP = useMemo(()=> sales.reduce((a,b)=> a + (b.currency==='USD'? b.amount*fx : b.amount),0),[sales,fx])
  const mtdMarketingPHP = useMemo(()=> expenses.reduce((a,b)=> a + (b.currency==='USD'? b.amount*fx : b.amount),0),[expenses,fx])
  const roas = mtdMarketingPHP>0 ? (mtdSalesPHP/mtdMarketingPHP) : null

  const perShopTotalsPHP = useMemo(()=>{
    const map = {}; shops.forEach(s=> map[s.id]=0)
    sales.forEach(r=> map[r.shop_id]=(map[r.shop_id]||0)+(r.currency==='USD'? r.amount*fx: r.amount))
    return map
  },[sales,shops,fx])

  const goalPHP = goal.amount ? (goal.currency==='USD'? goal.amount*fx : goal.amount) : 0
  const progressPct = goalPHP ? Math.min(100,(mtdSalesPHP/goalPHP)*100) : 0

  // handlers
  async function addSale(e){
    e.preventDefault()
    const f=e.currentTarget
    const payload={
      date: f.date.value || today(),
      shop_id: Number(f.shop.value),
      currency: f.currency.value,
      amount: Number(f.amount.value||0),
      notes: f.notes.value || null
    }
    if(!payload.shop_id || !payload.amount) return alert('Choose a shop and enter amount.')
    const { data, error } = await supabase.from('sales').insert(payload).select().single()
    if(error){ alert(error.message); return }
    setSales(x=>[data,...x]); f.reset()
  }

  async function addExpense(e){
    e.preventDefault()
    const f=e.currentTarget
    const payload={
      date: f.date.value || today(),
      category: f.category.value,
      currency: f.currency.value,
      amount: Number(f.amount.value||0),
      notes: f.notes.value || null
    }
    if(!payload.category || !payload.amount) return alert('Enter category and amount.')
    const { data, error } = await supabase.from('expenses').insert(payload).select().single()
    if(error){ alert(error.message); return }
    setExpenses(x=>[data,...x]); f.reset()
  }

  async function addCash(e){
    e.preventDefault()
    const f=e.currentTarget
    const payload={
      date: f.date.value || today(),
      type: f.type.value, // cash_in | cash_out
      currency: f.currency.value,
      amount: Number(f.amount.value||0),
      notes: f.notes.value || null
    }
    if(!payload.amount) return alert('Enter amount.')
    const { data, error } = await supabase.from('cash').insert(payload).select().single()
    if(error){ alert(error.message); return }
    setCash(x=>[data,...x]); f.reset()
  }

  async function saveGoal(e){
    e.preventDefault()
    const [y, mm] = month.split('-').map(Number)
    const payload = { month:mm, year:y, goal_amount:Number(goal.amount||0), currency:goal.currency }
    let res
    if(goal.id) res = await supabase.from('monthly_goals').update(payload).eq('id',goal.id).select().single()
    else res = await supabase.from('monthly_goals').insert(payload).select().single()
    if(res.error){ alert(res.error.message); return }
    setGoal({ id:res.data.id, amount:res.data.goal_amount, currency:res.data.currency })
    alert('Monthly goal saved.')
  }

  async function exportCSV(){
    const monthStr = month
    const headers = ['type','date','shop','currency','amount','category','notes']
    const rows = []
    sales.forEach(s=>{
      const shop = shops.find(x=>x.id===s.shop_id)?.name || ''
      rows.push(['sale', s.date, shop, s.currency, s.amount, '', s.notes||''].join(','))
    })
    expenses.forEach(x=> rows.push(['expense',x.date,'',x.currency,x.amount,x.category||'',x.notes||''].join(',')))
    cash.forEach(x=> rows.push([x.type,x.date,'',x.currency,x.amount,'',x.notes||''].join(',')))
    const blob = new Blob([[headers.join(',')].concat(rows).join('\n')], {type:'text/csv'})
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`finance_${monthStr}.csv`; a.click()
  }

  async function importCSV(e){
    const file = e.target.files?.[0]; if(!file) return;
    const text = await file.text()
    const parsed = Papa.parse(text, { header:true }).data
    let ok=0, skip=0
    for(const r of parsed){
      const type=(r.type||'').toLowerCase()
      const date=r.date||today()
      const currency=(r.currency||'PHP').toUpperCase()
      const amount=Number(r.amount||0)
      if(!amount){ skip++; continue }
      if(type==='sale'){
        const shop = shops.find(s=> s.name === r.shop)
        const { error } = await supabase.from('sales').insert({
          date, shop_id: shop?.id || null, currency, amount, notes:r.notes||null
        })
        if(error){ skip++; } else ok++;
      }else if(type==='expense'){
        const { error } = await supabase.from('expenses').insert({
          date, category: r.category||'', currency, amount, notes:r.notes||null
        })
        if(error){ skip++; } else ok++;
      }else if(type==='cash_in' || type==='cash_out'){
        const { error } = await supabase.from('cash').insert({
          date, type, currency, amount, notes:r.notes||null
        })
        if(error){ skip++; } else ok++;
      } else skip++;
    }
    await reloadAll(month)
    alert(`Import complete. Added ${ok}, skipped ${skip}.`)
    e.target.value=''
  }

  if(loading) return <div className="shell">Loading…</div>

  return (
    <div className="shell">
      <h1>Finance Desk — Single Dashboard</h1>

      <div className="grid kpis">
        <div className="card"><label>Today’s Sales (PHP)</label><div style={{fontWeight:700}}>{fmt(sales.filter(s=>s.date===today()).reduce((a,b)=>a+(b.currency==='USD'?b.amount*fx:b.amount),0),'PHP')}</div></div>
        <div className="card"><label>MTD Sales (PHP)</label><div style={{fontWeight:700}}>{fmt(mtdSalesPHP,'PHP')}</div></div>
        <div className="card"><label>MTD Marketing Spend (PHP)</label><div style={{fontWeight:700}}>{fmt(mtdMarketingPHP,'PHP')}</div></div>
        <div className="card"><label>ROAS</label><div style={{fontWeight:700}}>{roas? roas.toFixed(2) : '—'}</div></div>
      </div>

      <div className="grid cards" style={{marginTop:14}}>
        <div className="card">
          <label>Monthly Target + FX</label>
          <div className="grid" style={{gridTemplateColumns:'repeat(12,1fr)',alignItems:'end',marginTop:8}}>
            <div style={{gridColumn:'span 3'}}><label>Month</label><br/><input type="month" value={month} onChange={async e=>{const m=e.target.value; setMonth(m); await reloadAll(m); await loadGoal(m)}}/></div>
            <div style={{gridColumn:'span 3'}}><label>FX (PHP per 1 USD)</label><br/><input type="number" step="0.0001" value={fx} onChange={e=>setFx(Number(e.target.value)||58.5)}/></div>
            <form onSubmit={saveGoal} style={{gridColumn:'span 6',display:'grid',gridTemplateColumns:'1fr 120px 120px',gap:8}}>
              <div><label>Monthly Target</label><br/><input type="number" value={goal.amount} onChange={e=>setGoal(g=>({...g,amount:e.target.value}))} placeholder="Amount"/></div>
              <div><label>Currency</label><br/><select value={goal.currency} onChange={e=>setGoal(g=>({...g,currency:e.target.value}))}><option>PHP</option><option>USD</option></select></div>
              <button className="btn primary">Save</button>
            </form>
          </div>
          <div style={{marginTop:12}}>
            <div className="muted">Overall Progress</div>
            <div className="bar"><i style={{width:`${progressPct}%`}}></i></div>
            <div className="muted" style={{marginTop:6}}>{goalPHP? `${fmt(mtdSalesPHP)} of ${fmt(goalPHP)} • ${progressPct.toFixed(1)}%` : 'Set a monthly target to track progress'}</div>
          </div>
        </div>

        <div className="card">
          <label>Import / Export</label>
          <div style={{display:'flex',gap:8,alignItems:'center',marginTop:8}}>
            <button className="btn" onClick={exportCSV}>Export CSV</button>
            <label className="btn">Import CSV<input type="file" accept=".csv" onChange={importCSV} style={{display:'none'}}/></label>
            <span className="pill">CSV: type,date,shop,currency,amount,category,notes</span>
          </div>
        </div>
      </div>

      <div className="grid cards" style={{marginTop:14}}>
        <div className="card">
          <label>Record Sale</label>
          <form onSubmit={addSale} className="grid" style={{gridTemplateColumns:'repeat(12,1fr)',gap:10,alignItems:'end',marginTop:8}}>
            <div style={{gridColumn:'span 2'}}><input name="date" type="date" placeholder="YYYY-MM-DD"/></div>
            <div style={{gridColumn:'span 3'}}>
              <select name="shop">
                {shops.map(s=> <option value={s.id} key={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div style={{gridColumn:'span 2'}}>
              <select name="currency"><option>PHP</option><option>USD</option></select>
            </div>
            <div style={{gridColumn:'span 3'}}><input name="amount" type="number" step="0.01" placeholder="Amount"/></div>
            <div style={{gridColumn:'span 2'}}><button className="btn primary">Add</button></div>
            <div style={{gridColumn:'span 12'}}><input name="notes" placeholder="Notes (optional)"/></div>
          </form>
        </div>

        <div className="card">
          <label>Record Expense</label>
          <form onSubmit={addExpense} className="grid" style={{gridTemplateColumns:'repeat(12,1fr)',gap:10,alignItems:'end',marginTop:8}}>
            <div style={{gridColumn:'span 2'}}><input name="date" type="date"/></div>
            <div style={{gridColumn:'span 4'}}><input name="category" placeholder="Category (e.g., Meta Ads)"/></div>
            <div style={{gridColumn:'span 2'}}><select name="currency"><option>PHP</option><option>USD</option></select></div>
            <div style={{gridColumn:'span 3'}}><input name="amount" type="number" step="0.01" placeholder="Amount"/></div>
            <div style={{gridColumn:'span 1'}}><button className="btn primary">Add</button></div>
            <div style={{gridColumn:'span 12'}}><input name="notes" placeholder="Notes (optional)"/></div>
          </form>
        </div>
      </div>

      <div className="grid cards" style={{marginTop:14}}>
        <div className="card">
          <label>Cash In/Out</label>
          <form onSubmit={addCash} className="grid" style={{gridTemplateColumns:'repeat(12,1fr)',gap:10,alignItems:'end',marginTop:8}}>
            <div style={{gridColumn:'span 2'}}><input name="date" type="date"/></div>
            <div style={{gridColumn:'span 3'}}>
              <select name="type"><option value="cash_in">Cash In</option><option value="cash_out">Cash Out</option></select>
            </div>
            <div style={{gridColumn:'span 2'}}><select name="currency"><option>PHP</option><option>USD</option></select></div>
            <div style={{gridColumn:'span 3'}}><input name="amount" type="number" step="0.01" placeholder="Amount"/></div>
            <div style={{gridColumn:'span 2'}}><button className="btn primary">Add</button></div>
            <div style={{gridColumn:'span 12'}}><input name="notes" placeholder="Notes (optional)"/></div>
          </form>
        </div>

        <div className="card">
          <label>Per‑shop totals (PHP)</label>
          <ul>
            {shops.map(s=> <li key={s.id}>{s.name}: <b>{fmt(perShopTotalsPHP[s.id]||0,'PHP')}</b></li>)}
          </ul>
        </div>
      </div>

      <div className="card" style={{marginTop:14}}>
        <label>Transactions (This Month)</label>
        <table className="table">
          <thead><tr><th>Date</th><th>Type</th><th>Shop/Category</th><th>Cur</th><th className="right">Amount</th><th>Notes</th></tr></thead>
          <tbody>
            {sales.map(t=>{
              const shop = shops.find(s=>s.id===t.shop_id)?.name || ''
              return <tr key={`s${t.id}`}><td>{t.date}</td><td><span className="pill">sale</span></td><td>{shop}</td><td>{t.currency}</td><td className="right">{fmt(t.amount,t.currency)}</td><td>{t.notes||''}</td></tr>
            })}
            {expenses.map(t=> <tr key={`e${t.id}`}><td>{t.date}</td><td><span className="pill">expense</span></td><td>{t.category||''}</td><td>{t.currency}</td><td className="right">{fmt(t.amount,t.currency)}</td><td>{t.notes||''}</td></tr>)}
            {cash.map(t=> <tr key={`c${t.id}`}><td>{t.date}</td><td><span className="pill">{t.type}</span></td><td></td><td>{t.currency}</td><td className="right">{fmt(t.amount,t.currency)}</td><td>{t.notes||''}</td></tr>)}
            {sales.length+expenses.length+cash.length===0 && <tr><td colSpan="6" className="muted">No transactions yet.</td></tr>}
          </tbody>
        </table>
      </div>

    </div>
  )
}
