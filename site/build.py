#!/usr/bin/env python3
"""Ghép menu, chân trang và nội dung thành 4 file HTML trong public/download/ (website giới thiệu, địa chỉ /download/).
Sửa chữ ở đây rồi chạy: python3 site/build.py. Màu sắc, bố cục: public/download/assets/site.css. Xem thử: python3 -m http.server 5190 -d public/download"""
import pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'download'
APP = 'https://gamereview.haibum-sp.workers.dev/?web=1'
REL = 'https://github.com/haibumsp-eng/GameReview/releases/download/desktop-latest/'
MAIL = 'haibum.sp@gmail.com'

MARK = '''<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><g stroke="currentColor" stroke-width="4" stroke-linecap="round"><circle cx="50" cy="44" r="36"/><path d="M50 8v20M50 60v20M14 44h23M69 44h17M25.3 21Q44.3 44 25.3 67M74.7 21Q55.7 44 74.7 67"/></g><path d="M39.5 29.5v29l25.5-14.5z" stroke="#bedf00" stroke-width="4" stroke-linejoin="round"/><path stroke="currentColor" stroke-width="2.5" stroke-linecap="round" d="M14 93h72M14 88v10M86 88v10M26 93v4M38 93v4M50 93v4M62 93v4M74 93v4"/></svg>'''
LOGO = f'<a class="logo" href="index.html" aria-label="GameReview, trang chủ">{MARK}<span>GAME <b>REVIEW</b></span></a>'
BALL = '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="{w}" aria-hidden="true"><circle cx="50" cy="50" r="48"/><path d="M50 2v96M2 50h96M17 15Q42 50 17 85M83 15Q58 50 83 85"/></svg>'
COURT = '<rect class="pt" x="50.5" y=".5" width="49" height="58"/><path class="ln" d="M.5 .5h149v139H.5zM50.5 .5v58h49v-58M9 .5v29.4A67.5 67.5 0 0 0 141 29.9V.5M66 12h18"/><circle class="ln" cx="75" cy="58" r="18"/><circle class="ln" cx="75" cy="15.75" r="2.4"/>'
def court(label): return f'<svg class="court" viewBox="0 0 150 140" role="img" aria-label="{label}">{COURT}</svg>'
def vid(n, alt, cls=''):
    v = f'<video src="assets/video/{n}.mp4" poster="assets/video/{n}.webp" muted loop playsinline preload="none" aria-label="{alt}"></video>'
    return f'<div class="frame {cls}">{v}</div>' if cls is not None else v

def page(name, title, desc, body, cur):
    links = [('index.html', 'Trang chủ'), ('huong-dan.html', 'Hướng dẫn sử dụng'), ('goi-dich-vu.html', 'Gói dịch vụ')]
    nav = ''.join(f'<a href="{h}"{" aria-current=page" if h == cur else ""}>{t}</a>' for h, t in links)
    html = f'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#080809">
