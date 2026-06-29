const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  listProcesses: () => ipcRenderer.invoke('list-processes'),
  browseExe: () => ipcRenderer.invoke('browse-exe'),
  getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('set-auto-launch', enabled),
  loadData: () => ipcRenderer.invoke('load-data'),
  saveData: (data) => ipcRenderer.invoke('save-data', data),
  applyRoutine: (routine, extraProtected) => ipcRenderer.invoke('apply-routine', routine, extraProtected),
  updateRoutines: (routines) => ipcRenderer.send('update-routines', routines),
  onActivateRoutine: (callback) => {
    const handler = (_, id) => callback(id)
    ipcRenderer.on('activate-routine', handler)
    return () => ipcRenderer.removeListener('activate-routine', handler)
  },
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
})
