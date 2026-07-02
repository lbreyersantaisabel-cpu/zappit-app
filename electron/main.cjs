const { app, BrowserWindow, ipcMain, dialog, session, Tray, Menu, nativeImage } = require('electron')
const path = require('path')
const { exec, execFile } = require('child_process')
const fs = require('fs')
const os = require('os')

const isDev = process.env.NODE_ENV === 'development'

let mainWindow = null
let tray = null
let currentRoutines = [] // espelho das rotinas para o menu da bandeja
let isQuitting = false

// Escreve script PowerShell com BOM UTF-8 para o PS 5.1 ler acentos corretamente
function writePsScript(filePath, content) {
  const bom = Buffer.from([0xEF, 0xBB, 0xBF])
  fs.writeFileSync(filePath, Buffer.concat([bom, Buffer.from(content, 'utf8')]))
}

function trayIconPath() {
  return path.join(__dirname, '..', 'build', 'tray.png')
}

function appIconPath() {
  return path.join(__dirname, '..', 'build', 'icon.png')
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 650,
    minWidth: 750,
    minHeight: 500,
    frame: false,
    backgroundColor: '#0f0f13',
    icon: appIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // Fechar a janela apenas esconde para a bandeja (continua ouvindo por voz)
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault()
      mainWindow.hide()
    }
  })
}

function showWindow() {
  if (!mainWindow) return createWindow()
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function buildTrayMenu() {
  const active = currentRoutines.filter(r => r.enabled !== false)
  const routineItems = active.length
    ? active.map(r => ({
        label: `${r.icon || '▶'}  ${r.name}`,
        click: () => {
          showWindow()
          mainWindow?.webContents.send('activate-routine', r.id)
        },
      }))
    : [{ label: 'Nenhuma rotina ativa', enabled: false }]

  return Menu.buildFromTemplate([
    { label: 'Zappit', enabled: false },
    { type: 'separator' },
    { label: 'Ativar rotina', enabled: false },
    ...routineItems,
    { type: 'separator' },
    { label: 'Abrir Zappit', click: showWindow },
    { label: 'Sair', click: () => { isQuitting = true; app.quit() } },
  ])
}

function createTray() {
  let img = nativeImage.createFromPath(trayIconPath())
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 })
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img)
  tray.setToolTip('Zappit — rotinas do computador')
  tray.setContextMenu(buildTrayMenu())
  tray.on('double-click', showWindow)
}

app.whenReady().then(() => {
  // Concede automaticamente permissão de microfone para o reconhecimento de voz
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(true)
  })
  createWindow()
  createTray()
})

// Não encerra ao fechar a janela — fica na bandeja
app.on('window-all-closed', () => {})
app.on('before-quit', () => { isQuitting = true })

// Recebe as rotinas do renderer para montar o menu da bandeja
ipcMain.on('update-routines', (_, routines) => {
  currentRoutines = Array.isArray(routines) ? routines : []
  if (tray) tray.setContextMenu(buildTrayMenu())
})

// Persistência em arquivo (sobrevive a desligamentos abruptos do PC)
const dataFilePath = () => path.join(app.getPath('userData'), 'zappit-data.json')

ipcMain.handle('load-data', () => {
  try {
    const f = dataFilePath()
    if (!fs.existsSync(f)) return null
    return JSON.parse(fs.readFileSync(f, 'utf8'))
  } catch { return null }
})

ipcMain.handle('save-data', (_, data) => {
  try {
    const f = dataFilePath()
    // Grava de forma atômica: escreve em arquivo temporário e renomeia
    const tmp = f + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(data), 'utf8')
    fs.renameSync(tmp, f)
    return true
  } catch { return false }
})

// Iniciar com o Windows — ler/definir
ipcMain.handle('get-auto-launch', () => {
  return app.getLoginItemSettings().openAtLogin
})

ipcMain.handle('set-auto-launch', (_, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: !!enabled,
    path: process.execPath,
    args: [],
  })
  return app.getLoginItemSettings().openAtLogin
})

// Abrir seletor de arquivo para escolher executável
ipcMain.handle('browse-exe', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const result = await dialog.showOpenDialog(win, {
    title: 'Selecionar aplicativo',
    defaultPath: 'C:\\Program Files',
    filters: [{ name: 'Executáveis', extensions: ['exe'] }],
    properties: ['openFile'],
  })
  if (result.canceled || !result.filePaths.length) return null
  const filePath = result.filePaths[0]
  const fileName = filePath.split('\\').pop().toLowerCase()
  return { name: fileName, path: filePath }
})