<link rel="icon" href="assets/favicon.svg">
<link rel="stylesheet" href="assets/site.css">
</head>
<body>
<header class="nav">{LOGO}
<nav class="links" aria-label="Menu chính">{nav}</nav>
<a class="btn login" href="{APP}">Đăng nhập</a><a class="btn lime" href="tai-app.html">Dùng thử</a>
<button class="burger" aria-label="Mở menu" aria-expanded="false"><svg width="22" height="14" viewBox="0 0 22 14" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 2h20M1 12h20"/></svg></button>
</header>
<main>
{body}
</main>
<footer class="dark" data-tone="dark"><div class="wrap">
<div class="ft"><div>{LOGO}<span class="mut">Liên hệ</span><br><a class="mail" href="mailto:{MAIL}">{MAIL}</a></div>
<ul>{''.join(f'<li><a href="{h}">{t}</a></li>' for h, t in links)}</ul>
<ul><li><a href="tai-app.html">Tải app cho máy tính</a></li><li><a href="{APP}">Đăng nhập</a></li></ul></div>
</div></footer>
<script src="assets/site.js"></script>
</body>
</html>'''
    (OUT / name).write_text(html, encoding='utf-8')

# ------------------------------------------------------------------ Trang chủ
STEPS = [('m1', 'Dán link YouTube trận đấu. Mỗi hiệp hay hiệp phụ là một video riêng cũng được.', ''),
         ('m3', 'Xem như bình thường. Gặp pha cần nói thì bấm I lúc bắt đầu, O lúc kết thúc, rồi chọn tấn công hay phòng thủ.', ''),
         ('m4', 'Gắn cầu thủ, loại tình huống và ghi chú cho tình huống đó.', 'tall')]
def lane(c, items): return f'<div class="l {c}">' + ''.join(f'<i style="--a:{a};--b:{b}"></i>' for a, b in items) + '</div>'
TL = '<div class="lanes"><span style="color:#bedf00">TC</span>' + lane('', [(6, 7), (30, 5), (46, 8), (72, 6), (88, 5)]) + '<span style="color:#ff6b4a">PT</span>' + lane('d', [(17, 7), (59, 6), (80, 5)]) + '</div>'
Q = [(19, 8), (13, 17), (2, 3)]
BARS = ''.join(f'<div><i style="--v:{a}"></i><i style="--v:{b}"></i><span>Q{i+1}</span></div>' for i, (a, b) in enumerate(Q))
def nle():
    rows = [[(3, ''), (1, 'g'), (2, 'x'), (4, ''), (1, 'x'), (2, ''), (1, 'g'), (3, 'x')], [(1, 'x'), (3, ''), (1, ''), (2, 'g'), (2, 'x'), (1, ''), (4, '')], [(2, 'g'), (2, ''), (1, 'x'), (1, ''), (3, 'x'), (2, 'g'), (1, ''), (2, '')]]
    return '<div class="nle" aria-hidden="true">' + ''.join('<div>' + ''.join(f'<i class="{c}" style="--f:{f}"></i>' for f, c in r) + '</div>' for r in rows) + '</div>'
def chip(n, t): return f'<span class="chip" data-p="{n}"><b class="num">{n}</b>{t}</span>'
def clip(t, who, play, p, d=''): return f'<div class="clip {d}" data-p="{p}"><b class="num">{t}</b><span>{who}</span><span>{play}</span></div>'
PAD = [('2PT', '+2', 'g'), ('2PT', 'miss', ''), ('3PT', '+3', 'g'), ('3PT', 'miss', ''), ('FT', '+1', 'g'), ('FT', 'miss', ''), ('OREB', '', ''), ('DREB', '', ''), ('AST', '', ''), ('STL', '', ''), ('BLK', '', ''), ('TOV', 'tự mất', ''), ('TOV', 'bị steal', ''), ('PF', '', ''), ('SF', '', '')]
pad = ''.join(f'<i class="{c}">{a}{f"<small>{b}</small>" if b else ""}</i>' for a, b, c in PAD)
import json
BOX = json.loads((pathlib.Path(__file__).parent / 'box.json').read_text())
box = '<table class="box"><thead><tr>' + ''.join(f'<th>{h}</th>' for h in BOX['head']) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td{" class=p" if i == 3 else ""}>{c}</td>' for i, c in enumerate(r)) + '</tr>' for r in BOX['rows']) + '</tbody></table>'

FEATS = f'''
<article class="card rv"><h3>Lọc theo cầu thủ hoặc loại tình huống</h3><p>Lưu thành danh sách phát riêng. Số 7 chỉ cần xem phần của số 7.</p>
<div class="art filt" aria-hidden="true"><div class="chips">{chip(4,'Minh')}{chip(7,'Nam')}{chip(9,'Đức')}{chip(11,'Tuấn')}{chip(23,'Khoa')}</div>
{clip('0:36','#7 Nam, #4 Minh','Pick &amp; Roll','7 4')}{clip('2:28','#23 Khoa','Ném 3 điểm','23')}{clip('3:34','#7 Nam','Turnover','7')}{clip('4:47','#4 Minh','Man-to-man','4','d')}{clip('5:41','#7 Nam, #23 Khoa','Fast break','7 23')}</div></article>
<article class="card rv"><h3>Khoanh cầu thủ ngay trên hình</h3><p>Video dừng đúng khung hình bạn chọn và hiện tối đa 3 vòng khoanh, cả đội nhìn vào là thấy ai đứng sai vị trí.</p>
<div class="art spot"><svg viewBox="90 60 780 502" role="img" aria-label="Khung hình trận đấu tối đi, hai cầu thủ số 7 và số 4 được khoanh sáng"><defs><clipPath id="sp"><rect x="300" y="196" width="88" height="190" rx="12"/><rect x="412" y="142" width="86" height="172" rx="12"/></clipPath></defs>
<image href="assets/spot.webp" width="1000" height="562" style="filter:brightness(.4)"/><image href="assets/spot.webp" width="1000" height="562" clip-path="url(#sp)"/>
<g fill="none" stroke="#bedf00" stroke-width="4"><rect x="300" y="196" width="88" height="190" rx="12"/><rect x="412" y="142" width="86" height="172" rx="12"/></g>
<g font-family="Archivo" font-weight="700" font-size="17" fill="#0b0c00"><rect x="300" y="160" width="82" height="28" rx="7" fill="#bedf00"/><text x="311" y="180">#7 Nam</text><rect x="412" y="106" width="90" height="28" rx="7" fill="#bedf00"/><text x="422" y="126">#4 Minh</text></g></svg></div></article>
<article class="card rv"><h3>Bình luận dưới từng tình huống</h3><p>HLV phó và trợ lý góp ý ngay trên pha đó, khỏi chụp màn hình gửi qua Zalo.</p>
<div class="art" aria-hidden="true">{clip('0:36','#7 Nam, #4 Minh','Pick &amp; Roll','')}<div style="height:10px"></div>
<div class="msg"><i>AN</i><div><b>Trợ lý An</b>Minh lên màn hơi thấp, hậu vệ lách qua được.</div></div>
<div class="msg"><i>HÙ</i><div><b>HLV Hùng</b>Mai tập lại pha này: màn cao hơn một bước.</div></div>
<div class="msg" style="margin-bottom:44px"><i>AN</i><div><b>Trợ lý An</b>Em xếp vào 15 phút đầu buổi.</div></div></div></article>
<article class="card rv"><h3>Ghép thành một file video</h3><p>Các tình huống đã lọc được cắt và ghép ngay trên máy bạn, xuất ra file để gửi cho cầu thủ.</p>
<div class="art join" aria-hidden="true"><div class="src"><i></i><i></i><i></i><i></i></div><svg width="26" height="56" viewBox="0 0 26 56" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2v50M4 43l9 10 9-10"/></svg><div class="out"><i></i><i></i><i></i><i></i></div><div class="fn"><span>Nam: các pha tấn công.mp4</span><span>0:33</span></div></div></article>'''

