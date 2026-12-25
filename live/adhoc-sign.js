// Ký "ad-hoc" cho app macOS (không cần tài khoản Apple). Không có chữ ký hợp lệ, Mac chip M báo "đã hỏng" và không cho mở.
// Có ad-hoc: Mac chỉ báo "nhà phát triển chưa xác minh" và cho mở bằng Open / Open Anyway.
const { execFileSync } = require('child_process')
const path = require('path')
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
}
