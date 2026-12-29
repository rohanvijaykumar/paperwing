/**
 * The computer's own mouse, for benches of what only it can start (the
 * system's drag). It takes the pointer over: for CI, not for a computer
 * someone is using (startMouse refuses without CI set).
 *
 *   const mouse = await startMouse();
 *   await mouse.move(x, y); await mouse.down(); await mouse.up();
 *   await mouse.escape(); mouse.end();
 *
 * Points are the screen's, in the units windows are placed in. Windows:
 * SendInput through PowerShell. macOS: CGEvent, in a small Swift program
 * built the first time. Linux (X11): xdotool.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const WINDOWS = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Mouse {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  public static void To(int x, int y) {
    int w = GetSystemMetrics(0), h = GetSystemMetrics(1);
    mouse_event(0x8001, (int)Math.Round(x * 65535.0 / (w - 1)), (int)Math.Round(y * 65535.0 / (h - 1)), 0, UIntPtr.Zero);
  }
}
'@
[void][Mouse]::SetProcessDPIAware()
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $p = $line.Split(' ')
  switch ($p[0]) {
    'move' { [Mouse]::To([int]$p[1], [int]$p[2]) }
    'down' { [Mouse]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero) }
    'up' { [Mouse]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    'escape' {
      [Mouse]::keybd_event(0x1B, 0, 0, [UIntPtr]::Zero)
      [Mouse]::keybd_event(0x1B, 0, 2, [UIntPtr]::Zero)
    }
  }
  [Console]::Out.WriteLine('ok')
}
`;

const MAC = `
import CoreGraphics
import Foundation

setbuf(stdout, nil)
let source = CGEventSource(stateID: .hidSystemState)
var at = CGPoint(x: 0, y: 0)
var held = false
func post(_ type: CGEventType) {
  CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: at,
          mouseButton: .left)?.post(tap: .cghidEventTap)
}
print("ready")
while let line = readLine() {
  let p = line.split(separator: " ")
  switch p[0] {
  case "move":
    at = CGPoint(x: Double(p[1])!, y: Double(p[2])!)
    post(held ? .leftMouseDragged : .mouseMoved)
  case "down":
    held = true
    post(.leftMouseDown)
  case "up":
    held = false
    post(.leftMouseUp)
  case "escape":
    for down in [true, false] {
      CGEvent(keyboardEventSource: source, virtualKey: 53, keyDown: down)?
        .post(tap: .cghidEventTap)
    }
  default: break
  }
  print("ok")
}
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startMouse() {
  if (!process.env.CI)
    throw new Error("it would take over this computer's mouse: CI only");
  let send;
  let end = () => {};
  if (process.platform === 'linux') {
    const run = (...args) => {
      const r = spawnSync('xdotool', args, { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`xdotool ${args[0]}: ${r.stderr}`);
    };
    send = async (what, x, y) => {
      if (what === 'move') run('mousemove', String(x), String(y));
      else if (what === 'down') run('mousedown', '1');
      else if (what === 'up') run('mouseup', '1');
      else run('key', 'Escape');
    };
  } else {
    const dir = mkdtempSync(
      join(process.env.BENCH_TMP || tmpdir(), 'pw-mouse-')
    );
    let child;
    if (process.platform === 'win32') {
      const script = join(dir, 'mouse.ps1');
      writeFileSync(script, WINDOWS);
      child = spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script],
        { stdio: ['pipe', 'pipe', 'inherit'] }
      );
    } else {
      const source = join(dir, 'mouse.swift');
      const program = join(dir, 'mouse');
      writeFileSync(source, MAC);
      execFileSync('swiftc', ['-O', '-o', program, source], {
        stdio: 'inherit',
      });
      child = spawn(program, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    }
    const lines = createInterface({ input: child.stdout });
    const waiting = [];
    lines.on('line', () => waiting.shift()?.());
    const next = () => new Promise((r) => waiting.push(r));
    await next();
    send = (...args) => {
      const done = next();
      child.stdin.write(`${args.join(' ')}\n`);
      return done;
    };
    end = () => child.stdin.end();
  }
  let at = { x: 0, y: 0 };
  return {
    /** Moves there, over a few steps as a hand does */
    async move(x, y, steps = 14) {
      const from = at;
      for (let i = 1; i <= steps; i++) {
        await send(
          'move',
          Math.round(from.x + ((x - from.x) * i) / steps),
          Math.round(from.y + ((y - from.y) * i) / steps)
        );
        await sleep(16);
      }
      at = { x, y };
    },
    down: () => send('down'),
    up: () => send('up'),
    escape: () => send('escape'),
    end,
  };
}