FAQ = [('Tôi có phải tải video trận đấu về máy không?', 'Không. GameReview chỉ cần link YouTube của trận.'),
       ('Tôi dùng Mac có được không?', 'Được. App có bản riêng cho Mac chip Apple, Mac chip Intel và Windows, cách dùng như nhau.'),
       ('Khác gì phần mềm thống kê giải đấu đang dùng?', 'Bạn không cần mượn máy Windows vì app chạy được cả trên Mac, và stats nằm cùng chỗ với video trận đấu. Hết trận là có box score và shot chart để in phát cho đội.')]

home = f'''
<section class="hero dark" data-tone="dark"><div class="beam"></div>
<div class="w w-court" aria-hidden="true">{court('')}<div style="display:flex;justify-content:space-between;margin-top:10px"><span>Shot chart</span><b class="num">12/27</b></div></div>
<div class="w w-bars" aria-hidden="true"><div style="display:flex;justify-content:space-between;align-items:center"><span>U16 Sao Mai<small>vs Hải Âu</small></span><b class="num" style="font-size:24px">34<span style="color:#77777f">–28</span></b></div><div class="bars">{BARS}</div></div>
<div class="w w-ball" aria-hidden="true">{BALL.format(w=2)}<span class="num">23</span><small>điểm, #7 Nam</small></div>
<div class="w w-tl" aria-hidden="true"><span class="w-key"><kbd>I</kbd><kbd>O</kbd></span>Timeline{TL}</div>
<svg class="play" style="left:17vw;top:420px" width="90" height="70" aria-hidden="true"><path d="M4 4C40 6 66 24 74 58"/><path class="h" d="M62 50l12 10 6-14"/></svg>
<svg class="play" style="right:18.5vw;top:352px" width="80" height="110" aria-hidden="true"><path d="M74 4C30 14 14 50 14 96"/><path class="h" d="M4 86l10 13 11-12"/></svg>
<div class="hero-in"><span class="pill">Phần mềm mổ băng và thống kê cho HLV bóng rổ</span>
<h1>Mổ băng một trận đấu mà không cần mở phần mềm dựng phim.</h1>
<p>Dán link YouTube của trận, bấm I ở đầu tình huống và O ở cuối. GameReview xếp các pha theo cầu thủ, theo tấn công hay phòng thủ, nên buổi họp đội ngày mai bạn chỉ việc bấm phát. Stats của trận cũng ghi ngay trong đó, tải app về laptop là dùng.</p>
<a class="btn lime big" href="tai-app.html">Mổ thử trận gần nhất của đội</a></div>
<div class="screen"><img src="assets/hero.webp" srcset="assets/hero-960.webp 960w,assets/hero.webp 1920w" sizes="100vw" width="1920" height="964" alt="Huấn luyện viên đứng trong nhà thi đấu, xem lại trận đấu trên màn chiếu, dưới sàn là các mũi tên chiến thuật và timeline"></div>
</section>

<section class="sec dark" data-tone="dark"><div class="wrap">
<div class="head rv"><h2>9 giờ tối hết trận, 1 giờ sáng vẫn còn cắt băng</h2></div>
<div class="cards3">
<div class="card"><div class="clock num" aria-hidden="true">21:00</div>{nle()}<p>Bạn kéo thanh thời gian trong Premiere hay CapCut, cắt từng pha cho kịp gửi đội trước buổi tập.</p></div>
<div class="card"><span class="who num" aria-hidden="true">7</span><div class="scrub" aria-hidden="true"><div class="bar"></div><div class="t"><span>0:00</span><span>40:00</span></div></div><p>Muốn số 7 xem lại những lần mất bóng của em ấy, bạn phải tua lại cả 40 phút để tìm.</p></div>
<div class="card"><div class="split"><p>Người ghi stats ngồi với giấy bút, hoặc phải mượn một chiếc laptop Windows vì phần mềm thống kê chuẩn chỉ chạy trên đó. Hết trận, số liệu nằm một nơi, video nằm một nơi, chẳng ai ghép lại.</p>
<div class="apart" aria-hidden="true"><div class="sheet">{''.join('<i class="m"></i>' if i % 5 and (i * 7) % 3 == 0 else '<i></i>' for i in range(35))}</div><b></b><div class="vid"></div></div></div></div>
</div>
<p class="state rv">GameReview làm thay phần cắt và tìm, để thời gian của bạn dành cho việc xem và sửa lỗi cho đội.</p>
</div></section>

<section class="sec white" data-tone="light"><div class="wrap">
<div class="head rv"><h2>Video và số liệu của một trận, giờ nằm cùng một chỗ</h2></div>
<div class="duo"><div class="card rv"><h3>Mổ băng</h3><p>Đánh dấu, lọc và cắt tình huống ngay trên video YouTube.</p>{vid('m6','Lọc tình huống theo cầu thủ rồi phát danh sách')}</div>
<div class="card rv"><h3>Live stats</h3><p>Ghi đủ thống kê một trận trên laptop, hết trận là có box score.</p>{vid('s4','Ghi một cú ném 3 điểm và người kiến tạo')}</div></div>
</div></section>

<section class="dark" data-tone="dark" style="padding-top:clamp(90px,11vw,170px)">
<div class="wrap"><div class="head rv"><h2><span class="giant">Mổ băng</span><span class="sub">từ link YouTube đến danh sách tình huống</span></h2><p>Video cứ để trên YouTube, bạn không phải tải về và cũng không cần biết dựng phim.</p></div></div>
<div class="steps"><ol>{''.join(f'<li><span class="n num" aria-hidden="true">{i+1}</span><p>{t}</p>{vid(v, t)}</li>' for i, (v, t, c) in enumerate(STEPS))}</ol>
<div class="stage-w"><div class="stage" aria-hidden="true">{''.join(vid(f'h{i+1}', '') for i in range(len(STEPS)))}</div></div></div>
<div class="wrap" style="padding-top:clamp(80px,10vw,150px);padding-bottom:clamp(150px,16vw,240px)"><div class="head rv"><h2>Đánh dấu xong, bạn có thể</h2></div><div class="feats">{FEATS}</div></div>
</section>

<section class="sec white" data-tone="light"><div class="wrap">
<div class="head rv"><h2><span class="giant">Live stats</span><span class="sub">ghi cả trận ngay trên laptop</span></h2><p>Có bản cho cả Mac và Windows, tải về cài một lần là dùng.</p></div>
<div class="bento">
<div class="card c3 rv"><h3>Đủ các pha một trận cần</h3><p>Ném 2 điểm, 3 điểm góc và trên vòng cung, ném phạt, rebound tấn công và phòng thủ, kiến tạo, cướp bóng, mất bóng, các loại lỗi, time-out, thay người, bóng luân phiên.</p><div class="art"><div class="pad" aria-hidden="true">{pad}</div></div></div>
<div class="card c3 rv"><h3>Ghi vị trí ném trên sơ đồ sân</h3><p>Chạm vào chỗ cầu thủ ném. Hết trận có sẵn shot chart.</p><div class="art">{court('Shot chart của trận mẫu, chạm vào sân để thêm cú ném')}</div></div>
<div class="card c2 rv"><h3>Tự đếm lỗi đồng đội và time-out</h3><p>Phần mềm báo khi đối phương bắt đầu được ném phạt và khi đội đã dùng hết time-out của giai đoạn đó.</p><div class="art foul" aria-hidden="true"><div><span>Lỗi đội</span>{'<i class="d f"></i>'*5}<b class="tag">BONUS</b></div><div><span>Time-out</span>{'<i class="d f"></i>'*3}<b class="tag n">TO 3/3</b></div></div></div>
<div class="card c2 rv"><h3>Bấm nhầm vẫn lấy lại được</h3><p>Máy chủ tự lưu bản cũ trong lúc ghi, xoá nhầm một pha hay cả loạt pha đều khôi phục được.</p><div class="art snap" aria-hidden="true"><div><span>20:14, tỉ số 24–21</span><span>86 pha</span></div><div><span>20:21, tỉ số 30–25</span><span>104 pha</span></div><div class="now"><span>20:27, tỉ số 34–28</span><span>Khôi phục</span></div></div></div>
<div class="card c2 rv"><h3>Nhập danh sách đội trong vài giây</h3><p>Dán thẳng hai cột số áo và tên từ Excel, hoặc lấy đội hình trận trước rồi sửa số áo.</p><div class="art" aria-hidden="true"><div class="xl"><div><span>A</span><span>B</span></div><div><span>4</span><span>Minh</span></div><div><span>7</span><span>Nam</span></div><div><span>9</span><span>Đức</span></div><div><span>11</span><span>Tuấn</span></div></div></div></div>
<div class="card c6 rv"><div class="boxhd"><div><h3>Box score và chỉ số phân tích</h3><p>+/-, chỉ số hiệu suất EFF, điểm trong khu vực sơn, điểm phản công nhanh. In ra PDF phát cho đội, hoặc tải CSV về mở bằng Excel.</p></div><div class="num" aria-hidden="true">34<span>–28</span></div></div><div class="scroll" tabindex="0" aria-label="Box score của trận mẫu">{box}</div></div>
</div></div></section>

<section class="sec grey" data-tone="light"><div class="wrap org">
<div class="rv"><h2>Dùng chung cho cả ban huấn luyện</h2><p>Chủ CLB mời HLV vào bằng mã 6 số và chia theo từng tuyến đội như U14, U16 hay đội tuyển trường. HLV nào cũng chỉ thấy đội mình phụ trách.</p></div>
<div class="rv" aria-hidden="true"><div class="code">{''.join(f'<i class="num">{c}</i>' for c in '482915')}</div>
{''.join(f'<div class="team">{BALL.format(w=6)}<b>{a}</b><span>{b}</span></div>' for a, b in [('U14','HLV An'),('U16','HLV Hùng'),('Đội tuyển trường','HLV Hùng, HLV Linh')])}</div>
</div></section>

<section class="sec dark" data-tone="dark"><div class="wrap"><div class="head rv"><h2>Câu hỏi thường gặp</h2></div>
<div class="faq">{''.join(f'<details{" open" if i == 0 else ""}><summary>{q}</summary><p>{a}</p></details>' for i, (q, a) in enumerate(FAQ))}</div></div></section>

<section class="lime-sec" data-tone="light"><svg viewBox="0 0 150 140" aria-hidden="true">{COURT}</svg><div class="wrap"><h2>Trận gần nhất của đội bạn đang nằm trên YouTube.</h2><p>Mở nó trong GameReview, đánh dấu 5 tình huống đầu tiên rồi tự đo xem mất bao lâu.</p><a class="btn ink big" href="tai-app.html">Bắt đầu mổ băng</a></div></section>'''
page('index.html', 'GameReview: mổ băng và thống kê cho HLV bóng rổ', 'Dán link YouTube của trận, bấm I và O để đánh dấu tình huống, lọc theo cầu thủ, ghi stats và xuất box score.', home, 'index.html')

