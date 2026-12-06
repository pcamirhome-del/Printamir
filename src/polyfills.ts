// Mobile Browser Compatibility Polyfills (iOS Safari < 18, Android Chrome < 126, Samsung Internet)
// Ensures Promise.withResolvers, URL.parse, Map.getOrInsert*, Uint8Array.fromBase64, etc. never crash mobile browsers.

if (typeof Promise !== 'undefined' && typeof (Promise as unknown as { withResolvers?: unknown }).withResolvers !== 'function') {
  (Promise as unknown as { withResolvers: <T>() => { promise: Promise<T>; resolve: (v: T | PromiseLike<T>) => void; reject: (r?: unknown) => void } }).withResolvers = function <T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

if (typeof URL !== 'undefined' && typeof (URL as unknown as { parse?: unknown }).parse !== 'function') {
  (URL as unknown as { parse: (url: string, base?: string | URL) => URL | null }).parse = function (
    url: string,
    base?: string | URL
  ): URL | null {
    try {
      return base !== undefined ? new URL(url, base) : new URL(url);
    } catch {
      return null;
    }
  };
}

if (typeof Map !== 'undefined') {
  const mapProto = Map.prototype as unknown as {
    getOrInsert?: <K, V>(this: Map<K, V>, key: K, defaultValue: V) => V;
    getOrInsertComputed?: <K, V>(this: Map<K, V>, key: K, cb: (key: K) => V) => V;
  };
  if (typeof mapProto.getOrInsert !== 'function') {
    mapProto.getOrInsert = function <K, V>(this: Map<K, V>, key: K, defaultValue: V): V {
      if (this.has(key)) return this.get(key) as V;
      this.set(key, defaultValue);
      return defaultValue;
    };
  }
  if (typeof mapProto.getOrInsertComputed !== 'function') {
    mapProto.getOrInsertComputed = function <K, V>(this: Map<K, V>, key: K, cb: (key: K) => V): V {
      if (this.has(key)) return this.get(key) as V;
      const val = cb(key);
      this.set(key, val);
      return val;
    };
  }
}

if (typeof WeakMap !== 'undefined') {
  const weakProto = WeakMap.prototype as unknown as {
    getOrInsert?: <K extends object, V>(this: WeakMap<K, V>, key: K, defaultValue: V) => V;
    getOrInsertComputed?: <K extends object, V>(this: WeakMap<K, V>, key: K, cb: (key: K) => V) => V;
  };
  if (typeof weakProto.getOrInsert !== 'function') {
    weakProto.getOrInsert = function <K extends object, V>(this: WeakMap<K, V>, key: K, defaultValue: V): V {
      if (this.has(key)) return this.get(key) as V;
      this.set(key, defaultValue);
      return defaultValue;
    };
  }
  if (typeof weakProto.getOrInsertComputed !== 'function') {
    weakProto.getOrInsertComputed = function <K extends object, V>(this: WeakMap<K, V>, key: K, cb: (key: K) => V): V {
      if (this.has(key)) return this.get(key) as V;
      const val = cb(key);
      this.set(key, val);
      return val;
    };
  }
}

if (typeof Uint8Array !== 'undefined') {
  const u8 = Uint8Array as unknown as {
    fromBase64?: (str: string) => Uint8Array;
  };
  if (typeof u8.fromBase64 !== 'function') {
    u8.fromBase64 = function (base64: string): Uint8Array {
      const bin = atob(base64.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    };
  }
  const u8Proto = Uint8Array.prototype as unknown as {
    toBase64?: (this: Uint8Array) => string;
  };
  if (typeof u8Proto.toBase64 !== 'function') {
    u8Proto.toBase64 = function (this: Uint8Array): string {
      let bin = '';
      for (let i = 0; i < this.length; i++) {
        bin += String.fromCharCode(this[i]);
      }
      return btoa(bin);
    };
  }
}

if (typeof Object.hasOwn !== 'function') {
  Object.hasOwn = function (obj: object, prop: PropertyKey): boolean {
    return Object.prototype.hasOwnProperty.call(obj, prop);
  };
}

export {};
