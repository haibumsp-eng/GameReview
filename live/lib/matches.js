// Nhập lịch cả ngày: mỗi dòng một trận "Đội nhà - Đội khách" (hoặc "vs"), thêm "| tên giải" nếu khác giải chung.
const crypto = require('crypto')

function parseSchedule(text, { league = '', boardId = '', stats = false } = {}) {
  const matches = []
  const bad = []
  for (const line of String(text).split('\n').map((l) => l.trim()).filter(Boolean)) {
    const [teams, own] = line.split('|').map((x) => x.trim())
    const sides = teams.split(/\s+(?:vs\.?|v|-|–)\s+/i).map((x) => x.trim())
    if (sides.length !== 2 || !sides[0] || !sides[1]) { bad.push(line); continue }
    matches.push({ id: crypto.randomUUID(), home: sides[0], away: sides[1], league: own || league, boardId, stats: !!(stats && boardId), status: 'pending', links: {} })
  }
  return { matches, bad }
}

module.exports = { parseSchedule }