# ------------------------------------------------------------------ Hướng dẫn
K = lambda *k: ' '.join(f'<kbd>{x}</kbd>' for x in k)
MB = [
('them-tran', 'm1', 'Thêm trận bằng link YouTube', 'Thêm trận', ['Ở cột <b>Thư viện</b>, chọn tuyến đội rồi bấm <b>+ Thêm trận</b>.', 'Đặt tên trận và chọn ngày thi đấu.', 'Dán link từng hiệp vào đúng ô. Link đọc được sẽ hiện dấu ✓ bên cạnh.', 'Có hiệp phụ thì bấm <b>+ Thêm OT</b>. Xong bấm <b>Lưu trận</b>.'], 'Cả trận chỉ có một video thì dán vào ô đầu tiên, các ô còn lại để trống.'),
('cau-thu', 'm2', 'Nhập danh sách cầu thủ', 'Nhập cầu thủ', ['Ở khung <b>Cầu thủ</b>, bấm <b>Nhập danh sách</b>.', 'Mỗi dòng một người: số áo rồi tên. Dán thẳng hai cột từ Excel hay Google Sheets cũng được.', 'Xem dòng báo có bao nhiêu cầu thủ hợp lệ, rồi bấm <b>Thêm</b>.'], 'Trận nào đổi số áo, mở trận đó rồi bấm <b>Số áo trận này</b>. Số áo mặc định của đội vẫn giữ nguyên.'),
('danh-dau', 'm3', 'Đánh dấu tình huống', 'Đánh dấu', [f'Cho video chạy. Tới đầu tình huống, bấm {K("I")}.', f'Hết tình huống, bấm {K("O")}. Tình huống hiện ngay trên timeline.', 'Chọn <b>Tấn công</b> hoặc <b>Phòng thủ</b>.', f'Đặt nhầm điểm vào thì bấm {K("Esc")} để huỷ.'], f'Muốn nhanh hơn, bấm {K("A")} cho pha tấn công hoặc {K("D")} cho pha phòng thủ ngay khi pha vừa xảy ra. App tự lấy đoạn trước và sau đó theo số giây bạn đặt ở ô <b>Trước</b>, <b>Sau</b> phía trên video.'),
('gan', 'm4', 'Gắn cầu thủ, loại tình huống và nhận xét', 'Gắn thông tin', ['Bấm vào tình huống trên timeline hoặc trong danh sách.', 'Chọn cầu thủ liên quan, chọn nhiều người được. Pha của cả đội thì chọn <b>Cả đội</b>.', 'Chọn loại tình huống có sẵn hoặc tự gõ.', 'Viết nhận xét. App tự lưu, không cần bấm nút.'], f'Đoạn cắt bị lệch thì dùng nút <b>−1</b> / <b>+1</b> để chỉnh từng giây, hoặc dừng video ở chỗ đúng rồi bấm {K("⇧I")} hay {K("⇧O")}.'),
('khoanh', 'm5', 'Khoanh cầu thủ trên hình', 'Khoanh cầu thủ', ['Dừng video đúng khung hình cần nói.', 'Bấm <b>Khoanh cầu thủ tại khoảnh khắc đang dừng</b>.', 'Kéo chuột trên video để vẽ khung, tối đa 3 khung, rồi chọn tên cho từng khung.', 'Bấm <b>Lưu khoanh</b>, sau đó <b>Xem thử</b>.'], 'Khi phát tình huống này, video tự dừng ở khung hình đó, tối phần còn lại rồi chạy tiếp.'),
('loc', 'm6', 'Lọc, lưu playlist và phát cho đội', 'Lọc và phát', ['Ở khung <b>Tình huống</b>, bấm tên cầu thủ, chọn <b>Tấn công</b> / <b>Phòng thủ</b> hoặc loại pha.', 'Bấm <b>Lưu playlist</b> và đặt tên để lần sau mở lại.', 'Bấm <b>Phát danh sách lọc</b>. Các pha chạy nối tiếp nhau, kèm nhận xét trên video.'], f'Lúc họp đội, bấm {K("F")} để phóng toàn màn hình. Nút 🔗 cạnh tên playlist sẽ copy link cho HLV cùng tuyến.'),
('binh-luan', 'm7', 'Bình luận dưới tình huống', 'Bình luận', ['Chọn một tình huống.', 'Gõ ý kiến ở khung <b>Bình luận</b> rồi bấm <b>Gửi</b>.', 'HLV cùng tuyến mở tình huống đó ra là đọc và trả lời được.'], ''),
('xuat', 'm8', 'Xuất thành file video', 'Xuất video', ['Lọc các tình huống muốn gửi, rồi bấm <b>Tải video</b>.', '<b>Quay lại từ YouTube</b>: không cần file gốc. App phát các pha và quay lại, mất đúng bằng độ dài các pha.', '<b>Cắt từ file gốc</b>: chọn file video của trận có sẵn trong máy, app cắt và ghép ngay trên máy bạn.', 'Chọn có hiện nhận xét của HLV trong video hay không, rồi bấm nút bắt đầu.'], 'Trong lúc quay từ YouTube, đừng thu nhỏ hay che cửa sổ app, và đừng rê chuột lên video.'),
]
LS = [
('tao-tran', 's1', 'Tạo trận mới', 'Tạo trận', ['Vào <b>Live Stats</b>, chọn tuyến đội rồi bấm <b>+ Trận mới</b>.', 'Nhập tên đội nhà và đội khách.', 'Chọn ngày và thời lượng mỗi hiệp.', 'Bấm <b>Tạo trận</b>.'], 'Trận đã thêm bên Mổ băng cũng có sẵn trong danh sách trận ở đây, không cần tạo lại.'),
('danh-sach', 's2', 'Nhập danh sách hai đội', 'Danh sách đội', ['Đội nhà: bấm <b>Lấy cầu thủ của tuyến</b>, sửa số áo và bỏ tick người vắng.', 'Đội khách: bấm <b>Nhập danh sách đội</b>, rồi <b>Dán danh sách</b>.', 'Dán hai cột số áo và tên, bấm <b>Thêm vào danh sách</b>, rồi <b>Lưu</b>.'], 'Đã từng gặp đội này thì chọn <b>Lấy từ trận trước…</b> rồi chỉ sửa số áo.'),
('vao-san', 's3', 'Đưa 5 người vào sân, chạy đồng hồ', 'Vào sân', ['Bấm mũi tên ↑ trên ô cầu thủ để đưa vào sân. Mỗi đội 5 người.', 'Chọn đội thắng nhảy bóng. App tự giữ mũi tên bóng luân phiên.', f'Bấm <b>Chạy</b> hoặc phím {K("Space")} để chạy và dừng đồng hồ.'], ''),
('nem-vao', 's4', 'Ghi cú ném vào và kiến tạo', 'Ném vào', ['Bấm vào cầu thủ vừa ném.', 'Chạm vào chỗ ném trên sơ đồ sân.', 'Bấm <b>2PT +2</b> hoặc <b>3PT +3</b>. Tỉ số tự cộng.', 'App hỏi ai kiến tạo: chọn số áo, hoặc <b>Không có</b>.'], 'Bật <b>Trong paint</b> hoặc <b>Fast break</b> trước khi ghi để có điểm trong khu vực sơn và điểm phản công nhanh.'),
('nem-truot', 's5', 'Ghi cú ném trượt và rebound', 'Ném trượt', ['Chọn người ném, chạm vị trí, rồi bấm <b>miss</b>.', 'App hỏi kết quả của pha trượt: rebound tấn công, rebound phòng thủ hay bóng ra ngoài.', 'Chọn người bắt được bóng.'], ''),
('loi', 's6', 'Ghi lỗi và ném phạt', 'Lỗi, ném phạt', ['Chọn người phạm lỗi, bấm <b>PF</b> (lỗi cá nhân) hoặc <b>SF</b> (lỗi khi đang ném rổ).', 'Chọn người bị phạm lỗi và số quả phạt, bấm <b>Bắt đầu ném phạt</b>.', 'Bấm <b>Vào</b> hoặc <b>Trượt</b> cho từng quả.'], 'Lỗi kỹ thuật của HLV hay ghế dự bị có nút riêng cạnh tên đội: <b>TF HLV</b>, <b>TF ghế</b>. Đủ lỗi đồng đội, app hiện <b>BONUS</b>.'),
('thay-nguoi', 's7', 'Thay người và time-out', 'Thay người', ['Bấm ↓ ở người ra, rồi ↑ ở người vào.', 'Bấm nút <b>TO</b> cạnh tên đội khi đội xin time-out. Con số cho biết đã dùng mấy lần trên tổng số được phép.'], ''),
('sua', 's8', 'Sửa pha ghi nhầm', 'Sửa pha', ['Ở cột <b>Play-by-play</b>, bấm ✎ cạnh pha cần sửa để đổi loại pha, cầu thủ hay vị trí.', 'Bấm × để xoá pha đó.', f'Bấm <b>Undo</b> hoặc {K("Ctrl", "Z")} để bỏ pha vừa ghi.'], 'Lỡ xoá cả loạt pha: vào <b>Box score</b>, bấm <b>Khôi phục bản cũ</b> rồi chọn bản muốn quay lại.'),
('box-score', 's9', 'Xem box score, phân tích và in cho đội', 'Box score', ['Mở thẻ <b>Box score</b> để xem chỉ số từng cầu thủ, cả trận hoặc từng hiệp.', 'Mở thẻ <b>Phân tích</b> để xem điểm theo hiệp, nguồn điểm, đội hình 5 người và shot chart.', 'Bấm <b>PDF</b> để in hoặc lưu file, <b>CSV</b> để mở bằng Excel.', 'Thẻ <b>Biên bản</b> dành cho bàn thư ký ghi điểm, lỗi và time-out.'], ''),
]
def guide(items):
    toc = ''.join(f'<li><a href="#{i}"><span class="num">{n+1}</span>{s}</a></li>' for n, (i, v, t, s, d, tip) in enumerate(items))
    body = ''.join(f'''<article class="gs" id="{i}"><h3><span class="num">{n+1}</span>{t}</h3><div class="shotbox">{vid(v, t, None)}</div><ol class="do">{''.join(f'<li>{x}</li>' for x in d)}</ol>{f'<p class="tip">{tip}</p>' if tip else ''}</article>''' for n, (i, v, t, s, d, tip) in enumerate(items))
    return f'<div class="guide"><ol class="toc">{toc}</ol><div>{body}</div></div>'
