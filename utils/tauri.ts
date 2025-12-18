export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__)
  );
}

export async function tauriInvoke<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  // IMPORTANT:
  // - Next.js (Turbopack) can fail resolving "@tauri-apps/api/core" during web builds.
  // - We don't actually need that package at runtime inside Tauri because Tauri injects a global bridge.
  if (typeof window === 'undefined') {
    throw new Error('tauriInvoke can only be called in a browser/Tauri runtime');
  }

  const w = window as any;

  // Tauri v2 (common): window.__TAURI__.core.invoke
  const v2Invoke = w.__TAURI__?.core?.invoke;
  if (typeof v2Invoke === 'function') {
    return v2Invoke(command, args) as Promise<T>;
  }

  // Tauri v1 (common): window.__TAURI__.invoke
  const v1Invoke = w.__TAURI__?.invoke;
  if (typeof v1Invoke === 'function') {
    return v1Invoke(command, args) as Promise<T>;
  }

  // Some builds expose internals:
  const internalInvoke = w.__TAURI_INTERNALS__?.invoke;
  if (typeof internalInvoke === 'function') {
    return internalInvoke(command, args) as Promise<T>;
  }

  throw new Error('Tauri invoke bridge not found. Are you running inside a Tauri app?');
}


