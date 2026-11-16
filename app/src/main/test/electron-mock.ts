/**
 * A stand-in for the `electron` module in tests, so the controller can be built without a
 * window system. Every API is a callable, chainable stub; the few the controller reads a value
 * from (paths, display sizes, the app's metrics) return plain data.
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The app's data folder. `freshUserData()` gives each test its own, so nothing one test saves leaks into the next. */
export let userData = mkdtempSync(join(tmpdir(), 'klip-ctl-'))
export function freshUserData(): string {
  userData = mkdtempSync(join(tmpdir(), 'klip-ctl-'))
  return userData
}

function stub(path: string): unknown {
  const fn = function () {
    return stub(`${path}()`)
  }
  return new Proxy(fn, {
    get: (_t, prop) => {
      if (prop === 'then') return undefined // never look like a promise
      if (prop === Symbol.toPrimitive) return () => path
      if (prop === 'length') return 0
      return stub(`${path}.${String(prop)}`)
    },
    construct: () => stub(`new ${path}`) as object,
    apply: () => stub(`${path}()`),
  })
}

const display = { id: 1, bounds: { x: 0, y: 0, width: 1440, height: 900 }, workArea: { x: 0, y: 25, width: 1440, height: 875 }, size: { width: 1440, height: 900 }, scaleFactor: 2 }

export function electronMock(): Record<string, unknown> {
  const app = {
    isPackaged: false,
    getPath: (name: string) => join(userData, name),
    getAppPath: () => process.cwd(),
    getName: () => 'Klip',
    getVersion: () => '0.0.0-test',
    getAppMetrics: () => [],
    setName: () => undefined,
    setPath: () => undefined,
    requestSingleInstanceLock: () => true,
    on: () => app,
    once: () => app,
    whenReady: () => Promise.resolve(),
    quit: () => undefined,
    dock: stub('app.dock'),
    setLoginItemSettings: () => undefined,
    getLoginItemSettings: () => ({ openAtLogin: false }),
  }
  const screen = { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => display, getDisplayMatching: () => display, on: () => screen }
  return {
    app,
    screen,
    safeStorage: { isEncryptionAvailable: () => false, encryptString: () => Buffer.alloc(0), decryptString: () => '' },
    powerMonitor: { on: () => undefined, isOnBatteryPower: () => false, getSystemIdleTime: () => 0 },
    nativeTheme: { shouldUseDarkColors: true, on: () => undefined, themeSource: 'system' },
    systemPreferences: { isTrustedAccessibilityClient: () => true, getMediaAccessStatus: () => 'granted', askForMediaAccess: () => Promise.resolve(true) },
    shell: stub('shell'),
    ipcMain: stub('ipcMain'),
    globalShortcut: { register: () => true, unregister: () => undefined, unregisterAll: () => undefined, isRegistered: () => false },
    Notification: class {
      static isSupported() {
        return false
      }
      on() {}
      show() {}
    },
    BrowserWindow: stub('BrowserWindow'),
    Menu: stub('Menu'),
    Tray: stub('Tray'),
    nativeImage: stub('nativeImage'),
    dialog: stub('dialog'),
    session: stub('session'),
    clipboard: { readText: () => '', writeText: () => undefined, readImage: () => stub('image') },
  }
}
