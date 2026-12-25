// Lưu cài đặt và danh sách trận trong thư mục dữ liệu của app. Mã bí mật được hệ điều hành mã hoá.
const fs = require('fs')
const path = require('path')

/** crypt: { encrypt(text) → string, decrypt(string) → text } */
function createStore(dir, crypt) {
  const file = path.join(dir, 'live.json')
  let data = { settings: {}, matches: [], secrets: {} }
  if (fs.existsSync(file)) {
    try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) } }
    catch { fs.copyFileSync(file, `${file}.hong-${Date.now()}`) } // giữ lại file hỏng để cứu
  }
  const save = () => {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
  }
  const secret = (k) => { try { return data.secrets[k] ? crypt.decrypt(data.secrets[k]) : '' } catch { return '' } }
  const setSecret = (k, v) => { if (v) data.secrets[k] = crypt.encrypt(v); else delete data.secrets[k]; save() }
  return {
    settings: () => data.settings,
    saveSettings: (p) => { data.settings = { ...data.settings, ...p }; save() },
    secret, setSecret,
    matches: () => data.matches,
    addMatches: (list) => { data.matches.push(...list); save() },
    saveMatch: (m) => { data.matches = data.matches.map((x) => (x.id === m.id ? m : x)); save() },
    removeMatch: (id) => { data.matches = data.matches.filter((x) => x.id !== id); save() },
    /** Kho phiên đăng nhập cho Supabase. */
    authStorage: { getItem: (k) => secret(`auth:${k}`) || null, setItem: (k, v) => setSecret(`auth:${k}`, v), removeItem: (k) => setSecret(`auth:${k}`, '') },
  }
}

module.exports = { createStore }