def keys(rows): return '<div class="keys">' + ''.join(f'<div>{K(*k)}<span>{t}</span></div>' for k, t in rows) + '</div>'

hd = f'''
<section class="top dark" data-tone="dark"><div class="beam"></div><div class="wrap" style="position:relative"><div class="head"><h1>Hướng dẫn sử dụng</h1><p>Mỗi phần có hình động quay từ chính app. Làm theo từng bước bên dưới, bấm vào hình để xem to hơn.</p></div>
<div class="jump"><a href="#mo-bang"><h3>Mổ băng</h3><span>8 phần, từ thêm trận đến xuất video</span></a><a href="#live-stats"><h3>Live stats</h3><span>9 phần, từ tạo trận đến in box score</span></a><a href="tai-app.html"><h3>Tải app</h3><span>Cài trên Mac và Windows</span></a></div></div></section>
<section class="dark" data-tone="dark" id="mo-bang" style="padding:60px 0 clamp(90px,10vw,150px)"><div class="wrap"><h2 class="giant" style="margin-bottom:clamp(40px,5vw,80px)">Mổ băng</h2>{guide(MB)}
<div style="margin-top:clamp(70px,8vw,120px)"><h3>Phím tắt khi mổ băng</h3>{keys([(('Space',),'Phát / dừng'),(('J','L'),'Lùi / tới 5 giây'),(('I','O'),'Điểm vào / điểm ra'),(('A','D'),'Đánh dấu nhanh tấn công / phòng thủ'),(('⇧I','⇧O'),'Sửa điểm vào / ra của tình huống đang chọn'),(('F','T'),'Toàn màn hình / xem rộng'),(('Del',),'Xoá tình huống đang chọn'),(('Esc',),'Huỷ, hoặc thoát khỏi ô đang gõ')])}</div></div></section>
<section class="sec white" data-tone="light" id="live-stats"><div class="wrap"><h2 class="giant" style="margin-bottom:clamp(40px,5vw,80px)">Live stats</h2>{guide(LS)}
<div style="margin-top:clamp(70px,8vw,120px)"><h3>Phím tắt khi ghi stats</h3>{keys([(('Space',),'Chạy / dừng đồng hồ thi đấu'),(('Ctrl','Z'),'Bỏ pha vừa ghi'),(('K',),'Phát / dừng video của trận'),(('J','L'),'Video lùi / tới 5 giây')])}</div></div></section>
<section class="sec grey" data-tone="light"><div class="wrap head"><h2>Chưa rõ chỗ nào?</h2><p style="margin-bottom:30px">Gửi email kèm ảnh chụp màn hình chỗ bạn đang vướng.</p><a class="btn ink big" href="mailto:{MAIL}">{MAIL}</a></div></section>'''
page('huong-dan.html', 'Hướng dẫn sử dụng GameReview', 'Hướng dẫn từng bước phần Mổ băng và Live stats của GameReview, có hình động.', hd, 'huong-dan.html')

