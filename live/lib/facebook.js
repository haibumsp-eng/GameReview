// Facebook Live Video API cho Page: tạo / kết thúc live bằng Page access token.
const GRAPH = 'https://graph.facebook.com/v26.0'

function facebookClient({ pageId, pageToken, fetch = global.fetch }) {
  async function post(path, params) {
    const res = await fetch(`${GRAPH}/${path}`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: pageToken }) })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || body.error) throw new Error(body.error?.message || `Facebook trả lỗi ${res.status}`)
    return body
  }
  return {
    async create({ title, description = '' }) {
      const v = await post(`${encodeURIComponent(pageId)}/live_videos`, { status: 'LIVE_NOW', title: title.slice(0, 250), description: description || title })
      return { id: v.id, url: v.secure_stream_url, watchUrl: `https://www.facebook.com/${pageId}/videos/${v.id}` }
    },
    async end(id) {
      await post(encodeURIComponent(id), { end_live_video: 'true' })
      return {}
    },
  }
}

module.exports = { facebookClient }
