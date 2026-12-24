import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useData, useUi, myOrgRole, orgExpired } from '../store'
import type { Org } from '../types'
import { confirmDialog, alertDialog, promptDialog } from '../lib/dialog'

const ROLE_LABEL: Record<string, string> = { owner: 'Chủ đơn vị', coach: 'HLV', viewer: 'Chỉ xem', jet_ref: 'Trọng tài JET (admin Giải JET)', jet_coach: 'HLV JET (chỉ đội được giao)' }
const PLAN_LABEL: Record<string, string> = { trial: 'Dùng thử', team: 'Đội', club: 'CLB / Học viện', custom: 'Riêng' }

/** Chủ đơn vị: xem và quản lý thành viên của đơn vị mình. */
export function OrgMembersModal(props: { onClose: () => void }) {
  const orgId = useUi((s) => s.orgId)
  const { orgs, orgMembers, profiles, session, addOrgMember, setOrgRole, removeOrgMember, regenCode } = useData()
  const [copied, setCopied] = useState(false)
  const org = orgs.find((o) => o.id === orgId)
  const isOwner = myOrgRole(orgId) === 'owner' || useData.getState().isSuper
  const members = orgMembers.filter((m) => m.orgId === orgId)
    .sort((a, b) => (a.role === 'owner' ? -1 : 0) - (b.role === 'owner' ? -1 : 0) || (profiles[a.userId] ?? '').localeCompare(profiles[b.userId] ?? ''))
  const [login, setLogin] = useState('')
  const [role, setRole] = useState('coach')
  const [msg, setMsg] = useState('')

  const add = async () => {
    if (!login.trim()) return
    const err = await addOrgMember(orgId, login, role)
    setMsg(err ?? 'Đã thêm. Hãy mời họ vào tuyến đội bằng nút 👤 ở module Thư viện.')
    if (!err) setLogin('')
  }

  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal card stack" onClick={(e) => e.stopPropagation()}>
        <div className="row"><b className="grow">Thành viên · {org?.name}</b><button className="icon-btn" onClick={props.onClose}>×</button></div>
        <div className="muted">Mỗi tài khoản chỉ thuộc một đơn vị. Chủ đơn vị thấy mọi tuyến đội; HLV chỉ thấy tuyến được mời vào. Trọng tài JET là admin riêng của Giải JET (không phải chủ đơn vị); HLV JET chỉ thấy đội JET được giao.</div>
        {isOwner && org && (
          <div className="card join-code-card">
            <div className="stack" style={{ gap: 2 }}>
              <span className="field-label">Mã tham gia đơn vị</span>
              <span className="join-code">{org.joinCode || '——'}</span>
              <span className="muted small-note">Gửi mã này cho HLV mới: khi đăng ký nhập mã là vào thẳng {org.name}. Họ chưa thấy tuyến nào cho tới khi bạn mời vào tuyến bằng nút 👤.</span>
            </div>
            <div className="stack">
              <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(org.joinCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}>{copied ? '✓ Đã copy' : 'Copy mã'}</button>
              <button className="btn sm ghost" onClick={async () => { if (await confirmDialog({ title: 'Đổi mã tham gia?', message: 'Mã cũ sẽ không dùng được nữa. HLV mới cần mã mới để vào đơn vị.', okText: 'Đổi mã' })) { const e = await regenCode(org.id); if (e) await alertDialog({ title: 'Không đổi được mã', message: e }) } }}>Đổi mã</button>
            </div>
          </div>
        )}
        <ul className="list">
          {members.map((m) => (
            <li key={m.userId} className="item" style={{ cursor: 'default' }}>
              <span className="grow"><b>{profiles[m.userId] || 'Thành viên'}</b>{m.userId === session?.user.id && <span className="muted"> (bạn)</span>}</span>
              {isOwner && m.userId !== session?.user.id ? (
                <>
                  <select style={{ width: 200 }} value={m.role} onChange={(e) => setOrgRole(orgId, m.userId, e.target.value)}>
                    {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <button className="icon-btn" title="Gỡ khỏi đơn vị" onClick={async () => { if (await confirmDialog({ title: 'Gỡ thành viên?', message: `Gỡ ${profiles[m.userId] || 'người này'} khỏi đơn vị. Họ sẽ không xem được dữ liệu của đơn vị nữa.`, okText: 'Gỡ', danger: true })) removeOrgMember(orgId, m.userId) }}>×</button>
                </>
              ) : <span className="tag">{ROLE_LABEL[m.role]}</span>}
            </li>
          ))}
        </ul>
        {isOwner && (
          <div className="card stack">
            <label className="field-label">Thêm người vào đơn vị (họ phải đăng ký tài khoản trước)</label>
            <div className="row">
              <input placeholder="Tên đăng nhập hoặc email" value={login} onChange={(e) => setLogin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
              <select style={{ width: 210 }} value={role} onChange={(e) => setRole(e.target.value)}>
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="btn primary" onClick={add}>Thêm</button>
            </div>
            {msg && <div className="muted">{msg}</div>}
          </div>
        )}
      </div>
    </div>
  )
}

/** Quản trị hệ thống: tạo đơn vị, đặt gói cước, ngày hết hạn. */
export function OrgAdminModal(props: { onClose: () => void }) {
  const { orgs, squads, createOrg, updateOrg } = useData()
  const [form, setForm] = useState({ name: '', owner: '', plan: 'trial', max: '', expires: '', areas: 'both' as NonNullable<Org['areas']> })
  const [msg, setMsg] = useState('')
  // Mã chủ (một lần) của các đơn vị lập trước, chưa có chủ.
  const [codes, setCodes] = useState<Record<string, string>>({})
  const loadCodes = async () => {
    const { data } = await supabase.from('org_owner_codes').select('org_id, code')
    setCodes(Object.fromEntries((data ?? []).map((r: { org_id: string; code: string }) => [r.org_id, r.code])))
  }
  useEffect(() => { void loadCodes() }, [])

  const create = async () => {
    if (!form.name.trim()) return setMsg('Nhập tên đơn vị.')
    const err = await createOrg(form.name.trim(), form.owner, form.plan, form.max ? +form.max : null, form.expires || null)
    let note = ''
    if (!err && form.areas !== 'both') {
      const o = useData.getState().orgs.find((x) => x.name === form.name.trim())
      const e2 = o ? await updateOrg(o.id, { areas: form.areas }) : 'không tìm thấy đơn vị vừa tạo'
      if (e2) note = ` Nhưng chưa đặt được loại đơn vị (${e2}). Hãy chọn lại ở danh sách phía trên (cần chạy lại schema.sql).`
    }
    let ownerNote = ''
    if (!err && !form.owner.trim()) {
      const o = useData.getState().orgs.find((x) => x.name === form.name.trim())
      const { data } = o ? await supabase.from('org_owner_codes').select('code').eq('org_id', o.id).maybeSingle() : { data: null }
      ownerNote = data ? ` Mã chủ đơn vị: ${data.code} (dùng một lần). Người chủ đăng ký tài khoản và nhập mã này ở ô "Mã đơn vị" để trở thành chủ.` : ' Chưa lấy được mã chủ (cần chạy lại schema.sql).'
      void loadCodes()
    }
    setMsg(err ?? `Đã tạo đơn vị “${form.name}”.${ownerNote}${note}`)
    if (!err) setForm({ name: '', owner: '', plan: 'trial', max: '', expires: '', areas: 'both' })
  }

  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="overview card stack" onClick={(e) => e.stopPropagation()}>
        <div className="row"><b className="grow">Quản lý đơn vị <span className="pill live">ADMIN HỆ THỐNG</span></b><button className="icon-btn" onClick={props.onClose}>×</button></div>
        <div className="ov-table">
          <div className="ov-row org-row ov-head"><span>Đơn vị · mã</span><span>Loại đơn vị</span><span>Gói</span><span>Tuyến tối đa</span><span>Hết hạn</span><span>Tuyến</span><span /></div>
          {orgs.map((o) => <OrgRow key={o.id} org={o} ownerCode={codes[o.id]} squads={squads.filter((s) => s.orgId === o.id).length} />)}
        </div>
        <div className="card stack">
          <b>Tạo đơn vị mới</b>
          <div className="org-form">
            <input placeholder="Tên đơn vị / CLB" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input placeholder="Tài khoản chủ đơn vị (để trống = lập đơn vị trước, chủ đăng ký sau bằng mã chủ)" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
            <select value={form.areas} title="Loại đơn vị" onChange={(e) => setForm({ ...form, areas: e.target.value as NonNullable<Org['areas']> })}>
              <option value="both">Loại: Đầy đủ</option><option value="coach">Loại: Phân tích video &amp; stats</option><option value="stream">Loại: Livestream</option>
            </select>
            <select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
              {Object.entries(PLAN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input type="number" min={1} placeholder="Số tuyến tối đa (trống = không giới hạn)" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} />
            <input type="date" title="Ngày hết hạn (trống = không hết hạn)" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} />
            <button className="btn primary" onClick={create}>Tạo đơn vị</button>
          </div>
          {msg && <div className="muted">{msg}</div>}
        </div>
      </div>
    </div>
  )
}