# ------------------------------------------------------------------ Tải app
MACS = [('Mở file vừa tải', 'Vào thư mục <b>Downloads</b>, bấm đúp file GameReview đuôi <b>.dmg</b>.'),
        ('Kéo vào Applications', 'Kéo biểu tượng <b>GameReview</b> thả vào thư mục <b>Applications</b> bên cạnh.'),
        ('Mở app lần đầu', 'Mở GameReview trong Applications. Máy sẽ báo “GameReview” Not Opened. Bấm <b>Done</b>, đừng bấm Move to Trash.'),
        ('Vào phần bảo mật của máy', 'Mở <b>System Settings</b>, chọn <b>Privacy &amp; Security</b>, kéo xuống mục <b>Security</b> gần cuối.'),
        ('Cho phép mở', 'Cạnh dòng “GameReview” was blocked, bấm <b>Open Anyway</b>.'),
        ('Xác nhận', 'Bấm <b>Open Anyway</b> lần nữa, rồi chạm Touch ID hoặc nhập mật khẩu máy. Từ lần sau, app mở thẳng.')]
WIN = ['Mở file <b>GameReview-win-x64.exe</b> vừa tải.', 'Nếu Windows hiện bảng xanh “Windows protected your PC”, bấm <b>More info</b>, rồi <b>Run anyway</b>.', 'Chờ cài xong rồi mở GameReview và đăng nhập.']
tai = f'''
<section class="top dark" data-tone="dark"><div class="beam"></div><div class="wrap" style="position:relative"><div class="head"><h1>Tải GameReview về máy tính</h1><p>Chọn đúng loại máy. Trên Mac, bấm biểu tượng quả táo, chọn <b>About This Mac</b> để xem máy dùng chip gì.</p></div>
<div class="dl"><div class="card"><h3>Mac chip Apple</h3><span class="mut">M1, M2, M3, M4 trở lên</span><a class="btn lime" href="{REL}GameReview-mac-arm64.dmg">Tải file .dmg</a></div><div class="card"><h3>Mac chip Intel</h3><span class="mut">Máy đời cũ hơn</span><a class="btn" href="{REL}GameReview-mac-x64.dmg">Tải file .dmg</a></div><div class="card"><h3>Windows</h3><span class="mut">Windows 10, 11 bản 64-bit</span><a class="btn lime" href="{REL}GameReview-win-x64.exe">Tải file .exe</a></div></div></div></section>
<section class="sec white" data-tone="light"><div class="wrap"><div class="head"><h2>Cài trên Mac</h2><p>App chưa đăng ký với Apple nên lần đầu mở, máy sẽ hỏi lại. Bạn chỉ phải làm việc này một lần.</p></div>
<div class="mac">{''.join(f'<div><div class="shotbox">{vid(f"mac{i+1}", t, None)}</div><h3><span class="num">{i+1}</span>{t}</h3><p class="mut">{d}</p></div>' for i, (t, d) in enumerate(MACS))}</div></div></section>
<section class="sec grey" data-tone="light"><div class="wrap"><div class="head"><h2>Cài trên Windows</h2></div><ol class="win">{''.join(f'<li><span>{x}</span></li>' for x in WIN)}</ol></div></section>'''
page('tai-app.html', 'Tải GameReview cho Mac và Windows', 'Tải app GameReview và hướng dẫn cài đặt từng bước.', tai, '')

# ------------------------------------------------------------------ Gói dịch vụ
goi = f'''<section class="top dark" data-tone="dark" style="min-height:78vh;display:grid;align-items:center"><div class="beam"></div><div class="wrap" style="position:relative;width:100%"><div class="head"><h1>Gói dịch vụ</h1><p style="margin-bottom:32px">Bảng giá đang được cập nhật. Cần thông tin sớm, bạn gửi email cho chúng tôi.</p><a class="btn lime big" href="mailto:{MAIL}">{MAIL}</a></div></div></section>'''
page('goi-dich-vu.html', 'Gói dịch vụ GameReview', 'Gói dịch vụ GameReview.', goi, 'goi-dich-vu.html')
print('Đã dựng xong 4 trang')
