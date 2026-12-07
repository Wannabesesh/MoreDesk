'use strict';
// Win+G via a low-level keyboard hook (WH_KEYBOARD_LL), in a worker thread:
// the thread runs its own message loop (GetMessageW blocks), so Electron's main process never delays input.
// Windows reserves almost every Win+letter, so RegisterHotKey/globalShortcut cannot take Win+G.
const { parentPort } = require('worker_threads');
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const KBD = koffi.struct('KBDLLHOOKSTRUCT', { vkCode: 'uint32', scanCode: 'uint32', flags: 'uint32', time: 'uint32', extra: 'uintptr' });
const MSG = koffi.struct('MSG', { hwnd: 'void *', message: 'uint32', wParam: 'uintptr', lParam: 'intptr', time: 'uint32', x: 'int32', y: 'int32', priv: 'uint32' });
const HookProc = koffi.proto('intptr __stdcall HookProc(int nCode, uintptr wParam, void *lParam)');   // we decode the pointer ourselves
const SetWindowsHookExW = user32.func('void * __stdcall SetWindowsHookExW(int idHook, HookProc *fn, void *hMod, uint32 tid)');
const CallNextHookEx = user32.func('intptr __stdcall CallNextHookEx(void *hhk, int nCode, uintptr wParam, void *lParam)');
const GetAsyncKeyState = user32.func('int16 __stdcall GetAsyncKeyState(int vk)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr extra)');
const GetMessageW = user32.func('int __stdcall GetMessageW(_Out_ MSG *msg, void *hwnd, uint32 min, uint32 max)');
const UnhookWindowsHookEx = user32.func('int __stdcall UnhookWindowsHookEx(void *hhk)');
const SetTimer = user32.func('uintptr __stdcall SetTimer(void *hwnd, uintptr id, uint32 ms, void *fn)');
const GetModuleHandleW = kernel32.func('void * __stdcall GetModuleHandleW(void *name)');

const WH_KEYBOARD_LL = 13, WM_KEYDOWN = 0x100, WM_KEYUP = 0x101, WM_SYSKEYDOWN = 0x104, WM_SYSKEYUP = 0x105, WM_TIMER = 0x113;
const VK_G = 0x47, VK_LWIN = 0x5B, VK_RWIN = 0x5C, VK_MASK = 0xE8;   // 0xE8: an unassigned "mask" key
const winDown = () => (GetAsyncKeyState(VK_LWIN) & 0x8000) || (GetAsyncKeyState(VK_RWIN) & 0x8000);
let swallowUp = false, hook = null;
const DEBUG = !!process.env.WINHOOK_DEBUG;

const cb = koffi.register((nCode, wParam, p) => {
  try {
    const k = nCode >= 0 && p ? koffi.decode(p, KBD) : null;
    if (DEBUG && k) parentPort.postMessage(`dbg vk=${k.vkCode} w=${wParam} win=${winDown()}`);
    if (nCode >= 0 && k && k.vkCode === VK_G) {
      const down = wParam === WM_KEYDOWN || wParam === WM_SYSKEYDOWN, up = wParam === WM_KEYUP || wParam === WM_SYSKEYUP;
      if (down && winDown()) {
        // tap the mask key so releasing Win does not open the Start menu
        keybd_event(VK_MASK, 0, 0, 0); keybd_event(VK_MASK, 0, 2, 0);
        swallowUp = true;
        parentPort.postMessage('win-g');
        return 1;                                   // swallow it: Windows never sees Win+G
      }
      if (up && swallowUp) { swallowUp = false; return 1; }
    }
  } catch {}
  return CallNextHookEx(hook, nCode, wParam, p);
}, koffi.pointer(HookProc));

// Windows silently drops a low-level hook whose callback once misses LowLevelHooksTimeout (a GC pause, a busy PC),
// with no notification: Win+G then reaches the system and, without Xbox Game Bar, pops "get an app for ms-gamebar".
// So a thread timer reinstalls the hook every REHOOK_MS: new one first, then the old one is removed.
const REHOOK_MS = +process.env.WINHOOK_REHOOK_MS || 30000;
const install = () => SetWindowsHookExW(WH_KEYBOARD_LL, cb, GetModuleHandleW(null), 0);
hook = install();
parentPort.postMessage(hook ? 'ready' : 'fail');
if (hook) {
  SetTimer(null, 0, REHOOK_MS, null);               // thread timer: WM_TIMER arrives in this thread's queue
  const m = {};
  while (GetMessageW(m, null, 0, 0) > 0) {          // message loop: the hook is called from here
    if (m.message === WM_TIMER) {
      const fresh = install();
      if (fresh) { UnhookWindowsHookEx(hook); hook = fresh; if (DEBUG) parentPort.postMessage('rehook'); }
    }
  }
}