// Listar processos rodando com caminho do executável
ipcMain.handle('list-processes', () => {
  return new Promise((resolve) => {
    // Usa PowerShell com encoding UTF-8 para lidar com nomes com acentos
    const ps = `
      [Console]::OutputEncoding = [System.Text.Encoding]::UTF8;
      Get-WmiObject Win32_Process |
        Select-Object Name, ExecutablePath |
        Where-Object { $_.Name -like '*.exe' } |
        ConvertTo-Json -Compress
    `.replace(/\n/g, ' ')

    const child = exec(`powershell -NoProfile -Command "${ps}"`, { encoding: 'utf8' }, (err, stdout) => {
      if (err) return resolve([])
      try {
        const raw = JSON.parse(stdout.trim())
        const list = Array.isArray(raw) ? raw : [raw]
        const seen = new Set()
        const result = []
        for (const p of list) {
          const name = p.Name?.toLowerCase()
          if (!name || seen.has(name)) continue
          seen.add(name)
          result.push({ name, path: p.ExecutablePath || null })
        }
        resolve(result)
      } catch { resolve([]) }
    })
    child.stdin && child.stdin.end()
  })
})

// Aplicar rotina — fecha apps de usuário, abre apps fechados
ipcMain.handle('apply-routine', async (_, routine, extraProtected = []) => {
  // Pega todos os processos com caminho de executável fora de pastas do sistema
  const scriptPath = path.join(os.tmpdir(), 'approtina_list.ps1')
  // Enumera janelas visíveis. Para janelas UWP (ApplicationFrameWindow),
  // resolve o processo real via a CoreWindow filha (Calculadora, Config, etc.)
  const listScript = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WinEnum {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr p, IntPtr c, string cls, string title);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] static extern int GetClassName(IntPtr h, StringBuilder n, int c);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  public static List<uint> GetPids() {
    var pids = new List<uint>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      if (GetWindowTextLength(h) == 0) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      var sb = new StringBuilder(256); GetClassName(h, sb, sb.Capacity);
      if (sb.ToString() == "ApplicationFrameWindow") {
        IntPtr core = FindWindowEx(h, IntPtr.Zero, "Windows.UI.Core.CoreWindow", null);
        if (core != IntPtr.Zero) { uint rp; GetWindowThreadProcessId(core, out rp); pid = rp; }
      }
      if (!pids.Contains(pid)) pids.Add(pid);
      return true;
    }, IntPtr.Zero);
    return pids;
  }
}
"@
[WinEnum]::GetPids() | ForEach-Object {
  $p = Get-Process -Id $_ -ErrorAction SilentlyContinue
  if ($p) { $p.Name.ToLower() }
} | Sort-Object -Unique
`
  const keepList = routine.keep.map(p => p.toLowerCase().replace('.exe', ''))
  const baseProtected = ['explorer', 'electron', 'node', 'approtina', 'zappit', 'claude',
    'msedgewebview2', 'textinputhost', 'applicationframehost', 'systemsettings']
  const userProtected = (extraProtected || []).map(p => String(p).toLowerCase().replace('.exe', '').trim()).filter(Boolean)
  const alwaysKeep = [...baseProtected, ...userProtected]
  const keepPaths = routine.keepPaths || {}
  const autoOpen = routine.autoOpen || {}

  // Abre/foca um app. Roda em paralelo com os outros e com a fase de fechar.
  async function openApp(procName) {
    const keyWithExt = procName + '.exe'
    const shouldAutoOpen = autoOpen[keyWithExt] || autoOpen[procName]
    const exePath = keepPaths[keyWithExt] || keepPaths[procName]
    if (!shouldAutoOpen || !exePath) return null

    let launchLine
    const squirrel = exePath.match(/^(.*)\\app-[^\\]+\\([^\\]+\.exe)$/i)
    const store = exePath.match(/\\WindowsApps\\([^\\]+)\\/i)
    if (squirrel && fs.existsSync(path.join(squirrel[1], 'Update.exe'))) {
      const updatePath = path.join(squirrel[1], 'Update.exe').replace(/\\/g, '\\\\')
      launchLine = `Start-Process -FilePath "${updatePath}" -ArgumentList '--processStart','${squirrel[2]}'`
    } else if (store && store[1].split('__').length === 2) {
      const parts = store[1].split('__')
      const pfn = parts[0].split('_')[0] + '_' + parts[1]
      launchLine = `$aumid = (Get-StartApps | Where-Object { $_.AppID -like '${pfn}!*' } | Select-Object -First 1 -ExpandProperty AppID); if ($aumid) { Start-Process ('shell:AppsFolder\\' + $aumid) }`
    } else {
      launchLine = `Start-Process "${exePath.replace(/\\/g, '\\\\')}"`
    }

    const openScriptPath = path.join(os.tmpdir(), `approtina_open_${procName}.ps1`)
    const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class W32 {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  public static void Force(IntPtr hwnd) {
    uint fgPid;
    IntPtr fg = GetForegroundWindow();
    uint fgThread = GetWindowThreadProcessId(fg, out fgPid);
    uint thisThread = GetCurrentThreadId();
    ShowWindow(hwnd, 9);
    AttachThreadInput(thisThread, fgThread, true);
    BringWindowToTop(hwnd);
    SetForegroundWindow(hwnd);
    AttachThreadInput(thisThread, fgThread, false);
  }
}
"@

$procName = "${procName}"

function Get-VisibleHwnd {
  $p = Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) { return $p.MainWindowHandle }
  return [IntPtr]::Zero
}

${launchLine}

$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 20; $i++) {
  $hwnd = Get-VisibleHwnd
  if ($hwnd -ne [IntPtr]::Zero) { break }
  Start-Sleep -Milliseconds 400
}
if ($hwnd -ne [IntPtr]::Zero) { [W32]::Force($hwnd) }
`
    writePsScript(openScriptPath, script)
    await new Promise(resolve => {
      exec(`powershell -NoProfile -ExecutionPolicy Bypass -File "${openScriptPath}"`, () => {
        fs.unlink(openScriptPath, () => {})
        resolve()
      })
    })
    return keyWithExt
  }

  // Fase de fechar: detecção + Explorador + matar apps indesejados
  async function closePhase() {
    const killed = []
    const tasks = []

    // Fechar janelas do Explorador (em paralelo com a detecção)
    if (routine.closeExplorer) {
      tasks.push(new Promise(resolve => {
        exec(`powershell -NoProfile -Command "(New-Object -ComObject Shell.Application).Windows() | ForEach-Object { $_.Quit() }"`, () => resolve())
      }))
      killed.push('Explorador de Arquivos')
    }

    writePsScript(scriptPath, listScript)
    const running = await new Promise((resolve) => {
      exec(`powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`, (err, stdout) => {
        fs.unlink(scriptPath, () => {})
        if (err) return resolve([])
        const list = stdout.trim().split('\n').map(p => p.trim().toLowerCase()).filter(Boolean)
        resolve([...new Set(list)])
      })
    })

    const toKill = []
    for (const proc of running) {
      const procName = proc.replace('.exe', '')
      const shouldKeep = keepList.some(k => procName === k || procName.includes(k) || k.includes(procName))
      const isProtected = alwaysKeep.some(p => procName === p || procName.startsWith(p))
      if (!shouldKeep && !isProtected) toKill.push(procName)
    }

    if (toKill.length > 0) {
      const killScript = path.join(os.tmpdir(), 'approtina_kill.ps1')
      const names = toKill.map(n => `"${n}"`).join(',')
      const killPs = `$names = @(${names})
foreach ($name in $names) {
  Get-Process -Name $name -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
`
      writePsScript(killScript, killPs)
      tasks.push(new Promise(resolve => exec(`powershell -NoProfile -ExecutionPolicy Bypass -File "${killScript}"`, () => {
        fs.unlink(killScript, () => {})
        resolve()
      })))
      killed.push(...toKill.map(n => n + '.exe'))
    }

    await Promise.all(tasks)
    return killed
  }

  // Roda fechar e abrir simultaneamente (conjuntos de apps são disjuntos)
  const [killed, openedRaw] = await Promise.all([
    closePhase(),
    Promise.all(keepList.map(openApp)),
  ])
  const opened = openedRaw.filter(Boolean)

  return { killed, opened }
})

// Controle da janela
ipcMain.on('window-minimize', (e) => BrowserWindow.fromWebContents(e.sender).minimize())
ipcMain.on('window-maximize', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  win.isMaximized() ? win.unmaximize() : win.maximize()
})
ipcMain.on('window-close', (e) => BrowserWindow.fromWebContents(e.sender).close())
