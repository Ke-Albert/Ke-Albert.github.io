const root = document.documentElement
const player = document.querySelector('#music')
const audio = player.querySelector('audio')
const title = player.querySelector('summary').textContent.trim().slice(1).trim()
let paused = false
try { paused = localStorage.musicPaused === 'true' } catch {}
audio.volume = 0.5

function showPlayback() {
  const record = document.querySelector('.record')
  const playing = !audio.paused
  player.querySelector('summary').textContent = (playing ? 'Ⅱ　' : '♫　') + title
  if (record) {
    record.setAttribute('aria-pressed', playing)
    record.querySelector('span').textContent = (playing ? 'Ⅱ　暂停' : '▶　播放') + '《' + title + '》'
  }
}
function play() {
  audio.play().catch(showPlayback)
}
audio.onplay = audio.onpause = () => {
  paused = audio.paused
  try { localStorage.musicPaused = paused } catch {}
  showPlayback()
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) player.open = false
})

function initPage() {
  const record = document.querySelector('.record')
  if (record) record.onclick = () => audio.paused ? play() : audio.pause()
  if (document.querySelector('iframe[src*="i.y.qq.com"]')) audio.pause()
  else if (!paused && audio.paused) play()
  showPlayback()

  document.querySelector('#theme').onclick = () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    root.dataset.theme = dark ? 'light' : 'dark'
    localStorage.theme = root.dataset.theme
  }

  const search = document.querySelector('#search')
  if (search) {
    if (location.hash === '#search') search.focus()
    search.oninput = () => {
      const query = search.value.trim().toLowerCase()
      for (const link of document.querySelectorAll('.entry')) {
        link.hidden = !link.textContent.toLowerCase().includes(query)
      }
      document.querySelector('#empty').hidden = !!document.querySelector('.entry:not([hidden])')
    }
  }

  const toc = document.querySelector('#toc')
  if (toc) {
    toc.querySelectorAll("a").forEach(link => link.remove())
    for (const heading of document.querySelectorAll('#body :is(h1,h2,h3)[id]')) {
      const link = document.createElement('a')
      link.href = '#' + encodeURIComponent(heading.id)
      link.textContent = heading.textContent
      link.style.marginLeft = (Number(heading.tagName[1]) - 1) + 'em'
      toc.append(link)
      toc.hidden = false
    }

    const dialog = document.querySelector('dialog')
    dialog.onclick = () => dialog.close()
    for (const image of document.querySelectorAll('#body img:not(a img)')) {
      image.loading = 'lazy'
      image.tabIndex = 0
      image.onclick = () => {
        dialog.firstElementChild.src = image.src
        dialog.firstElementChild.alt = image.alt
        dialog.showModal()
      }
      image.onkeydown = event => { if (event.key === 'Enter') image.click() }
    }
  }

  const graph = document.querySelector('.graph')
  if (graph) {
    graph.querySelectorAll("i").forEach(line => line.remove())
    const nodes = [...graph.querySelectorAll('button')]
    const card = document.querySelector('#related .preview')
    const read = document.querySelector('#related .read')
    const count = nodes.length - 1
    graph.style.height = Math.max(120, count * 22) + 'px'
    nodes.forEach((node, i) => {
      if (count === 1) nodes[0].style.left = '24%'
      if (i) {
        const angle = 2 * Math.PI * (i - 1) / count + .24
        node.style.left = count === 1 ? '76%' : 50 + 42 * Math.cos(angle) + '%'
        node.style.top = 50 + 36 * Math.sin(angle) + '%'
        const line = document.createElement('i')
        graph.prepend(line)
        const observer = new ResizeObserver(() => {
          const x = node.offsetLeft - nodes[0].offsetLeft
          const y = node.offsetTop - nodes[0].offsetTop
          line.style.left = nodes[0].offsetLeft + 'px'
          line.style.width = Math.hypot(x,y) + 'px'
          line.style.transform = 'rotate(' + Math.atan2(y,x) + 'rad)'
        })
        observer.observe(graph)
        document.addEventListener("turbo:before-render", () => observer.disconnect(), {once:true})
      }
      function select() {
        const {tag, date, title, url} = node.dataset
        for (const other of nodes) other.setAttribute('aria-pressed', other === node)
        card.querySelector('small').textContent = tag
        card.querySelector('time').textContent = date
        card.querySelector('strong').textContent = title
        card.href = read.href = url
        read.textContent = i ? '阅读全文 →' : '回到本文 ↑'
        if (!i) card.href = read.href = '#top'
      }
      node.onmouseenter = node.onfocus = node.onclick = select
    })
  }
}
initPage()
document.addEventListener('turbo:render', initPage)
