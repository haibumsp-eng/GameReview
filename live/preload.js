const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('live', {
  call: async (name, args) => {
    const r = await ipcRenderer.invoke('live', name, args)
    if (r.error) throw new Error(r.error)
    return r.data
  },
  frame: (f) => ipcRenderer.send('live:frame', f),
  restart: () => ipcRenderer.send('live:restart'),
  onOverlay: (fn) => ipcRenderer.on('live:overlay', (_e, p) => fn(p)),
  onStatus: (fn) => ipcRenderer.on('live:status', (_e, s) => fn(s)),
})
