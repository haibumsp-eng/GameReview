const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('live', {
  call: async (name, args) => {
    const r = await ipcRenderer.invoke('live', name, args)
    if (r.error) throw new Error(r.error)
    return r.data
  },
  onStatus: (fn) => ipcRenderer.on('live:status', (_e, s) => fn(s)),
})