function OrgRow({ org, squads, ownerCode }: { org: Org; squads: number; ownerCode?: string }) {
  const { updateOrg } = useData()
  const [v, setV] = useState({ plan: org.plan, max: org.maxSquads?.toString() ?? '', expires: org.expiresOn ?? '' })
  const [saved, setSaved] = useState('')
  const dirty = v.plan !== org.plan || v.max !== (org.maxSquads?.toString() ?? '') || v.expires !== (org.expiresOn ?? '')
  const save = async () => {
    const err = await updateOrg(org.id, { plan: v.plan, maxSquads: v.max ? +v.max : null, expiresOn: v.expires || null })
    setSaved(err ?? 'Đã lưu')
  }
  return (
    <div className="ov-row org-row">
      <span className="item-title">{org.name} <button className="icon-btn edit" title="Đổi tên đơn vị" onClick={async () => { const n = await promptDialog({ title: 'Đổi tên đơn vị', value: org.name, validate: (x) => (x.trim() ? null : 'Nhập tên đơn vị') }); if (n && n !== org.name) { const e = await updateOrg(org.id, { name: n }); if (e) await alertDialog({ title: 'Chưa đổi được tên', message: e }) } }}>✎</button> <span className="tag">{org.joinCode}</span> {ownerCode && <span className="tag" title="Đơn vị chưa có chủ: người chủ đăng ký rồi nhập mã này ở ô Mã đơn vị (dùng một lần)" style={{ background: 'var(--accent)', color: '#0b0b0c' }}>Mã chủ: {ownerCode}</span>} {orgExpired(org) && <span className="badge DEF">Hết hạn</span>}
        <button className={`chip ${org.jetEnabled ? 'on' : ''}`} style={{ marginLeft: 6 }} title="Bật mục Giải JET (PRO.JET, JET, JR.JET, WJET) cho đơn vị này" onClick={async () => { const e = await updateOrg(org.id, { jetEnabled: !org.jetEnabled }); setSaved(e ?? '') }}>Giải JET {org.jetEnabled ? '✓' : ''}</button>
        <button className={`chip ${org.studium ? 'on' : ''}`} style={{ marginLeft: 6 }} title="Cho đơn vị này chọn kiểu bảng tỉ số Stu.dium" onClick={async () => { const e = await updateOrg(org.id, { studium: !org.studium }); setSaved(e ?? '') }}>Bảng Stu.dium {org.studium ? '✓' : ''}</button></span>
      <select value={org.areas ?? 'both'} title="Loại đơn vị" onChange={async (e) => { const r = await updateOrg(org.id, { areas: e.target.value as Org['areas'] }); setSaved(r ?? '') }}>
        <option value="both">Đầy đủ</option><option value="coach">Phân tích video &amp; stats</option><option value="stream">Livestream</option>
      </select>
      <select value={v.plan} onChange={(e) => setV({ ...v, plan: e.target.value })}>
        {Object.entries(PLAN_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <input type="number" min={1} placeholder="∞" value={v.max} onChange={(e) => setV({ ...v, max: e.target.value })} />
      <input type="date" value={v.expires} onChange={(e) => setV({ ...v, expires: e.target.value })} />
      <span>{squads}</span>
      <button className="btn sm primary" disabled={!dirty} onClick={save} title={saved}>{saved && !dirty ? '✓' : 'Lưu'}</button>
    </div>
  )
}
